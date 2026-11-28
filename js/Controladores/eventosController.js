const { pool } = require('../config/db');
const { ErrorHttp, ErrorValidacion, asyncHandler } = require('../utils/errores');
const { entero } = require('../utils/validaciones');

const TIPOS_EVENTO = {
  perfil: 1,
  vista_perfil: 1,
  catalogo: 2,
  vista_catalogo: 2,
  producto: 3,
  vista_producto: 3,
};

const registrarEvento = asyncHandler(async (req, res) => {
  const { id_vendedor: rawVendedor, id_producto: rawProducto, id_referencia: rawReferencia, tipo } = req.body || {};
  const idTipoEvento = TIPOS_EVENTO[tipo];
  const referencia = rawReferencia ?? (idTipoEvento === 3 ? rawProducto : rawVendedor);
  const idReferencia = entero(referencia);
  if (!idTipoEvento || idReferencia === null) {
    throw new ErrorValidacion(['Datos de evento no válidos']);
  }
  if (req.usuario && req.usuario.tipo !== 'Cliente') {
    throw new ErrorHttp(403, 'Solo clientes o usuarios anónimos pueden registrar vistas');
  }

  let idVendedor = idReferencia;
  let idProducto = null;
  if (idTipoEvento === TIPOS_EVENTO.producto) {
    idProducto = idReferencia;
    const [[producto]] = await pool.query(
      `SELECT p.id_producto, c.id_vendedor FROM producto p
         JOIN catalogo c ON c.id_catalogo = p.id_catalogo
         JOIN usuario u ON u.id_usuario = c.id_vendedor
        WHERE p.id_producto = ? AND p.visible = 1 AND c.visible = 1 AND u.id_estado_cuenta = 1`,
      [idProducto]
    );
    if (!producto) throw new ErrorHttp(404, 'Producto no encontrado');
    idVendedor = producto.id_vendedor;
  } else if (tipo === 'catalogo') {
    const [[catalogo]] = await pool.query(
      `SELECT c.id_vendedor FROM catalogo c
         JOIN usuario u ON u.id_usuario = c.id_vendedor
        WHERE c.id_catalogo = ? AND c.visible = 1 AND u.id_estado_cuenta = 1`,
      [idReferencia]
    );
    if (!catalogo) throw new ErrorHttp(404, 'Catálogo no encontrado');
    idVendedor = catalogo.id_vendedor;
  } else {
    const [[vendedor]] = await pool.query(
      `SELECT v.id_vendedor FROM vendedor v JOIN usuario u ON u.id_usuario = v.id_vendedor
        WHERE v.id_vendedor = ? AND u.id_estado_cuenta = 1`,
      [idVendedor]
    );
    if (!vendedor) throw new ErrorHttp(404, 'Vendedor no encontrado');
  }

  if (req.usuario) {
    const [[reciente]] = await pool.query(
      `SELECT id_evento FROM evento_vendedor
        WHERE id_vendedor = ? AND id_tipo_evento = ? AND id_cliente = ?
          AND (id_producto <=> ?) AND fecha >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 10 MINUTE)
        LIMIT 1`,
      [idVendedor, idTipoEvento, req.usuario.id, idProducto]
    );
    if (reciente) return res.status(200).json({ registrado: false, duplicado: true });
  }

  await pool.query(
    'INSERT INTO evento_vendedor (id_vendedor, id_tipo_evento, id_cliente, id_producto) VALUES (?, ?, ?, ?)',
    [idVendedor, idTipoEvento, req.usuario?.id ?? null, idProducto]
  );
  res.status(201).json({ registrado: true });
});

module.exports = { registrarEvento };
