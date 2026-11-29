// Tareas periodicas en el mismo proceso (sin dependencias).
const { pool, transaccion } = require('../config/db');
const C = require('../config/constantes');
const { ESTADOS_CUENTA, RETENCION_LOGIN_MESES } = C;
const TIERRA_KM = 6371;

function distanciaKm(a, b) {
  const rad = (n) => n * Math.PI / 180;
  const dLat = rad(Number(b.latitud) - Number(a.latitud));
  const dLng = rad(Number(b.longitud) - Number(a.longitud));
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(Number(a.latitud))) *
    Math.cos(rad(Number(b.latitud))) * Math.sin(dLng / 2) ** 2;
  return 2 * TIERRA_KM * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

async function reactivarSuspensionesVencidas() {
  await transaccion(async (conn) => {
    const [vencidas] = await conn.query(
      'SELECT id_usuario FROM suspension WHERE fin <= ? FOR UPDATE',
      [new Date()]
    );
    if (!vencidas.length) return;
    const ids = vencidas.map((fila) => fila.id_usuario);
    await conn.query(
      `UPDATE usuario
          SET id_estado_cuenta = (SELECT id_estado_cuenta FROM estado_cuenta WHERE nombre = ?)
        WHERE id_usuario IN (?)`,
      [ESTADOS_CUENTA.ACTIVA, ids]
    );
    await conn.query('DELETE FROM suspension WHERE id_usuario IN (?)', [ids]);
  });
}

async function limpiezaPeriodica() {
  const ahora = new Date();
  await pool.query('DELETE FROM sesion WHERE fecha_expiracion < ?', [ahora]);
  await pool.query(
    'DELETE FROM recuperacion_pass WHERE fecha_expiracion < ?',
    [new Date(ahora.getTime() - 24 * 3600 * 1000)]
  );
  await pool.query('DELETE FROM registro_login WHERE fecha < DATE_SUB(?, INTERVAL ? MONTH)', [
    ahora, RETENCION_LOGIN_MESES,
  ]);
  await limpiarChat(ahora);
}

async function limpiarChat(ahora = new Date()) {
  const [tablas] = await pool.query(
    `SELECT COUNT(*) AS total
       FROM information_schema.tables
      WHERE table_schema = DATABASE()
        AND table_name IN ('conversacion', 'mensaje')`
  );
  if (Number(tablas[0]?.total || 0) !== 2) return;

  let totalMensajes = 0;
  let eliminados;
  do {
    const [resultado] = await pool.query(
      `DELETE FROM mensaje
        WHERE fecha < DATE_SUB(?, INTERVAL ? MONTH)
        ORDER BY id_mensaje
        LIMIT ${C.CHAT_LOTE_LIMPIEZA}`,
      [ahora, C.RETENCION_MENSAJES_MESES]
    );
    eliminados = Number(resultado.affectedRows || 0);
    totalMensajes += eliminados;
  } while (eliminados === C.CHAT_LOTE_LIMPIEZA);

  let totalConversaciones = 0;
  do {
    const [resultado] = await pool.query(
      `DELETE FROM conversacion
        WHERE fecha_creacion < DATE_SUB(?, INTERVAL ? DAY)
          AND NOT EXISTS (
            SELECT 1
              FROM mensaje m
             WHERE m.id_conversacion = conversacion.id_conversacion
          )
        ORDER BY id_conversacion
        LIMIT ${C.CHAT_LOTE_LIMPIEZA}`,
      [ahora, C.RETENCION_CONVERSACIONES_VACIAS_DIAS]
    );
    eliminados = Number(resultado.affectedRows || 0);
    totalConversaciones += eliminados;
  } while (eliminados === C.CHAT_LOTE_LIMPIEZA);

  if (totalMensajes) {
    console.log(`[job:chat] ${totalMensajes} mensaje(s) con más de ${C.RETENCION_MENSAJES_MESES} meses eliminados`);
  }
  if (totalConversaciones) {
    console.log(`[job:chat] ${totalConversaciones} conversación(es) vacía(s) con más de ${C.RETENCION_CONVERSACIONES_VACIAS_DIAS} días eliminadas`);
  }
}

