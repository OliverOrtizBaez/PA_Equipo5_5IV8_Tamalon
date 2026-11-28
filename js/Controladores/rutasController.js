const { pool, transaccion } = require('../config/db');
const C = require('../config/constantes');
const { ErrorHttp, ErrorValidacion, asyncHandler } = require('../utils/errores');
const { entero } = require('../utils/validaciones');

const DIAS = new Map([
  ['lunes', 'Lunes'], ['martes', 'Martes'], ['miercoles', 'Miércoles'], ['jueves', 'Jueves'],
  ['viernes', 'Viernes'], ['sabado', 'Sábado'], ['domingo', 'Domingo'],
]);

function normalizarDia(valor) {
  if (typeof valor !== 'string') return null;
  const normal = valor.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return DIAS.get(normal) || null;
}

function validarHora(valor, campo) {
  if (typeof valor !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(valor)) {
    throw new ErrorValidacion([`Dato inválido en ${campo}: formato HH:mm`]);
  }
  return `${valor}:00`;
}

function errorWaypoints(waypoints) {
  if (!Array.isArray(waypoints) || waypoints.length < 2 || waypoints.length > 50) {
    throw new ErrorValidacion(['Waypoints: debe haber de 2 a 50 puntos']);
  }
  const ordenes = new Set();
  for (const punto of waypoints) {
    if (!Number.isInteger(punto.orden) || typeof punto.latitud !== 'number' ||
        typeof punto.longitud !== 'number' || punto.latitud < -90 || punto.latitud > 90 ||
        punto.longitud < -180 || punto.longitud > 180 || ordenes.has(punto.orden)) {
      throw new ErrorValidacion(['Waypoints contienen datos inválidos']);
    }
    ordenes.add(punto.orden);
  }
}

async function listarRutas(req, res) {
  const [rutas] = await pool.query(
    `SELECT r.id_ruta, r.nombre, d.nombre AS dia_semana,
            DATE_FORMAT(r.hora_inicio, '%H:%i') AS hora_inicio,
            DATE_FORMAT(r.hora_fin, '%H:%i') AS hora_fin,
            IF(r.activa = 1, 'Activa', 'Inactiva') AS estado
       FROM ruta r JOIN dia_semana d ON d.id_dia = r.id_dia
      WHERE r.id_vendedor = ? ORDER BY d.id_dia, r.id_ruta`,
    [req.usuario.id]
  );
  for (const ruta of rutas) {
    const [waypoints] = await pool.query(
      'SELECT id_waypoint, orden, latitud, longitud FROM waypoint WHERE id_ruta = ? ORDER BY orden',
      [ruta.id_ruta]
    );
    ruta.horario = `${ruta.hora_inicio} a ${ruta.hora_fin}`;
    ruta.waypoints = waypoints;
  }
  res.json({ rutas });
}

const obtenerMisRutas = asyncHandler(listarRutas);

const obtenerRutasVendedor = asyncHandler(async (req, res) => {
  const id = entero(req.params.id);
  if (id === null) throw new ErrorHttp(400, 'Identificador de vendedor no válido');
  const [rutas] = await pool.query(
    `SELECT r.id_ruta, r.nombre, d.nombre AS dia_semana,
            DATE_FORMAT(r.hora_inicio, '%H:%i') AS hora_inicio,
            DATE_FORMAT(r.hora_fin, '%H:%i') AS hora_fin,
            'Activa' AS estado
       FROM ruta r JOIN dia_semana d ON d.id_dia = r.id_dia
      WHERE r.id_vendedor = ? AND r.activa = 1 ORDER BY d.id_dia`,
    [id]
  );
  for (const ruta of rutas) {
    const [waypoints] = await pool.query(
      'SELECT id_waypoint, orden, latitud, longitud FROM waypoint WHERE id_ruta = ? ORDER BY orden',
      [ruta.id_ruta]
    );
    ruta.horario = `${ruta.hora_inicio} a ${ruta.hora_fin}`;
    ruta.waypoints = waypoints;
  }
  res.json({ rutas });
});

