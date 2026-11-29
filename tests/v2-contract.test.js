const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const crypto = require('node:crypto');

let queryHandler;
const fakePool = {
  query: (...args) => queryHandler(...args),
};
const fakeConnection = { query: (...args) => queryHandler(...args) };
const dbPath = path.resolve(__dirname, '../js/config/db.js');
require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: {
    pool: fakePool,
    transaccion: (fn) => fn(fakeConnection),
  },
};

const { crearCuenta } = require('../js/services/cuentasService');
const pagos = require('../js/Controladores/suscripcionController');
const ubicacion = require('../js/Controladores/ubicacionController');
const estadisticas = require('../js/Controladores/estadisticasController');
const eventos = require('../js/Controladores/eventosController');
const dispositivos = require('../js/Controladores/dispositivosController');
const fcm = require('../js/services/fcmService');
const { parsearRango } = estadisticas;
const admin = require('../js/Controladores/adminController');

async function llamar(handler, req) {
  const res = {
    statusCode: 200,
    body: undefined,
    status(codigo) { this.statusCode = codigo; return this; },
    json(body) { this.body = body; return this; },
    end() { return this; },
  };
  let error;
  await handler(req, res, (err) => { error = err; });
  return { res, error };
}

test('registro de vendedor guarda el tipo y control de acceso dentro de la transacción', async () => {
  const llamadas = [];
  queryHandler = async (sql, params = []) => {
    llamadas.push({ sql, params });
    if (sql.includes('FROM tipo_vendedor')) return [[{ id_tipo_vendedor: 3, nombre: 'Basura', icono: 'ic_tipo_basura' }]];
    if (sql.startsWith('INSERT INTO usuario')) return [{ insertId: 24 }];
    return [{ affectedRows: 1 }];
  };
  const cuenta = await crearCuenta({
    nombre: 'Rosa',
    apellidos: 'Pérez',
    correo: 'rosa@example.test',
    contrasena: 'Secreta123',
    confirmar_contrasena: 'Secreta123',
    id_tipo_vendedor: 3,
  }, 'Vendedor');
  assert.equal(cuenta.rol, 'Vendedor');
  assert.equal(cuenta.es_premium, false);
  assert.equal(cuenta.id_tipo_vendedor, 3);
  assert.ok(llamadas.some(({ sql }) => sql.startsWith('INSERT INTO vendedor')));
  assert.ok(llamadas.some(({ sql }) => sql.startsWith('INSERT INTO control_acceso')));
});

test('pago aprobado Premium es único y el segundo intento responde 409', async () => {
  process.env.PAGOS_MODO = 'demo';
  let premium = false;
  queryHandler = async (sql) => {
    if (sql.startsWith('SELECT id_vendedor FROM vendedor')) return [[{ id_vendedor: 7 }]];
    if (sql.startsWith('SELECT id_vendedor FROM premium_vendedor')) {
      return [premium ? [{ id_vendedor: 7 }] : []];
    }
    if (sql.startsWith('SELECT id_catalogo, visible FROM catalogo')) return [[]];
    if (sql.startsWith('SELECT id_producto')) return [[]];
    if (sql.startsWith('INSERT INTO pago')) return [{ insertId: 90 }];
    if (sql.startsWith('INSERT INTO premium_vendedor')) { premium = true; return [{ affectedRows: 1 }]; }
    return [{ affectedRows: 1 }];
  };
  const req = { usuario: { id: 7, tipo: 'Vendedor' }, body: {} };
  const primero = await llamar(pagos.procesarPagoPremium, req);
  assert.equal(primero.res.statusCode, 201);
  assert.deepEqual(primero.res.body, { es_premium: true, id_pago: 90 });
  const segundo = await llamar(pagos.procesarPagoPremium, req);
  assert.equal(segundo.error.status, 409);
});

test('estadísticas responde 403 con código PREMIUM_REQUERIDO', async () => {
  queryHandler = async () => [[{ es_premium: 0 }]];
  const { error } = await llamar(estadisticas.obtenerEstadisticasVendedor, {
    usuario: { id: 18, tipo: 'Vendedor' },
    query: { desde: '2026-01-01', hasta: '2026-01-07' },
  });
  assert.equal(error.status, 403);
  assert.equal(error.extra.codigo, 'PREMIUM_REQUERIDO');
});

