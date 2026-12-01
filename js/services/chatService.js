const { pool, transaccion } = require('../config/db');
const C = require('../config/constantes');
const MSG = require('../utils/mensajes');
const { ErrorHttp, ErrorValidacion } = require('../utils/errores');
const { entero } = require('../utils/validaciones');
const hub = require('../ws/hub');

const MAX_ID_BIGINT = 9223372036854775807n;
const MAX_ID_SEGURO = BigInt(Number.MAX_SAFE_INTEGER);
const CONTROL = /\p{Cc}/u;
const enviosPorUsuario = new Map();
let proximaLimpiezaRate = 0;

function validarTipo(actor) {
  if (![C.TIPOS.CLIENTE, C.TIPOS.VENDEDOR].includes(actor?.tipo)) {
    throw new ErrorHttp(403, MSG.SIN_PERMISO);
  }
}

function leerIdConversacion(valor) {
  const id = entero(valor);
  if (id === null) throw new ErrorValidacion([MSG.CHAT_ID_CONVERSACION_INVALIDO]);
  return id;
}

function leerCursor(valor, { permitirCero = false } = {}) {
  const texto = String(valor);
  const formato = permitirCero ? /^(?:0|[1-9]\d{0,18})$/ : /^[1-9]\d{0,18}$/;
  if (!formato.test(texto)) throw new ErrorValidacion([MSG.CHAT_CURSOR_INVALIDO]);
  const id = BigInt(texto);
  if (id > MAX_ID_BIGINT) throw new ErrorValidacion([MSG.CHAT_CURSOR_INVALIDO]);
  return texto;
}

function idParaRespuesta(valor) {
  const texto = String(valor);
  const id = BigInt(texto);
  return id <= MAX_ID_SEGURO ? Number(id) : texto;
}

function normalizarTexto(valor) {
  if (typeof valor !== 'string') throw new ErrorValidacion([MSG.CHAT_TEXTO_CADENA]);

  let texto = valor.replace(/\r\n?/g, '\n').replace(/\t/g, ' ');
  if ([...texto].some((caracter) => caracter !== '\n' && CONTROL.test(caracter))) {
    throw new ErrorValidacion([MSG.CHAT_TEXTO_CONTROL]);
  }

  texto = texto.trim();
  const errores = [];
  const caracteres = [...texto].length;
  if (caracteres < 1 || caracteres > C.CHAT_MAX_CARACTERES) errores.push(MSG.CHAT_TEXTO_VACIO);
  if (texto.split('\n').length > C.CHAT_MAX_LINEAS) errores.push(MSG.CHAT_TEXTO_LINEAS);
  if (errores.length) throw new ErrorValidacion(errores);
  return texto;
}

function reservarEnvio(idUsuario) {
  const ahora = Date.now();
  if (ahora >= proximaLimpiezaRate) {
    for (const [id, envios] of enviosPorUsuario) {
      const vigentes = envios.filter((envio) => envio.fecha > ahora - C.CHAT_VENTANA_RATE_MS);
      if (vigentes.length) enviosPorUsuario.set(id, vigentes);
      else enviosPorUsuario.delete(id);
    }
    proximaLimpiezaRate = ahora + C.CHAT_VENTANA_RATE_MS;
  }

  const envios = (enviosPorUsuario.get(idUsuario) || [])
    .filter((envio) => envio.fecha > ahora - C.CHAT_VENTANA_RATE_MS);
  if (envios.length >= C.CHAT_MENSAJES_POR_MIN) {
    throw new ErrorHttp(429, MSG.CHAT_DEMASIADOS_MENSAJES);
  }

  const reserva = { fecha: ahora };
  envios.push(reserva);
  enviosPorUsuario.set(idUsuario, envios);
  return reserva;
}

function cancelarReserva(idUsuario, reserva) {
  const envios = enviosPorUsuario.get(idUsuario);
  if (!envios) return;
  const indice = envios.indexOf(reserva);
  if (indice !== -1) envios.splice(indice, 1);
  if (!envios.length) enviosPorUsuario.delete(idUsuario);
}

