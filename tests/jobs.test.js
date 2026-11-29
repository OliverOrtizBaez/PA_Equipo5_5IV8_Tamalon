const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

let queryHandler;
const fakePool = {
  query: (...args) => queryHandler(...args),
};
const dbPath = path.resolve(__dirname, '../js/config/db.js');
require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: { pool: fakePool, transaccion: async (fn) => fn(fakePool) },
};

const C = require('../js/config/constantes');
const jobs = require('../js/jobs');

test('constantes de jobs usan vigencia y retenciones del contrato v2', () => {
  assert.equal(C.UBICACION_VIGENCIA_SEG, 90);
  assert.equal(C.JORNADA_SIN_LATIDOS_MIN, 10);
  assert.equal(C.RETENCION_PUNTOS_DIAS, 90);
  assert.equal(C.RETENCION_EVENTOS_MESES, 12);
});

test('cerrar jornadas usa el último latido y el límite de 10 minutos', async () => {
  const consultas = [];
  queryHandler = async (sql, params = []) => {
    consultas.push({ sql, params });
    if (sql.includes('SELECT j.id_jornada')) {
      return [[{
        id_jornada: 21,
        inicio: new Date(Date.now() - 20 * 60 * 1000),
        ultimo_latido: new Date(Date.now() - 11 * 60 * 1000),
      }]];
    }
    if (sql.includes('SELECT latitud, longitud FROM ubicacion_historial')) {
      return [[{ latitud: 0, longitud: 0 }, { latitud: 0, longitud: 0.01 }]];
    }
    return [{ affectedRows: 2 }];
  };

  await jobs.cerrarJornadasSinPuntos();

  const seleccion = consultas.find(({ sql }) => sql.includes('SELECT j.id_jornada'));
  const actualizacion = consultas.find(({ sql }) => sql.startsWith('UPDATE jornada'));
  assert.match(seleccion.sql, /LEFT JOIN ubicacion_actual ua/);
  assert.match(seleccion.sql, /COALESCE\(ua\.actualizado, j\.inicio\) < \?/);
  assert.equal(seleccion.params[0] instanceof Date, true);
  assert.ok(Date.now() - seleccion.params[0].getTime() >= 10 * 60 * 1000 - 1000);
  assert.equal(actualizacion.params[0] instanceof Date, true);
  assert.equal(actualizacion.params[1], 1.11);
  assert.equal(actualizacion.params[2], 21);
});

test('limpieza elimina puntos y eventos según sus retenciones', async () => {
  const consultas = [];
  queryHandler = async (sql, params = []) => {
    consultas.push({ sql, params });
    if (sql.includes('information_schema.tables')) return [[]];
    return [{ affectedRows: 1 }];
  };

  await jobs.limpiarPuntoRecorrido();
  await jobs.limpiarEvento();

  assert.ok(consultas.some(({ sql }) =>
    sql.includes('ubicacion_historial') && sql.includes('INTERVAL ? DAY')
  ));
  assert.ok(consultas.some(({ sql }) =>
    sql.includes('evento_vendedor') && sql.includes('INTERVAL ? MONTH')
  ));
});

test('limpieza de chat borra por lotes y respeta las retenciones de mensajes y conversaciones', async () => {
  const consultas = [];
  let lotesMensajes = 0;
  queryHandler = async (sql, params = []) => {
    consultas.push({ sql, params });
    if (sql.includes('information_schema.tables')) return [[{ total: 2 }]];
    if (sql.startsWith('DELETE FROM mensaje')) {
      lotesMensajes += 1;
      return [{ affectedRows: lotesMensajes === 1 ? C.CHAT_LOTE_LIMPIEZA : 0 }];
    }
    if (sql.startsWith('DELETE FROM conversacion')) return [{ affectedRows: 2 }];
    throw new Error(`Consulta inesperada: ${sql}`);
  };
  const ahora = new Date('2026-11-28T00:00:00.000Z');

  await jobs.limpiarChat(ahora);

  const eliminacionesMensaje = consultas.filter(({ sql }) => sql.startsWith('DELETE FROM mensaje'));
  const eliminacionesConversacion = consultas.filter(({ sql }) => sql.startsWith('DELETE FROM conversacion'));
  assert.equal(eliminacionesMensaje.length, 2);
  assert.equal(eliminacionesMensaje[0].params[0], ahora);
  assert.equal(eliminacionesMensaje[0].params[1], C.RETENCION_MENSAJES_MESES);
  assert.match(eliminacionesMensaje[0].sql, /LIMIT 5000/);
  assert.equal(eliminacionesConversacion.length, 1);
  assert.equal(eliminacionesConversacion[0].params[1], C.RETENCION_CONVERSACIONES_VACIAS_DIAS);
  assert.match(eliminacionesConversacion[0].sql, /NOT EXISTS/);
});

test('expirar ubicaciones elimina filas anteriores a 90 segundos', async () => {
  let parametros = [];
  queryHandler = async (sql, params = []) => {
    if (sql.includes('DELETE FROM ubicacion_actual')) parametros = params;
    return [{ affectedRows: 1 }];
  };

  await jobs.expirarUbicaciones();

  assert.equal(parametros[0] instanceof Date, true);
  assert.ok(Date.now() - parametros[0].getTime() >= 90 * 1000 - 1000);
});