test('estadísticas valida el máximo de 90 días y usa límites de fecha ZH-N', () => {
  const rango = parsearRango({ desde: '2026-04-04', hasta: '2026-04-04' });
  assert.equal(rango.inicio.toISOString(), '2026-04-04T06:00:00.000Z');
  assert.equal(rango.fin.toISOString(), '2026-04-05T05:59:59.999Z');
  assert.throws(
    () => parsearRango({ desde: '2026-01-01', hasta: '2026-04-01' }),
    /máximo 90 días/
  );
});

test('estadísticas agrupa vistas por hora y día de la zona de negocio', async () => {
  queryHandler = async (sql) => {
    if (sql.includes('SELECT es_premium FROM vw_usuario')) return [[{ es_premium: 1 }]];
    if (sql.includes('FROM jornada')) return [[]];
    if (sql.includes('FROM ubicacion_historial')) return [[]];
    if (sql.includes('SELECT te.clave, ev.id_producto, ev.fecha')) {
      return [[{ clave: 'vista_perfil', id_producto: null, fecha: new Date('2026-04-04T06:00:00.000Z') }]];
    }
    if (sql.includes('SELECT COUNT(*) AS total FROM evento_vendedor')) return [[{ total: 0 }]];
    if (sql.includes('FROM favorito')) return [[{ total: 0 }]];
    if (sql.includes('AS vistas')) return [[]];
    if (sql.includes('FROM producto p')) return [[]];
    return [[]];
  };
  const { res, error } = await llamar(estadisticas.obtenerEstadisticasVendedor, {
    usuario: { id: 8, tipo: 'Vendedor' },
    query: { desde: '2026-04-04', hasta: '2026-04-04' },
  });
  assert.equal(error, undefined);
  assert.equal(res.body.visitas.por_hora[0], 1);
  assert.equal(res.body.visitas.por_dia_semana[5], 1);
});

test('evento perfil acepta el payload móvil y registra el vendedor de referencia', async () => {
  const inserts = [];
  queryHandler = async (sql, params = []) => {
    if (sql.includes('FROM vendedor v JOIN usuario')) return [[{ id_vendedor: 12 }]];
    if (sql.startsWith('SELECT id_evento FROM evento_vendedor')) return [[]];
    if (sql.startsWith('INSERT INTO evento_vendedor')) inserts.push(params);
    return [{ affectedRows: 1 }];
  };
  const { res, error } = await llamar(eventos.registrarEvento, {
    usuario: { id: 8, tipo: 'Cliente' },
    body: { tipo: 'perfil', id_referencia: 12 },
  });
  assert.equal(error, undefined);
  assert.equal(res.statusCode, 201);
  assert.deepEqual(inserts, [[12, 1, 8, null]]);
});

test('evento catálogo resuelve id_catalogo al vendedor dueño', async () => {
  const inserts = [];
  queryHandler = async (sql, params = []) => {
    if (sql.includes('SELECT c.id_vendedor FROM catalogo c')) {
      assert.deepEqual(params, [42]);
      return [[{ id_vendedor: 12 }]];
    }
    if (sql.startsWith('SELECT id_evento FROM evento_vendedor')) return [[]];
    if (sql.startsWith('INSERT INTO evento_vendedor')) inserts.push(params);
    return [{ affectedRows: 1 }];
  };
  const { res, error } = await llamar(eventos.registrarEvento, {
    usuario: { id: 8, tipo: 'Cliente' },
    body: { tipo: 'catalogo', id_referencia: 42 },
  });
  assert.equal(error, undefined);
  assert.equal(res.statusCode, 201);
  assert.deepEqual(inserts, [[12, 2, 8, null]]);
});

test('registro de dispositivo asocia el token push con la cuenta autenticada', async () => {
  let llamada;
  queryHandler = async (sql, params = []) => {
    llamada = { sql, params };
    return [{ affectedRows: 1 }];
  };
  const { res, error } = await llamar(dispositivos.registrarDispositivo, {
    usuario: { id: 8, tipo: 'Cliente' },
    body: { token_push: 'token-push-firebase-de-prueba-123456', plataforma: 'android' },
  });
  assert.equal(error, undefined);
  assert.equal(res.body.registrado, true);
  assert.match(llamada.sql, /ON DUPLICATE KEY UPDATE/);
  assert.deepEqual(llamada.params, [8, 'token-push-firebase-de-prueba-123456', 'android']);
});