async function buscarConversacion(conn, idConversacion, actor) {
  const columnaParticipante = actor.tipo === C.TIPOS.CLIENTE ? 'id_cliente' : 'id_vendedor';
  const [[conversacion]] = await conn.query(
    `SELECT id_conversacion, id_cliente, id_vendedor
       FROM conversacion
      WHERE id_conversacion = ? AND ${columnaParticipante} = ?
      LIMIT 1`,
    [idConversacion, actor.id]
  );
  if (!conversacion) throw new ErrorHttp(404, MSG.CHAT_CONVERSACION_NO_ENCONTRADA);
  return conversacion;
}

async function iniciarConversacion(actor, valorIdVendedor) {
  if (actor?.tipo !== C.TIPOS.CLIENTE) {
    throw new ErrorHttp(403, MSG.CHAT_SOLO_CLIENTE_INICIA);
  }
  const idVendedor = entero(valorIdVendedor);
  if (idVendedor === null) throw new ErrorValidacion([MSG.CHAT_ID_VENDEDOR_INVALIDO]);

  return transaccion(async (conn) => {
    const [[cliente]] = await conn.query(
      'SELECT id_cliente FROM cliente WHERE id_cliente = ? FOR UPDATE',
      [actor.id]
    );
    if (!cliente) throw new ErrorHttp(403, MSG.CHAT_SOLO_CLIENTE_INICIA);

    const [[vendedor]] = await conn.query(
      `SELECT u.id_estado_cuenta
         FROM vendedor v
         JOIN usuario u ON u.id_usuario = v.id_vendedor
        WHERE v.id_vendedor = ?
        LIMIT 1`,
      [idVendedor]
    );
    if (!vendedor) throw new ErrorHttp(404, MSG.VENDEDOR_NO_ENCONTRADO);
    if (Number(vendedor.id_estado_cuenta) !== 1) {
      throw new ErrorHttp(403, MSG.CHAT_USUARIO_NO_DISPONIBLE);
    }

    const [[existente]] = await conn.query(
      'SELECT id_conversacion FROM conversacion WHERE id_cliente = ? AND id_vendedor = ? LIMIT 1',
      [actor.id, idVendedor]
    );
    if (existente) return { id_conversacion: Number(existente.id_conversacion), creada: false };

    const [insertado] = await conn.query(
      'INSERT INTO conversacion (id_cliente, id_vendedor) VALUES (?, ?)',
      [actor.id, idVendedor]
    );
    return { id_conversacion: Number(insertado.insertId), creada: true };
  });
}

async function listarConversaciones(actor, query = {}) {
  validarTipo(actor);
  const pagina = query.pagina === undefined ? 1 : entero(query.pagina);
  if (pagina === null) throw new ErrorValidacion([MSG.CHAT_PAGINA_INVALIDA]);
  const limite = query.limite === undefined ? C.CHAT_LIMITE_BANDEJA_DEFAULT : entero(query.limite);
  if (limite === null || limite > C.CHAT_LIMITE_BANDEJA_MAX) {
    throw new ErrorValidacion([MSG.CHAT_LIMITE_BANDEJA_INVALIDO]);
  }
  const offset = (pagina - 1) * limite;
  const esCliente = actor.tipo === C.TIPOS.CLIENTE;
  const columnaPropia = esCliente ? 'c.id_cliente' : 'c.id_vendedor';
  const columnaContraparte = esCliente ? 'c.id_vendedor' : 'c.id_cliente';
  const marcaLectura = esCliente ? 'c.leido_cliente_hasta' : 'c.leido_vendedor_hasta';
  const emisorContraparte = columnaContraparte;

  const [conversaciones] = await pool.query(
    `SELECT c.id_conversacion,
            u.id_usuario AS id_contraparte,
            u.nombre_completo,
            u.foto_perfil,
            CAST(ultimo.id_ultimo AS CHAR) AS id_ultimo,
            m.texto AS texto_ultimo,
            m.fecha AS fecha_ultimo,
            m.id_emisor AS emisor_ultimo,
            (SELECT COUNT(*)
               FROM mensaje no_leido
              WHERE no_leido.id_conversacion = c.id_conversacion
                AND no_leido.id_emisor = ${emisorContraparte}
                AND no_leido.id_mensaje > ${marcaLectura}) AS no_leidos
       FROM conversacion c
       JOIN vw_usuario u ON u.id_usuario = ${columnaContraparte}
       JOIN (
         SELECT id_conversacion, MAX(id_mensaje) AS id_ultimo
           FROM mensaje
          GROUP BY id_conversacion
       ) ultimo ON ultimo.id_conversacion = c.id_conversacion
       JOIN mensaje m ON m.id_mensaje = ultimo.id_ultimo
      WHERE ${columnaPropia} = ?
      ORDER BY ultimo.id_ultimo DESC
      LIMIT ? OFFSET ?`,
    [actor.id, limite, offset]
  );
  const [[conteo]] = await pool.query(
    `SELECT COUNT(*) AS total
       FROM conversacion c
      WHERE ${columnaPropia} = ?
        AND EXISTS (SELECT 1 FROM mensaje m WHERE m.id_conversacion = c.id_conversacion)`,
    [actor.id]
  );

  return {
    conversaciones: conversaciones.map((fila) => ({
      id_conversacion: Number(fila.id_conversacion),
      contraparte: {
        id_usuario: Number(fila.id_contraparte),
        nombre_completo: fila.nombre_completo,
        foto_perfil: fila.foto_perfil,
      },
      ultimo_mensaje: {
        id_mensaje: idParaRespuesta(fila.id_ultimo),
        texto: fila.texto_ultimo,
        fecha: fila.fecha_ultimo,
        es_mio: Number(fila.emisor_ultimo) === Number(actor.id),
      },
      no_leidos: Number(fila.no_leidos),
    })),
    total: Number(conteo.total),
    pagina,
    limite,
  };
}

