// Tareas periodicas en el mismo proceso (sin dependencias).
const { pool, transaccion } = require('../config/db');
const C = require('../config/constantes');
const { ESTADOS_CUENTA, RETENCION_LOGIN_MESES } = C;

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
}

async function cerrarJornadasSinPuntos() {
  const ahora = new Date();
  const limite = new Date(ahora.getTime() - C.JORNADA_SIN_LATIDOS_MIN * 60 * 1000);
  const [resultado] = await pool.query(
    `UPDATE jornada j
        LEFT JOIN ubicacion_actual ua ON ua.id_vendedor = j.id_vendedor
       SET j.fin = COALESCE(ua.actualizado, j.inicio)
     WHERE j.fin IS NULL
       AND COALESCE(ua.actualizado, j.inicio) < ?`,
    [limite]
  );
  if (resultado.affectedRows) {
    console.log(`[job:jornada] ${resultado.affectedRows} jornada(s) cerrada(s) por falta de puntos`);
  }
}

async function existeTabla(nombreTabla) {
  const [filas] = await pool.query(
    `SELECT 1 FROM information_schema.tables
      WHERE table_schema = DATABASE() AND table_name = ? LIMIT 1`,
    [nombreTabla]
  );
  return filas.length > 0;
}

async function limpiarPuntoRecorrido() {
  const tienePuntoRecorrido = await existeTabla('punto_recorrido');
  const tabla = tienePuntoRecorrido ? 'punto_recorrido' : 'ubicacion_historial';
  const columnaFecha = tienePuntoRecorrido ? 'momento' : 'registrado';
  const [resultado] = await pool.query(
    `DELETE FROM ${tabla} WHERE ${columnaFecha} < DATE_SUB(?, INTERVAL ? DAY)`,
    [new Date(), C.RETENCION_PUNTOS_DIAS]
  );
  if (resultado.affectedRows) {
    console.log(`[job:ubicacion] ${resultado.affectedRows} punto(s) con más de 90 días eliminados`);
  }
}

async function limpiarEvento() {
  const tieneEvento = await existeTabla('evento');
  const tabla = tieneEvento ? 'evento' : 'evento_vendedor';
  const [resultado] = await pool.query(
    `DELETE FROM ${tabla} WHERE fecha < DATE_SUB(?, INTERVAL ? MONTH)`,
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
  cerrarJornadasSinPuntos, limpiarPuntoRecorrido, limpiarEvento, expirarUbicaciones,
  limpiarHistorialUbicaciones: limpiarPuntoRecorrido,
};