test('FCM firma la aserción de servicio y envía el aviso sin depender de una red real', async () => {
  const anteriorFetch = global.fetch;
  const anteriorCuenta = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  const claves = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  process.env.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify({
    project_id: 'tamalon-test',
    client_email: 'fcm-test@example.test',
    private_key: claves.privateKey.export({ type: 'pkcs8', format: 'pem' }),
  });
  const llamadas = [];
  global.fetch = async (url, options) => {
    llamadas.push({ url, options });
    if (url === 'https://oauth2.googleapis.com/token') {
      return { ok: true, status: 200, json: async () => ({ access_token: 'access-token-test', expires_in: 3600 }) };
    }
    return { ok: true, status: 200, json: async () => ({}) };
  };
  try {
    const resultado = await fcm.enviarNotificacion('push-token-test', 'Título', 'Mensaje');
    assert.deepEqual(resultado, { configurado: true, enviada: true });
    assert.equal(llamadas.length, 2);
    const jwt = new URLSearchParams(llamadas[0].options.body).get('assertion').split('.');
    assert.equal(
      crypto.verify(
        'RSA-SHA256',
        Buffer.from(`${jwt[0]}.${jwt[1]}`),
        claves.publicKey,
        Buffer.from(jwt[2], 'base64url')
      ),
      true
    );
    assert.equal(llamadas[1].url, 'https://fcm.googleapis.com/v1/projects/tamalon-test/messages:send');
    assert.match(llamadas[1].options.body, /push-token-test/);
  } finally {
    global.fetch = anteriorFetch;
    if (anteriorCuenta === undefined) delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    else process.env.FIREBASE_SERVICE_ACCOUNT_JSON = anteriorCuenta;
  }
});

test('actualizar ubicación acepta latitud y longitud y conserva el filtrado del historial GPS', async () => {
  let inserts = 0;
  queryHandler = async (sql) => {
    if (sql.includes('FROM jornada WHERE id_vendedor')) return [[{ id_jornada: 55 }]];
    if (sql.includes('FROM ubicacion_historial')) {
      return [[{ latitud: 19.43, longitud: -99.13, registrado: new Date() }]];
    }
    if (sql.startsWith('INSERT INTO ubicacion_historial')) { inserts += 1; return [{ affectedRows: 1 }]; }
    if (sql.startsWith('SELECT latitud, longitud, actualizado FROM ubicacion_actual')) {
      return [[{ latitud: '19.43', longitud: '-99.13', actualizado: new Date() }]];
    }
    return [{ affectedRows: 1 }];
  };
  const { res, error } = await llamar(ubicacion.actualizarUbicacion, {
    usuario: { id: 9, tipo: 'Vendedor' },
    body: { latitud: 19.43, longitud: -99.13 },
  });
  assert.equal(error, undefined);
  assert.equal(inserts, 0);
  assert.equal(res.body.ubicacion.latitud, 19.43);
  assert.equal(res.body.ubicacion.longitud, -99.13);
  assert.ok(res.body.ubicacion.ultima_actualizacion instanceof Date);
});

test('actualizar ubicación conserva el formato histórico de puntos', async () => {
  let inserts = 0;
  queryHandler = async (sql) => {
    if (sql.includes('FROM jornada WHERE id_vendedor')) return [[{ id_jornada: 55 }]];
    if (sql.includes('FROM ubicacion_historial')) {
      return [[{ latitud: 0, longitud: 0, registrado: new Date() }]];
    }
    if (sql.startsWith('INSERT INTO ubicacion_historial')) { inserts += 1; return [{ affectedRows: 1 }]; }
    if (sql.startsWith('SELECT latitud, longitud, actualizado FROM ubicacion_actual')) {
      return [[{ latitud: 0, longitud: 0.00005, actualizado: new Date() }]];
    }
    return [{ affectedRows: 1 }];
  };
  const { res, error } = await llamar(ubicacion.actualizarUbicacion, {
    usuario: { id: 9, tipo: 'Vendedor' },
    body: { puntos: [{ latitud: 0, longitud: 0.00005, t: Date.now() }] },
  });
  assert.equal(error, undefined);
  assert.equal(inserts, 0);
});

