const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const express = require('express');

let queryHandler;
const consultas = [];
const poolFalso = {
  async query(sql, params = []) {
    consultas.push({ sql: String(sql), params });
    return queryHandler(sql, params);
  },
};
const conexionFalsa = {
  query: (...args) => poolFalso.query(...args),
};
const rutaDb = path.resolve(__dirname, '../js/config/db.js');
require.cache[rutaDb] = {
  id: rutaDb,
  filename: rutaDb,
  loaded: true,
  exports: {
    pool: poolFalso,
    transaccion: async (fn) => fn(conexionFalsa),
  },
};

const rutasChat = require('../js/routes/chatRoutes');
const hub = require('../js/ws/hub');
const chatService = require('../js/services/chatService');
const { manejadorErrores } = require('../js/middlewares/errores');

let servidor;
let base;
let socketsRegistrados;

async function iniciarServidor({ usarSesionReal = false } = {}) {
  const app = express();
  app.use(express.json());
  const autenticar = (req, _res, next) => {
    req.usuario = {
      id: Number(req.headers['x-test-user'] || 3),
      tipo: req.headers['x-test-type'] || 'Cliente',
    };
    next();
  };
  app.use('/api/chat', usarSesionReal ? rutasChat : rutasChat.crearRouter({ autenticar }));
  app.use(manejadorErrores);
  servidor = http.createServer(app);
  await new Promise((resolve) => servidor.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${servidor.address().port}`;
}

async function pedir(ruta, { method = 'GET', body, headers = {} } = {}) {
  const respuesta = await fetch(`${base}/api/chat${ruta}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  return { status: respuesta.status, cuerpo: await respuesta.json() };
}

async function cerrarServidor() {
  for (const conn of socketsRegistrados) hub.quitar(conn);
  socketsRegistrados = [];
  if (servidor) await new Promise((resolve) => servidor.close(resolve));
  servidor = null;
}

function registrarSocket(idUsuario, enviar) {
  const conn = {
    idUsuario,
    ws: {
      readyState: 1,
      send: (datos, callback) => {
        enviar(JSON.parse(datos));
        if (callback) callback();
      },
    },
  };
  socketsRegistrados.push(conn);
  hub.registrar(conn);
}

test.beforeEach(async () => {
  consultas.length = 0;
  socketsRegistrados = [];
  queryHandler = async (sql) => {
    throw new Error(`Consulta SQL inesperada en prueba: ${sql}`);
  };
  await iniciarServidor();
});

test.afterEach(cerrarServidor);

test('la instancia de rutas de producción exige sesión Bearer', async () => {
  await cerrarServidor();
  await iniciarServidor({ usarSesionReal: true });
  const respuesta = await fetch(`${base}/api/chat/no-leidos`);
  assert.equal(respuesta.status, 401);
});

test('cuenta caracteres Unicode y permite exactamente 500 caracteres', () => {
  assert.equal(chatService.normalizarTexto('😀'.repeat(500)), '😀'.repeat(500));
  assert.throws(() => chatService.normalizarTexto('😀'.repeat(501)), { status: 400 });
});

test('envía texto válido, normaliza saltos y avisa solo al destinatario sin incluir el texto', async () => {
  const avisosDestinatario = [];
  const avisosEmisor = [];
  registrarSocket(7, (aviso) => avisosDestinatario.push(aviso));
  registrarSocket(3, (aviso) => avisosEmisor.push(aviso));
  let textoGuardado;
  queryHandler = async (sql, params = []) => {
    if (sql.includes('FROM conversacion') && sql.includes('WHERE id_conversacion = ?')) {
      return [[{ id_conversacion: 12, id_cliente: 3, id_vendedor: 7 }]];
    }
    if (sql.startsWith('SELECT id_estado_cuenta FROM usuario')) return [[{ id_estado_cuenta: 1 }]];
    if (sql.startsWith('INSERT INTO mensaje')) {
      textoGuardado = params[2];
      return [{ insertId: 91, affectedRows: 1 }];
    }
    if (sql.includes('FROM mensaje') && sql.includes('WHERE id_mensaje = ?')) {
      return [[{
        id_mensaje: '91',
        id_emisor: 3,
        texto: textoGuardado,
        fecha: new Date('2026-11-28T17:03:11.000Z'),
      }]];
    }
    throw new Error(`Consulta inesperada: ${sql}`);
  };

  const resultado = await pedir('/conversaciones/12/mensajes', {
    method: 'POST',
    body: { texto: 'Hola\r\nmundo\t!', imagen: 'campo ignorado' },
  });

  assert.equal(resultado.status, 201);
  assert.equal(resultado.cuerpo.mensaje.texto, 'Hola\nmundo !');
  assert.equal(resultado.cuerpo.mensaje.id_mensaje, 91);
  assert.equal(resultado.cuerpo.mensaje.es_mio, true);
  assert.deepEqual(avisosDestinatario, [{
    type: 'chat_message',
    id_conversacion: 12,
    id_mensaje: 91,
  }]);
  assert.deepEqual(avisosEmisor, []);
  assert.equal(JSON.stringify(avisosDestinatario).includes('Hola'), false);
});

test('rechaza texto vacío, de más de 500 caracteres, con control o con más de seis líneas', async () => {
  const casos = [
    { texto: '' },
    { texto: '   \n \t ' },
    { texto: 'a'.repeat(501) },
    { texto: 'hola\u0001mundo' },
    { texto: '1\n2\n3\n4\n5\n6\n7' },
  ];

  for (const body of casos) {
    const resultado = await pedir('/conversaciones/12/mensajes', { method: 'POST', body });
    assert.equal(resultado.status, 400);
    assert.ok(Array.isArray(resultado.cuerpo.errores));
  }
  assert.equal(consultas.length, 0);
});

test('rechaza multipart y campos de archivo o URL sin texto antes de cualquier escritura', async () => {
  let escrituras = 0;
  queryHandler = async (sql) => {
    if (/^(INSERT|UPDATE|DELETE)/i.test(sql.trim())) escrituras += 1;
    throw new Error(`No debería consultar la base: ${sql}`);
  };
  for (const body of [{ imagen: 'x' }, { url: 'https://example.test/x' }, { adjunto: 'x' }]) {
    const resultado = await pedir('/conversaciones/12/mensajes', { method: 'POST', body });
    assert.equal(resultado.status, 400);
  }

  const boundary = '----tamalon-chat-test';
  const multipart = await fetch(`${base}/api/chat/conversaciones/12/mensajes`, {
    method: 'POST',
    headers: { 'Content-Type': `multipart/form-data; boundary=${boundary}` },
    body: `--${boundary}\r\nContent-Disposition: form-data; name="adjunto"; filename="x.png"\r\nContent-Type: image/png\r\n\r\nfake\r\n--${boundary}--\r\n`,
  });
  assert.equal(multipart.status, 400);
  assert.ok(Array.isArray((await multipart.json()).errores));
  assert.equal(escrituras, 0);
});

test('administrador recibe 403 y no ejecuta consultas', async () => {
  const resultado = await pedir('/no-leidos', {
    headers: { 'x-test-type': 'Administrador' },
  });
  assert.equal(resultado.status, 403);
  assert.equal(consultas.length, 0);
});

test('cliente crea una conversación y el segundo intento devuelve la existente', async () => {
  let existente = false;
  queryHandler = async (sql) => {
    if (sql.includes('FROM cliente')) return [[{ id_cliente: 3 }]];
    if (sql.includes('FROM vendedor v')) return [[{ id_estado_cuenta: 1 }]];
    if (sql.includes('FROM conversacion') && sql.includes('id_cliente = ? AND id_vendedor = ?')) {
      return [existente ? [{ id_conversacion: 12 }] : []];
    }
    if (sql.startsWith('INSERT INTO conversacion')) {
      existente = true;
      return [{ insertId: 12, affectedRows: 1 }];
    }
    throw new Error(`Consulta inesperada: ${sql}`);
  };

  const primero = await pedir('/conversaciones', { method: 'POST', body: { id_vendedor: 7 } });
  const segundo = await pedir('/conversaciones', { method: 'POST', body: { id_vendedor: 7 } });
  assert.equal(primero.status, 201);
  assert.deepEqual(primero.cuerpo, { id_conversacion: 12, creada: true });
  assert.equal(segundo.status, 200);
  assert.deepEqual(segundo.cuerpo, { id_conversacion: 12, creada: false });
});

test('vendedor no puede iniciar conversaciones', async () => {
  const resultado = await pedir('/conversaciones', {
    method: 'POST',
    body: { id_vendedor: 7 },
    headers: { 'x-test-type': 'Vendedor', 'x-test-user': '7' },
  });
  assert.equal(resultado.status, 403);
  assert.equal(resultado.cuerpo.mensaje, 'Solo los clientes pueden iniciar una conversación');
  assert.equal(consultas.length, 0);
});

test('vendedor inexistente da 404 y vendedor suspendido da 403 al iniciar', async () => {
  queryHandler = async (sql) => {
    if (sql.includes('FROM cliente')) return [[{ id_cliente: 3 }]];
    if (sql.includes('FROM vendedor v')) return [[]];
    throw new Error(`Consulta inesperada: ${sql}`);
  };
  let resultado = await pedir('/conversaciones', { method: 'POST', body: { id_vendedor: 7 } });
  assert.equal(resultado.status, 404);

  queryHandler = async (sql) => {
    if (sql.includes('FROM cliente')) return [[{ id_cliente: 3 }]];
    if (sql.includes('FROM vendedor v')) return [[{ id_estado_cuenta: 2 }]];
    throw new Error(`Consulta inesperada: ${sql}`);
  };
  resultado = await pedir('/conversaciones', { method: 'POST', body: { id_vendedor: 7 } });
  assert.equal(resultado.status, 403);
  assert.equal(resultado.cuerpo.mensaje, 'Este usuario no está disponible para recibir mensajes');
});

test('usuario que no participa recibe 404 al leer y al enviar', async () => {
  queryHandler = async () => [[]];
  const lectura = await pedir('/conversaciones/12/mensajes');
  const envio = await pedir('/conversaciones/12/mensajes', {
    method: 'POST',
    body: { texto: 'Hola' },
  });
  for (const resultado of [lectura, envio]) {
    assert.equal(resultado.status, 404);
    assert.equal(resultado.cuerpo.mensaje, 'Conversación no encontrada');
  }
  assert.equal(consultas.some(({ sql }) => sql.startsWith('INSERT INTO mensaje')), false);
});

test('no permite enviar a la contraparte con cuenta suspendida', async () => {
  queryHandler = async (sql) => {
    if (sql.includes('FROM conversacion') && sql.includes('WHERE id_conversacion = ?')) {
      return [[{ id_conversacion: 12, id_cliente: 3, id_vendedor: 7 }]];
    }
    if (sql.startsWith('SELECT id_estado_cuenta FROM usuario')) return [[{ id_estado_cuenta: 2 }]];
    throw new Error(`Consulta inesperada: ${sql}`);
  };
  const resultado = await pedir('/conversaciones/12/mensajes', {
    method: 'POST',
    body: { texto: 'Hola' },
  });
  assert.equal(resultado.status, 403);
  assert.equal(resultado.cuerpo.mensaje, 'Este usuario no está disponible para recibir mensajes');
  assert.equal(consultas.some(({ sql }) => sql.startsWith('INSERT INTO mensaje')), false);
});

test('limita a 30 mensajes por usuario dentro de una ventana deslizante de un minuto', async () => {
  let idMensaje = 100;
  let escrituras = 0;
  queryHandler = async (sql, params = []) => {
    if (sql.includes('FROM conversacion') && sql.includes('WHERE id_conversacion = ?')) {
      return [[{ id_conversacion: 12, id_cliente: 33, id_vendedor: 7 }]];
    }
    if (sql.startsWith('SELECT id_estado_cuenta FROM usuario')) return [[{ id_estado_cuenta: 1 }]];
    if (sql.startsWith('INSERT INTO mensaje')) {
      escrituras += 1;
      return [{ insertId: ++idMensaje, affectedRows: 1 }];
    }
    if (sql.includes('FROM mensaje') && sql.includes('WHERE id_mensaje = ?')) {
      return [[{
        id_mensaje: String(params[0]),
        id_emisor: 33,
        texto: 'Hola',
        fecha: new Date(),
      }]];
    }
    throw new Error(`Consulta inesperada: ${sql}`);
  };
  const opciones = {
    method: 'POST',
    body: { texto: 'Hola' },
    headers: { 'x-test-user': '33' },
  };
  for (let i = 0; i < 30; i += 1) {
    assert.equal((await pedir('/conversaciones/12/mensajes', opciones)).status, 201);
  }
  const limite = await pedir('/conversaciones/12/mensajes', opciones);
  assert.equal(limite.status, 429);
  assert.equal(limite.cuerpo.mensaje, 'Estás enviando mensajes demasiado rápido. Espera un momento');
  assert.equal(escrituras, 30);
});

test('rechaza usar despues_de y antes_de juntos', async () => {
  const resultado = await pedir('/conversaciones/12/mensajes?despues_de=10&antes_de=20');
  assert.equal(resultado.status, 400);
  assert.ok(Array.isArray(resultado.cuerpo.errores));
  assert.equal(consultas.length, 0);
});

test('paginación antes_de devuelve los mensajes más antiguos en orden ascendente sin marcar lectura', async () => {
  queryHandler = async (sql) => {
    if (sql.includes('FROM conversacion') && sql.includes('WHERE id_conversacion = ?')) {
      return [[{ id_conversacion: 12, id_cliente: 3, id_vendedor: 7 }]];
    }
    if (sql.includes('FROM mensaje') && sql.includes('ORDER BY id_mensaje DESC')) {
      return [[
        { id_mensaje: '89', id_emisor: 7, texto: 'Tres', fecha: new Date() },
        { id_mensaje: '88', id_emisor: 3, texto: 'Dos', fecha: new Date() },
        { id_mensaje: '87', id_emisor: 7, texto: 'Uno', fecha: new Date() },
      ]];
    }
    throw new Error(`Consulta inesperada: ${sql}`);
  };
  const resultado = await pedir('/conversaciones/12/mensajes?antes_de=90&limite=2');
  assert.deepEqual(resultado.cuerpo.mensajes.map((fila) => fila.id_mensaje), [88, 89]);
  assert.equal(resultado.cuerpo.hay_mas_antiguos, true);
  assert.equal(consultas.some(({ sql }) => sql.startsWith('UPDATE conversacion')), false);
});

test('paginación despues_de conserva orden ascendente y reporta si hay mensajes anteriores', async () => {
  queryHandler = async (sql) => {
    if (sql.includes('FROM conversacion') && sql.includes('WHERE id_conversacion = ?')) {
      return [[{ id_conversacion: 12, id_cliente: 3, id_vendedor: 7 }]];
    }
    if (sql.includes('FROM mensaje') && sql.includes('ORDER BY id_mensaje ASC')) {
      return [[{ id_mensaje: '91', id_emisor: 7, texto: 'Nuevo', fecha: new Date() }]];
    }
    if (sql.startsWith('SELECT 1 AS existe FROM mensaje')) return [[{ existe: 1 }]];
    if (sql.startsWith('UPDATE conversacion')) return [{ affectedRows: 1 }];
    throw new Error(`Consulta inesperada: ${sql}`);
  };
  const resultado = await pedir('/conversaciones/12/mensajes?despues_de=90');
  assert.deepEqual(resultado.cuerpo.mensajes.map((fila) => fila.id_mensaje), [91]);
  assert.equal(resultado.cuerpo.hay_mas_antiguos, true);
  assert.ok(consultas.some(({ sql }) => sql.startsWith('UPDATE conversacion')));
});

test('despues_de=0 permite cargar mensajes nuevos en una conversación inicialmente vacía', async () => {
  queryHandler = async (sql) => {
    if (sql.includes('FROM conversacion') && sql.includes('WHERE id_conversacion = ?')) {
      return [[{ id_conversacion: 12, id_cliente: 3, id_vendedor: 7 }]];
    }
    if (sql.includes('FROM mensaje') && sql.includes('ORDER BY id_mensaje ASC')) {
      return [[{ id_mensaje: '91', id_emisor: 7, texto: 'Mensaje desde web', fecha: new Date() }]];
    }
    if (sql.startsWith('SELECT 1 AS existe FROM mensaje')) return [[]];
    if (sql.startsWith('UPDATE conversacion')) return [{ affectedRows: 1 }];
    throw new Error(`Consulta inesperada: ${sql}`);
  };
  const resultado = await pedir('/conversaciones/12/mensajes?despues_de=0');
  assert.equal(resultado.status, 200);
  assert.deepEqual(resultado.cuerpo.mensajes.map((fila) => fila.texto), ['Mensaje desde web']);
});

test('no-leidos suma mensajes ajenos y consultar mensajes marca leído hasta el mayor ID', async () => {
  let marcaActualizada;
  queryHandler = async (sql, params = []) => {
    if (sql.includes('JOIN mensaje m ON m.id_conversacion = c.id_conversacion')) {
      return [[{ total: 3 }]];
    }
    if (sql.includes('FROM conversacion') && sql.includes('WHERE id_conversacion = ?')) {
      return [[{ id_conversacion: 12, id_cliente: 3, id_vendedor: 7 }]];
    }
    if (sql.includes('FROM mensaje') && sql.includes('ORDER BY id_mensaje DESC')) {
      return [[
        { id_mensaje: '90', id_emisor: 7, texto: 'Dos', fecha: new Date('2026-11-28T17:03:12.000Z') },
        { id_mensaje: '89', id_emisor: 3, texto: 'Uno', fecha: new Date('2026-11-28T17:03:11.000Z') },
      ]];
    }
    if (sql.startsWith('UPDATE conversacion')) {
      marcaActualizada = { sql, params };
      return [{ affectedRows: 1 }];
    }
    throw new Error(`Consulta inesperada: ${sql}`);
  };

  const noLeidos = await pedir('/no-leidos');
  const mensajes = await pedir('/conversaciones/12/mensajes?limite=2');
  assert.deepEqual(noLeidos.cuerpo, { total: 3 });
  assert.equal(mensajes.status, 200);
  assert.deepEqual(mensajes.cuerpo.mensajes.map((fila) => fila.id_mensaje), [89, 90]);
  assert.equal(mensajes.cuerpo.mensajes[0].es_mio, true);
  assert.equal(mensajes.cuerpo.hay_mas_antiguos, false);
  assert.match(marcaActualizada.sql, /leido_cliente_hasta = GREATEST\(leido_cliente_hasta, \?\)/);
  assert.deepEqual(marcaActualizada.params, ['90', 12]);
});

test('bandeja pagina por el último mensaje y no incluye conversaciones vacías', async () => {
  let consultaBandeja;
  queryHandler = async (sql) => {
    if (sql.includes('JOIN vw_usuario')) {
      consultaBandeja = sql;
      return [[{
        id_conversacion: 12,
        id_contraparte: 7,
        nombre_completo: 'Juan Pérez',
        foto_perfil: null,
        id_ultimo: '90',
        texto_ultimo: 'Buenas tardes',
        fecha_ultimo: new Date('2026-11-28T17:03:11.000Z'),
        emisor_ultimo: 7,
        no_leidos: 2,
      }]];
    }
    if (sql.includes('SELECT COUNT(*) AS total')) return [[{ total: 1 }]];
    throw new Error(`Consulta inesperada: ${sql}`);
  };
  const resultado = await pedir('/conversaciones?pagina=1&limite=20');
  assert.equal(resultado.status, 200);
  assert.equal(resultado.cuerpo.conversaciones.length, 1);
  assert.deepEqual(resultado.cuerpo.conversaciones[0].contraparte, {
    id_usuario: 7,
    nombre_completo: 'Juan Pérez',
    foto_perfil: null,
  });
  assert.equal(resultado.cuerpo.conversaciones[0].ultimo_mensaje.es_mio, false);
  assert.match(consultaBandeja, /JOIN \(\s*SELECT id_conversacion, MAX\(id_mensaje\)/);
  assert.match(consultaBandeja, /JOIN mensaje m ON m\.id_mensaje = ultimo\.id_ultimo/);
});