async function listarMensajes(actor, valorIdConversacion, query = {}) {
  validarTipo(actor);
  const idConversacion = leerIdConversacion(valorIdConversacion);
  const tieneDespues = query.despues_de !== undefined;
  const tieneAntes = query.antes_de !== undefined;
  if (tieneDespues && tieneAntes) throw new ErrorValidacion([MSG.CHAT_CURSORS_INCOMPATIBLES]);
  const limite = query.limite === undefined ? C.CHAT_LIMITE_MENSAJES_DEFAULT : entero(query.limite);
  if (limite === null || limite > C.CHAT_LIMITE_MENSAJES_MAX) {
    throw new ErrorValidacion([MSG.CHAT_LIMITE_MENSAJES_INVALIDO]);
  }
  const cursor = tieneDespues ? leerCursor(query.despues_de, { permitirCero: true })
    : tieneAntes ? leerCursor(query.antes_de) : null;

  await buscarConversacion(pool, idConversacion, actor);

  let condicion = '';
  let orden = 'DESC';
  const parametros = [idConversacion];
  if (tieneDespues) {
    condicion = ' AND id_mensaje > ?';
    orden = 'ASC';
    parametros.push(cursor);
  } else if (tieneAntes) {
    condicion = ' AND id_mensaje < ?';
    parametros.push(cursor);
  }
  parametros.push(limite + 1);
  const [filas] = await pool.query(
    `SELECT CAST(id_mensaje AS CHAR) AS id_mensaje,
            id_emisor, texto, fecha
       FROM mensaje
      WHERE id_conversacion = ?${condicion}
      ORDER BY id_mensaje ${orden}
      LIMIT ?`,
    parametros
  );
  const hayMasFilas = filas.length > limite;
  const filasPagina = filas.slice(0, limite);
  if (orden === 'DESC') filasPagina.reverse();
  const mensajes = filasPagina.map((fila) => ({
    id_mensaje: idParaRespuesta(fila.id_mensaje),
    id_emisor: Number(fila.id_emisor),
    es_mio: Number(fila.id_emisor) === Number(actor.id),
    texto: fila.texto,
    fecha: fila.fecha,
  }));

  let hayMasAntiguos = hayMasFilas;
  if (tieneDespues && mensajes.length) {
    const [[anterior]] = await pool.query(
      'SELECT 1 AS existe FROM mensaje WHERE id_conversacion = ? AND id_mensaje < ? LIMIT 1',
      [idConversacion, String(mensajes[0].id_mensaje)]
    );
    hayMasAntiguos = Boolean(anterior);
  }

  if (!tieneAntes && mensajes.length) {
    const mayorId = filasPagina.reduce((maximo, fila) => {
      const id = BigInt(fila.id_mensaje);
      return id > maximo ? id : maximo;
    }, 0n);
    const marcaLectura = actor.tipo === C.TIPOS.CLIENTE ? 'leido_cliente_hasta' : 'leido_vendedor_hasta';
    await pool.query(
      `UPDATE conversacion
          SET ${marcaLectura} = GREATEST(${marcaLectura}, ?)
        WHERE id_conversacion = ?`,
      [mayorId.toString(), idConversacion]
    );
  }

  return { mensajes, hay_mas_antiguos: hayMasAntiguos };
}

