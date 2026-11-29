require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

const raiz = path.resolve(__dirname, '..');
const directorios = ['js', 'server.js'];

function archivosJs(actual) {
  if (actual.endsPath) return [];
  const ruta = path.resolve(actual);
  const stat = fs.statSync(ruta);
  if (stat.isFile()) return ruta.endsWith('.js') ? [ruta] : [];
  return fs.readdirSync(ruta).flatMap((nombre) => archivosJs(path.join(ruta, nombre)));
}

function configSSL() {
  if (process.env.DB_SSL !== 'true') return undefined;
  let ca;
  if (process.env.DB_SSL_CA) ca = process.env.DB_SSL_CA.replace(/\\n/g, '\n');
  else {
    const rutaCert = path.join(raiz, 'certs', 'aiven-ca.pem');
    if (fs.existsSync(rutaCert)) ca = fs.readFileSync(rutaCert);
  }
  return ca ? { rejectUnauthorized: true, ca } : { rejectUnauthorized: true };
}

function extraer(argumento) {
  if (argumento.startsWith('`')) {
    const fin = argumento.lastIndexOf('`');
    const texto = argumento.slice(1, fin);
    if (texto.includes('${')) return { sql: texto, dinamica: true };
    return { sql: texto, dinamica: false };
  }
  const comilla = argumento[0];
  if (comilla !== "'" && comilla !== '"') return null;
  const fin = argumento.lastIndexOf(comilla);
  if (fin <= 0) return null;
  return { sql: argumento.slice(1, fin).replace(/\\'/g, "'").replace(/\\"/g, '"'), dinamica: false };
}