async function cerrarJornadasSinPuntos() {
  const ahora = new Date();
  const limite = new Date(ahora.getTime() - C.JORNADA_SIN_LATIDOS_MIN * 60 * 1000);
  const cerradas = await transaccion(async (conn) => {
    const [jornadas] = await conn.query(
      `SELECT j.id_jornada, j.inicio, COALESCE(ua.actualizado, j.inicio) AS ultimo_latido
         FROM jornada j
         LEFT JOIN ubicacion_actual ua ON ua.id_vendedor = j.id_vendedor
        WHERE j.fin IS NULL AND COALESCE(ua.actualizado, j.inicio) < ?
        FOR UPDATE`,
      [limite]
    );
    for (const jornada of jornadas) {
      const [puntos] = await conn.query(
        'SELECT latitud, longitud FROM ubicacion_historial WHERE id_jornada = ? ORDER BY registrado, id_punto',
        [jornada.id_jornada]
      );
      let km = 0;
      for (let i = 1; i < puntos.length; i += 1) km += distanciaKm(puntos[i - 1], puntos[i]);
      await conn.query(
        'UPDATE jornada SET fin = ?, km = ? WHERE id_jornada = ? AND fin IS NULL',
        [jornada.ultimo_latido, Number(km.toFixed(2)), jornada.id_jornada]
      );
    }
    return jornadas.length;
  });
  if (cerradas) console.log(`[job:jornada] ${cerradas} jornada(s) cerrada(s) por falta de puntos`);
}

async function limpiarPuntoRecorrido() {
  const [resultado] = await pool.query(
    'DELETE FROM ubicacion_historial WHERE registrado < DATE_SUB(?, INTERVAL ? DAY)',
    [new Date(), C.RETENCION_PUNTOS_DIAS]
  );
  if (resultado.affectedRows) {
    console.log(`[job:ubicacion] ${resultado.affectedRows} punto(s) con más de 90 días eliminados`);
  }
}

async function limpiarEvento() {
  const [resultado] = await pool.query(
    'DELETE FROM evento_vendedor WHERE fecha < DATE_SUB(?, INTERVAL ? MONTH)',
    [new Date(), C.RETENCION_EVENTOS_MESES]
  );
  if (resultado.affectedRows) {
    console.log(`[job:evento] ${resultado.affectedRows} evento(s) con más de 12 meses eliminados`);
  }
}

async function expirarUbicaciones() {
  const limite = new Date(Date.now() - C.UBICACION_VIGENCIA_SEG * 1000);
  const [resultado] = await pool.query(
    'DELETE FROM ubicacion_actual WHERE actualizado < ?',
    [limite]
  );
  if (resultado.affectedRows) {
    console.log(`[job:ubicacion] ${resultado.affectedRows} ubicación(es) vencida(s) eliminada(s)`);
  }
}

function programar(nombre, ms, fn) {
  const ejecutar = () => fn().catch((err) => console.error(`[job:${nombre}]`, err.message));
  ejecutar();
  setInterval(ejecutar, ms).unref();
}

function iniciarJobs() {
  programar('suspensiones', 30 * 1000, reactivarSuspensionesVencidas);
  programar('limpieza', 60 * 60 * 1000, limpiezaPeriodica);
  programar('jornadas', 60 * 1000, cerrarJornadasSinPuntos);
  programar('puntos-recorrido', 24 * 60 * 60 * 1000, limpiarPuntoRecorrido);
  programar('eventos', 24 * 60 * 60 * 1000, limpiarEvento);
  programar('ubicaciones-vigencia', 30 * 1000, expirarUbicaciones);
}

module.exports = {
  iniciarJobs, reactivarSuspensionesVencidas, limpiezaPeriodica,
  cerrarJornadasSinPuntos, limpiarPuntoRecorrido, limpiarEvento, expirarUbicaciones, limpiarChat,
};