async function verificarCuentaContraparte(idUsuario) {
  const [[usuario]] = await pool.query(
    'SELECT id_estado_cuenta FROM usuario WHERE id_usuario = ? LIMIT 1',
    [idUsuario]
  );
  if (!usuario || Number(usuario.id_estado_cuenta) !== 1) {
    throw new ErrorHttp(403, MSG.CHAT_USUARIO_NO_DISPONIBLE);
  }
}

async function enviarMensaje(actor, valorIdConversacion, cuerpo = {}) {
  validarTipo(actor);
  const idConversacion = leerIdConversacion(valorIdConversacion);
  const texto = normalizarTexto(cuerpo?.texto);
  const conversacion = await buscarConversacion(pool, idConversacion, actor);
  const idDestinatario = Number(actor.tipo === C.TIPOS.CLIENTE
    ? conversacion.id_vendedor
    : conversacion.id_cliente);
  await verificarCuentaContraparte(idDestinatario);
  const reserva = reservarEnvio(actor.id);

  try {
    const mensaje = await transaccion(async (conn) => {
      const [insertado] = await conn.query(
        'INSERT INTO mensaje (id_conversacion, id_emisor, texto) VALUES (?, ?, ?)',
        [idConversacion, actor.id, texto]
      );
      const [[fila]] = await conn.query(
        `SELECT CAST(id_mensaje AS CHAR) AS id_mensaje, id_emisor, texto, fecha
           FROM mensaje
          WHERE id_mensaje = ?
          LIMIT 1`,
        [insertado.insertId]
      );
      if (!fila) throw new Error('El mensaje insertado no pudo recuperarse');
      return {
        id_mensaje: idParaRespuesta(fila.id_mensaje),
        id_emisor: Number(fila.id_emisor),
        es_mio: true,
        texto: fila.texto,
        fecha: fila.fecha,
      };
    });

    try {
      hub.enviarAUsuario(idDestinatario, {
        type: 'chat_message',
        id_conversacion: idConversacion,
        id_mensaje: mensaje.id_mensaje,
      });
    } catch (err) {
      console.error('[chat] error enviando aviso WebSocket:', err.code || err.name || 'Error');
    }
    return mensaje;
  } catch (err) {
    cancelarReserva(actor.id, reserva);
    throw err;
  }
}

async function contarNoLeidos(actor) {
  validarTipo(actor);
  const esCliente = actor.tipo === C.TIPOS.CLIENTE;
  const campoPropio = esCliente ? 'c.id_cliente' : 'c.id_vendedor';
  const campoContraparte = esCliente ? 'c.id_vendedor' : 'c.id_cliente';
  const marcaLectura = esCliente ? 'c.leido_cliente_hasta' : 'c.leido_vendedor_hasta';
  const [[fila]] = await pool.query(
    `SELECT COUNT(*) AS total
       FROM conversacion c
       JOIN mensaje m ON m.id_conversacion = c.id_conversacion
      WHERE ${campoPropio} = ?
        AND m.id_emisor = ${campoContraparte}
        AND m.id_mensaje > ${marcaLectura}`,
    [actor.id]
  );
  return { total: Number(fila.total) };
}

module.exports = {
  iniciarConversacion,
  listarConversaciones,
  listarMensajes,
  enviarMensaje,
  contarNoLeidos,
  normalizarTexto,
};
