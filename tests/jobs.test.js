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