function candidatos(ruta) {
  const texto = fs.readFileSync(ruta, 'utf8');
  const regex = /\.(?:query|execute)\(\s*((?:`[\s\S]*?`|'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"))/g;
  const encontrados = [];
  let coincidencia;
  while ((coincidencia = regex.exec(texto))) {
    const argumento = coincidencia[1].trim();
    const extraido = extraer(argumento);
    if (extraido) encontrados.push({ ...extraido, ruta: path.relative(raiz, ruta) });
  }
  return encontrados;
}

function filas(...registros) {
  return [registros];
}

function resultadoSimulado(sql) {
  const normal = sql.replace(/\s+/g, ' ').trim();
  if (normal.startsWith('SELECT COUNT(*) AS total FROM conversacion c')) return filas({ total: 0 });
  if (normal.startsWith('SELECT id_cliente FROM cliente')) return filas({ id_cliente: 3 });
  if (normal.startsWith('SELECT u.id_estado_cuenta FROM vendedor v')) return filas({ id_estado_cuenta: 1 });
  if (normal.startsWith('SELECT id_estado_cuenta FROM usuario')) return filas({ id_estado_cuenta: 1 });
  if (normal.startsWith('SELECT id_conversacion, id_cliente, id_vendedor FROM conversacion')) {
    return filas({ id_conversacion: 12, id_cliente: 3, id_vendedor: 7 });
  }
  if (normal.startsWith('SELECT CAST(id_mensaje AS CHAR) AS id_mensaje')) {
    return filas({
      id_mensaje: '90', id_emisor: 3, texto: 'Mensaje de prueba', fecha: new Date(),
    });
  }
  if (normal.startsWith('SELECT 1 AS existe FROM mensaje')) return filas({ existe: 1 });
  if (normal.startsWith('SELECT COUNT(*) AS total FROM information_schema.tables')) return filas({ total: 2 });
  if (normal.startsWith('DELETE FROM mensaje') || normal.startsWith('DELETE FROM conversacion')) {
    return [{ affectedRows: 0 }];
  }
  if (normal.startsWith('SELECT COUNT(*) AS total FROM vw_usuario')) return filas({ total: 0 });
  if (normal.startsWith('SELECT id_usuario, nombre_completo, correo')) return filas();
  if (normal.startsWith('SELECT u.id_usuario, r.nombre AS rol')) {
    return filas({ id_usuario: 20, rol: 'Cliente', estado_cuenta: 'Activa' });
  }
  if (normal.startsWith('SELECT c.id_catalogo, c.id_vendedor, c.nombre, c.visible')) {
    return filas({ id_catalogo: 3, id_vendedor: 12, nombre: 'Catálogo', visible: 1 });
  }
  if (normal.startsWith('SELECT p.id_producto, p.id_catalogo') && normal.includes('JOIN vendedor v')) {
    return filas({
      id_producto: 9, id_catalogo: 3, id_categoria: 1, categoria: 'General',
      nombre: 'Producto', descripcion: 'Descripción', precio: '10.00',
      imagen: null, visible: 1, fecha_creacion: new Date(), id_tipo_vendedor: 1,
    });
  }
  if (normal.startsWith('SELECT p.id_producto, p.id_catalogo') && normal.includes('JOIN categoria_producto cp')) {
    return filas({
      id_producto: 9, id_catalogo: 3, id_categoria: 1, categoria: 'General',
      nombre: 'Producto', descripcion: 'Descripción', precio: '10.00', imagen: null, visible: 1,
    });
  }
  if (normal.startsWith('SELECT 1 AS es_premium FROM premium_vendedor')) return filas();
  if (normal.startsWith('SELECT COUNT(*) AS total FROM ruta')) return filas({ total: 0 });
  if (normal.startsWith('SELECT id_dia FROM dia_semana')) return filas({ id_dia: 1 });
  if (normal.startsWith('SELECT id_ruta FROM ruta') && normal.includes('AND id_ruta <> ?')) return filas();
  if (normal.startsWith('SELECT id_ruta FROM ruta WHERE id_ruta = ? AND id_vendedor')) return filas({ id_ruta: 30 });
  if (normal.startsWith('SELECT 1 AS es_premium') && normal.includes('FROM vendedor')) return filas({ es_premium: 0 });
  if (normal.startsWith('SELECT id_usuario, nombre_completo') || normal.startsWith('SELECT u.id_usuario, CONCAT')) return filas();
  if (normal.startsWith('SELECT * FROM (') || normal.startsWith('SELECT u.id_usuario, CONCAT')) return filas();
  if (normal.startsWith('SELECT')) return filas();
  return [{ affectedRows: 1, insertId: 30 }];
}

async function capturarVariantesDinamicas() {
  const db = require(path.join(raiz, 'js', 'config', 'db'));
  const sesiones = require(path.join(raiz, 'js', 'services', 'sesionesService'));
  const pool = db.pool;
  const queryOriginal = pool.query;
  const getConnectionOriginal = pool.getConnection;
  const revocarOriginal = sesiones.revocarUsuario;
  const capturadas = [];
  const querySimulada = async (sql) => {
    if (typeof sql === 'string') capturadas.push(sql);
    return resultadoSimulado(String(sql));
  };
  const conexionSimulada = {
    query: querySimulada,
    beginTransaction: async () => {},
    commit: async () => {},
    rollback: async () => {},
    release: () => {},
  };
  pool.query = querySimulada;
  pool.getConnection = async () => conexionSimulada;
  sesiones.revocarUsuario = async () => {};
  try {
    const admin = require(path.join(raiz, 'js', 'Controladores', 'adminController'));
    const catalogos = require(path.join(raiz, 'js', 'Controladores', 'catalogoController'));
    const productos = require(path.join(raiz, 'js', 'Controladores', 'productoController'));
    const rutas = require(path.join(raiz, 'js', 'Controladores', 'rutasController'));
    const ubicacion = require(path.join(raiz, 'js', 'Controladores', 'ubicacionController'));
    const chat = require(path.join(raiz, 'js', 'services', 'chatService'));
    const jobs = require(path.join(raiz, 'js', 'jobs'));

    const ejecutar = (handler, req) => new Promise((resolve, reject) => {
      let respondido = false;
      const finalizar = () => {
        if (!respondido) {
          respondido = true;
          resolve();
        }
      };
      const res = {
        status() { return this; },
        json() { finalizar(); return this; },
        end() { finalizar(); return this; },
      };
      Promise.resolve(handler(req, res, (error) => {
        if (!respondido) {
          respondido = true;
          reject(error);
        }
      })).then(finalizar, reject);
    });

    await ejecutar(admin.buscarUsuarios, { query: { pagina: '1' } });
    await ejecutar(admin.buscarUsuarios, {
      query: { pagina: '1', buscar: 'Ana', rol: 'Vendedor', es_premium: 'true', id_tipo_vendedor: '1' },
    });
    await ejecutar(admin.suspenderIndefinidamente, {
      params: { id: '20' }, body: {}, usuario: { id: 1, tipo: 'Administrador' },
    });
    await ejecutar(catalogos.eliminarCatalogo, {
      params: { id: '3' }, usuario: { id: 12, tipo: 'Vendedor' },
    });
    await ejecutar(productos.actualizarProducto, {
      params: { id: '9' }, body: { nombre: 'Producto editado' }, usuario: { id: 12, tipo: 'Vendedor' },
    });

    const ruta = {
      nombre: 'Ruta de prueba',
      dia_semana: 'lunes',
      hora_inicio: '09:00',
      hora_fin: '12:00',
      waypoints: [
        { orden: 1, latitud: 19.43, longitud: -99.13 },
        { orden: 2, latitud: 19.44, longitud: -99.14 },
      ],
    };
    await ejecutar(rutas.crearRuta, { body: ruta, usuario: { id: 12, tipo: 'Vendedor' } });
    await ejecutar(rutas.actualizarRuta, {
      params: { id: '30' }, body: ruta, usuario: { id: 12, tipo: 'Vendedor' },
    });
    await ejecutar(ubicacion.obtenerCercanos, {
      query: { lat: '19.43', lng: '-99.13', id_tipo_vendedor: '1', buscar: 'tamal' },
    });
    await ejecutar(ubicacion.listarVendedores, {
      query: { pagina: '1', limite: '20', buscar: 'tamal' },
    });
    await chat.iniciarConversacion({ id: 3, tipo: 'Cliente' }, 7);
    await chat.listarConversaciones({ id: 3, tipo: 'Cliente' }, { pagina: '1', limite: '20' });
    await chat.listarConversaciones({ id: 7, tipo: 'Vendedor' }, { pagina: '1', limite: '20' });
    await chat.listarMensajes({ id: 3, tipo: 'Cliente' }, 12);
    await chat.listarMensajes({ id: 3, tipo: 'Cliente' }, 12, { despues_de: '90' });
    await chat.listarMensajes({ id: 3, tipo: 'Cliente' }, 12, { antes_de: '90' });
    await chat.listarMensajes({ id: 7, tipo: 'Vendedor' }, 12);
    await chat.enviarMensaje({ id: 3, tipo: 'Cliente' }, 12, { texto: 'Mensaje de prueba' });
    await chat.enviarMensaje({ id: 7, tipo: 'Vendedor' }, 12, { texto: 'Mensaje de prueba' });
    await chat.contarNoLeidos({ id: 3, tipo: 'Cliente' });
    await chat.contarNoLeidos({ id: 7, tipo: 'Vendedor' });
    await jobs.limpiarChat(new Date());
    return [...new Set(capturadas)];
  } finally {
    pool.query = queryOriginal;
    pool.getConnection = getConnectionOriginal;
    sesiones.revocarUsuario = revocarOriginal;
  }
}

function extraerFormasDinamicasCapturadas(consultas) {
  const normalizadas = consultas.map((sql) => sql.replace(/\s+/g, ' ').trim());
  const formas = [
    ['admin usuarios: conteo filtrado', (sql) => sql.startsWith('SELECT COUNT(*) AS total FROM vw_usuario WHERE')],
    ['admin usuarios: listado filtrado', (sql) => sql.startsWith('SELECT id_usuario, nombre_completo, correo') && sql.includes('FROM vw_usuario WHERE')],
    ['admin: cuenta con bloqueo', (sql) => sql.startsWith('SELECT u.id_usuario, r.nombre AS rol') && sql.endsWith('FOR UPDATE')],
    ['catálogo: lectura con bloqueo', (sql) => sql.startsWith('SELECT c.id_catalogo, c.id_vendedor') && sql.endsWith('FOR UPDATE')],
    ['producto: lectura con bloqueo', (sql) => sql.startsWith('SELECT p.id_producto, p.id_catalogo') && sql.includes('v.id_tipo_vendedor') && sql.endsWith('FOR UPDATE')],
    ['producto: campos actualizados', (sql) => sql.startsWith('UPDATE producto SET nombre = ? WHERE')],
    ['ruta: excluir ruta actual', (sql) => sql.startsWith('SELECT id_ruta FROM ruta') && sql.includes('AND id_ruta <> ?')],
    ['ubicación: cercanos con filtros', (sql) => sql.startsWith('SELECT * FROM (') && sql.includes('v.id_tipo_vendedor = ?') && sql.includes('p.nombre LIKE ?')],
    ['vendedores: búsqueda por nombre', (sql) =>
      sql.startsWith('SELECT u.id_usuario, CONCAT') && sql.includes('AND CONCAT(u.nombre')],
    ['chat: participación de cliente', (sql) =>
      sql.startsWith('SELECT id_conversacion, id_cliente, id_vendedor') && sql.includes('AND id_cliente = ?')],
    ['chat: participación de vendedor', (sql) =>
      sql.startsWith('SELECT id_conversacion, id_cliente, id_vendedor') && sql.includes('AND id_vendedor = ?')],
    ['chat: bandeja de cliente', (sql) =>
      sql.startsWith('SELECT c.id_conversacion') && sql.includes('no_leido.id_emisor = c.id_vendedor') && sql.includes('c.leido_cliente_hasta')],
    ['chat: bandeja de vendedor', (sql) =>
      sql.startsWith('SELECT c.id_conversacion') && sql.includes('no_leido.id_emisor = c.id_cliente') && sql.includes('c.leido_vendedor_hasta')],
    ['chat: conteo de conversaciones de cliente', (sql) =>
      sql.startsWith('SELECT COUNT(*) AS total FROM conversacion c WHERE c.id_cliente = ?')],
    ['chat: conteo de conversaciones de vendedor', (sql) =>
      sql.startsWith('SELECT COUNT(*) AS total FROM conversacion c WHERE c.id_vendedor = ?')],
    ['chat: mensajes por cursor posterior', (sql) =>
      sql.startsWith('SELECT CAST(id_mensaje AS CHAR)') && sql.includes('id_mensaje > ? ORDER BY id_mensaje ASC')],
    ['chat: mensajes por cursor anterior', (sql) =>
      sql.startsWith('SELECT CAST(id_mensaje AS CHAR)') && sql.includes('id_mensaje < ? ORDER BY id_mensaje DESC')],
    ['chat: marcar leído por cliente', (sql) =>
      sql.startsWith('UPDATE conversacion SET leido_cliente_hasta = GREATEST(leido_cliente_hasta, ?')],
    ['chat: marcar leído por vendedor', (sql) =>
      sql.startsWith('UPDATE conversacion SET leido_vendedor_hasta = GREATEST(leido_vendedor_hasta, ?')],
    ['chat: no leídos de cliente', (sql) =>
      sql.startsWith('SELECT COUNT(*) AS total FROM conversacion c JOIN mensaje') && sql.includes('c.id_cliente = ?') && sql.includes('c.leido_cliente_hasta')],
    ['chat: no leídos de vendedor', (sql) =>
      sql.startsWith('SELECT COUNT(*) AS total FROM conversacion c JOIN mensaje') && sql.includes('c.id_vendedor = ?') && sql.includes('c.leido_vendedor_hasta')],
    ['chat: limpieza de mensajes', (sql) => sql.startsWith('DELETE FROM mensaje') && sql.includes('LIMIT 5000')],
    ['chat: limpieza de conversaciones vacías', (sql) => sql.startsWith('DELETE FROM conversacion') && sql.includes('NOT EXISTS') && sql.includes('LIMIT 5000')],
  ];
  const capturadas = [];
  for (const [nombre, coincide] of formas) {
    const consulta = normalizadas.find(coincide);
    if (!consulta) throw new Error(`No se pudo capturar la variante dinámica: ${nombre}`);
    capturadas.push(consulta);
  }
  return [...new Set(capturadas)];
}

async function main() {
  if (!process.env.DB_HOST || !process.env.DB_USER || !process.env.DB_NAME) {
    console.error('Faltan variables de conexión DB_HOST/DB_USER/DB_NAME en .env');
    process.exitCode = 1;
    return;
  }

  const archivos = directorios.flatMap((item) => archivosJs(path.join(raiz, item)));
  const todas = archivos.flatMap(candidatos)
    .filter((item) => /^\s*(SELECT|INSERT|UPDATE|DELETE|WITH|SHOW)\b/i.test(item.sql));

  const dinamicas = todas.filter((item) => item.dinamica);
  const estaticas = todas.filter((item) => !item.dinamica);
  const unicas = [...new Map(estaticas.map((item) => [`${item.ruta}:${item.sql}`, item])).values()];
  const capturadas = await capturarVariantesDinamicas();
  const formasDinamicas = extraerFormasDinamicasCapturadas(capturadas);
  const consultas = [...new Map([
    ...unicas,
    ...capturadas.map((sql) => ({ sql, ruta: 'variante capturada con controladores simulados' })),
  ].map((item) => [`${item.ruta}:${item.sql}`, item])).values()];

  const conexion = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME,
    timezone: 'Z',
    ssl: configSSL(),
  });

  let pasan = 0;
  let fallan = 0;
  const errores = [];
  try {
    const [[baseActual]] = await conexion.query('SELECT DATABASE() AS base_actual');
    const [[cantidadTablas]] = await conexion.query(
      `SELECT COUNT(*) AS total FROM information_schema.tables
       WHERE table_schema = DATABASE()`
    );
    console.log(`Base activa: ${baseActual.base_actual}`);
    console.log(`Tablas: ${cantidadTablas.total}`);

    for (let i = 0; i < consultas.length; i += 1) {
      const item = consultas[i];
      const nombre = `verificar_sql_${i}`;
      try {
        await conexion.query(`PREPARE ${nombre} FROM ${conexion.escape(item.sql)}`);
        await conexion.query(`DEALLOCATE PREPARE ${nombre}`);
        pasan += 1;
      } catch (error) {
        fallan += 1;
        errores.push({
          ruta: item.ruta,
          sql: item.sql.replace(/\s+/g, ' ').trim().slice(0, 240),
          error: error.code || error.message,
        });
      }
    }
  } finally {
    await conexion.end();
  }

  console.log(`SQL extraído y estático: ${unicas.length}`);
  console.log(`Consultas capturadas con controladores y servicios simulados: ${capturadas.length}`);
  console.log(`Formas dinámicas capturadas y validadas: ${formasDinamicas.length}`);
  console.log(`Consultas totales preparadas (estáticas + capturadas): ${consultas.length}`);
  console.log(`Pasan PREPARE: ${pasan}`);
  console.log(`Fallan PREPARE: ${fallan}`);
  console.log(`No pudieron extraerse como estático: ${dinamicas.length}`);
  for (const item of dinamicas) {
    console.log(`DINAMICO ${item.ruta}: ${item.sql.replace(/\s+/g, ' ').trim().slice(0, 180)}`);
  }
  for (const item of errores) {
    console.log(`FALLO ${item.ruta}: ${item.error}`);
    console.log(`  ${item.sql}`);
  }
  if (fallan) process.exitCode = 1;
}

main().catch((error) => {
  console.error(`No fue posible conectar o validar: ${error.code || error.message}`);
  process.exitCode = 1;
});