test('cercanos filtra jornada abierta y ubicación reciente con el contrato móvil', async () => {
  let sqlCercanos = '';
  let paramsCercanos = [];
  queryHandler = async (sql, params = []) => {
    sqlCercanos = sql;
    paramsCercanos = params;
    return [[{
      id_usuario: 14,
      nombre_completo: 'Vendedora Ejemplo',
      foto_perfil: 'foto.jpg',
      rol: 'vendedor',
      id_tipo_vendedor: 4,
      plan: 'premium',
      latitud: '19.43',
      longitud: '-99.13',
      distancia_m: '150',
      ultima_actualizacion: new Date(),
    }]];
  };
  const { res, error } = await llamar(ubicacion.obtenerCercanos, {
    query: { lat: '19.4', lng: '-99.1', radio_km: '2' },
  });
  assert.equal(error, undefined);
  assert.match(sqlCercanos, /j\.fin IS NULL/);
  assert.match(sqlCercanos, /ua\.actualizado >= \?/);
  assert.match(sqlCercanos, /u\.id_estado_cuenta = 1/);
  assert.equal(paramsCercanos[0], -99.1);
  assert.equal(paramsCercanos[1], 19.4);
  assert.ok(paramsCercanos[2] instanceof Date);
  assert.equal(paramsCercanos[3], 2000);
  assert.match(sqlCercanos, /v\.id_tipo_vendedor/);
  assert.deepEqual(Object.keys(res.body.vendedores[0]), [
    'id_usuario', 'nombre_completo', 'foto_perfil', 'rol', 'id_tipo_vendedor', 'plan',
    'latitud', 'longitud', 'distancia_m', 'ultima_actualizacion',
  ]);
  assert.equal(res.body.vendedores[0].latitud, 19.43);
  assert.equal(res.body.vendedores[0].id_tipo_vendedor, 4);
  assert.equal(res.body.vendedores[0].distancia_m, 150);
});

test('finalizar jornada responde kilometros con el nombre del contrato Android', async () => {
  queryHandler = async (sql) => {
    if (sql.startsWith('SELECT id_jornada, inicio FROM jornada')) {
      return [[{ id_jornada: 55, inicio: new Date(Date.now() - 60000) }]];
    }
    if (sql.startsWith('SELECT latitud, longitud FROM ubicacion_historial')) {
      return [[
        { latitud: 0, longitud: 0 },
        { latitud: 0, longitud: 0.01 },
      ]];
    }
    return [{ affectedRows: 1 }];
  };
  const { res, error } = await llamar(ubicacion.finalizarJornada, {
    usuario: { id: 9, tipo: 'Vendedor' },
  });
  assert.equal(error, undefined);
  assert.equal(typeof res.body.minutos, 'number');
  assert.equal(typeof res.body.kilometros, 'number');
  assert.equal(Object.prototype.hasOwnProperty.call(res.body, 'km'), false);
});

test('listado admin sin buscar devuelve todos y ordena por nombre, apellidos e ID', async () => {
  let sqlListado = '';
  queryHandler = async (sql) => {
    if (sql.startsWith('SELECT COUNT(*)')) return [[{ total: 1 }]];
    sqlListado = sql;
    return [[{
      id_usuario: 1, nombre_completo: 'Ana Díaz', correo: 'ana@example.test',
      rol: 'Cliente', es_premium: 0, estado_cuenta: 'Activa',
    }]];
  };
  const { res, error } = await llamar(admin.buscarUsuarios, { query: {} });
  assert.equal(error, undefined);
  assert.equal(res.body.usuarios.length, 1);
  assert.match(sqlListado, /ORDER BY nombre, apellidos, id_usuario/);
  assert.doesNotMatch(sqlListado, /WHERE/i);
});

test('las rutas de admin se cargan con todos sus handlers registrados', () => {
  const router = require('../js/routes/adminRoutes');
  assert.ok(router);
  assert.equal(typeof admin.cambiarPlan, 'function');
});

test('cambiar plan propaga errores de base de datos al manejador HTTP', async () => {
  const errorBase = new Error('fallo simulado de base');
  queryHandler = async () => { throw errorBase; };
  const { error } = await llamar(admin.cambiarPlan, {
    params: { id: '7' },
    body: { plan: 'Premium' },
    usuario: { id: 1, tipo: 'Administrador' },
  });
  assert.equal(error, errorBase);
});