async function guardarRuta(req, res, idExistente = null) {
  if (req.usuario.tipo !== C.TIPOS.VENDEDOR) {
    throw new ErrorHttp(403, 'Solo los vendedores pueden administrar rutas');
  }
  const nombre = typeof req.body?.nombre === 'string' ? req.body.nombre.trim() : '';
  if (nombre.length < 1 || nombre.length > 50) {
    throw new ErrorValidacion(['Dato inválido en Nombre: debe contener de 1 a 50 caracteres']);
  }
  const dia = normalizarDia(req.body?.dia_semana);
  if (!dia) throw new ErrorValidacion(['Dato inválido en dia_semana']);
  let horaInicio = req.body?.hora_inicio;
  let horaFin = req.body?.hora_fin;
  if ((!horaInicio || !horaFin) && typeof req.body?.horario === 'string') {
    const partes = req.body.horario.match(/^([0-2]\d:[0-5]\d)\s+a\s+([0-2]\d:[0-5]\d)$/);
    if (partes) [horaInicio, horaFin] = [partes[1], partes[2]];
  }
  horaInicio = validarHora(horaInicio, 'hora_inicio');
  horaFin = validarHora(horaFin, 'hora_fin');
  if (horaFin <= horaInicio) throw new ErrorValidacion(['Dato inválido en hora_fin: debe ser mayor que hora_inicio']);
  const estado = req.body?.estado;
  if (estado !== undefined && !['Activa', 'Inactiva'].includes(estado)) {
    throw new ErrorValidacion(['Dato inválido en estado: debe ser Activa o Inactiva']);
  }
  errorWaypoints(req.body?.waypoints);

  const ruta = await transaccion(async (conn) => {
    const [[premium]] = await conn.query(
      'SELECT 1 AS es_premium FROM premium_vendedor WHERE id_vendedor = ?',
      [req.usuario.id]
    );
    const limite = premium ? C.LIMITE_RUTAS_PREMIUM : C.LIMITE_RUTAS_GRATUITO;
    if (!idExistente) {
      const [[cantidad]] = await conn.query(
        'SELECT COUNT(*) AS total FROM ruta WHERE id_vendedor = ?',
        [req.usuario.id]
      );
      if (Number(cantidad.total) >= limite) {
        throw new ErrorHttp(403, `Tu plan permite hasta ${limite} ruta(s)`);
      }
    }
    const [[diaFila]] = await conn.query('SELECT id_dia FROM dia_semana WHERE nombre = ?', [dia]);
    if (!diaFila) throw new ErrorHttp(503, 'No están disponibles los días de ruta');
    const [[repetida]] = await conn.query(
      `SELECT id_ruta FROM ruta
       WHERE id_vendedor = ? AND id_dia = ?${idExistente ? ' AND id_ruta <> ?' : ''} LIMIT 1`,
      idExistente ? [req.usuario.id, diaFila.id_dia, idExistente] : [req.usuario.id, diaFila.id_dia]
    );
    if (repetida) throw new ErrorHttp(409, 'Ya tienes una ruta para ese día');

    let idRuta = idExistente;
    if (idExistente) {
      const [[propia]] = await conn.query(
        'SELECT id_ruta FROM ruta WHERE id_ruta = ? AND id_vendedor = ? FOR UPDATE',
        [idExistente, req.usuario.id]
      );
      if (!propia) throw new ErrorHttp(404, 'La ruta no existe');
      await conn.query(
        'UPDATE ruta SET nombre = ?, id_dia = ?, hora_inicio = ?, hora_fin = ?, activa = ? WHERE id_ruta = ?',
        [nombre, diaFila.id_dia, horaInicio, horaFin, estado === 'Inactiva' ? 0 : 1, idExistente]
      );
      await conn.query('DELETE FROM waypoint WHERE id_ruta = ?', [idExistente]);
    } else {
      const [insertada] = await conn.query(
        'INSERT INTO ruta (id_vendedor, id_dia, nombre, hora_inicio, hora_fin, activa) VALUES (?, ?, ?, ?, ?, ?)',
        [req.usuario.id, diaFila.id_dia, nombre, horaInicio, horaFin, estado === 'Inactiva' ? 0 : 1]
      );
      idRuta = insertada.insertId;
    }
    for (const punto of req.body.waypoints) {
      await conn.query(
        'INSERT INTO waypoint (id_ruta, orden, latitud, longitud) VALUES (?, ?, ?, ?)',
        [idRuta, punto.orden, punto.latitud, punto.longitud]
      );
    }
    return { id_ruta: idRuta };
  });
  res.status(idExistente ? 200 : 201).json(ruta);
}

const crearRuta = asyncHandler(async (req, res) => guardarRuta(req, res));
const actualizarRuta = asyncHandler(async (req, res) => {
  const id = entero(req.params.id);
  if (id === null) throw new ErrorHttp(400, 'Identificador de ruta no válido');
  await guardarRuta(req, res, id);
});

const eliminarRuta = asyncHandler(async (req, res) => {
  const id = entero(req.params.id);
  if (id === null) throw new ErrorHttp(400, 'Identificador de ruta no válido');
  await transaccion(async (conn) => {
    const [[ruta]] = await conn.query(
      'SELECT id_ruta FROM ruta WHERE id_ruta = ? AND id_vendedor = ? FOR UPDATE',
      [id, req.usuario.id]
    );
    if (!ruta) throw new ErrorHttp(404, 'La ruta no existe');
    await conn.query('DELETE FROM ruta WHERE id_ruta = ?', [id]);
  });
  res.json({ mensaje: 'Ruta eliminada' });
});

module.exports = { obtenerMisRutas, obtenerRutasVendedor, crearRuta, actualizarRuta, eliminarRuta };
