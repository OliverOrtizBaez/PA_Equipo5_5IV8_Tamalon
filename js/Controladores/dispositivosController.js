const { pool } = require('../config/db');
const { ErrorValidacion, asyncHandler } = require('../utils/errores');

const registrarDispositivo = asyncHandler(async (req, res) => {
  const { token_push: token, plataforma } = req.body || {};
  if (typeof token !== 'string' || token.trim().length < 20 || token.trim().length > 255) {
    throw new ErrorValidacion(['Dato inválido en token_push: debe contener de 20 a 255 caracteres']);
  }
  if (plataforma !== undefined && plataforma !== null &&
      !['android', 'ios', 'web'].includes(plataforma)) {
    throw new ErrorValidacion(['Dato inválido en plataforma: debe ser android, ios o web']);
  }
  await pool.query(
    `INSERT INTO dispositivo (id_usuario, token_push, plataforma) VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE id_usuario = VALUES(id_usuario),
                             plataforma = VALUES(plataforma),
                             fecha_registro = CURRENT_TIMESTAMP`,
    [req.usuario.id, token.trim(), plataforma || null]
  );
  res.status(201).json({ registrado: true });
});

const eliminarDispositivo = asyncHandler(async (req, res) => {
  const token = req.body?.token_push;
  if (typeof token !== 'string' || token.trim().length < 20 || token.trim().length > 255) {
    throw new ErrorValidacion(['Dato inválido en token_push: debe contener de 20 a 255 caracteres']);
  }
  const [resultado] = await pool.query(
    'DELETE FROM dispositivo WHERE id_usuario = ? AND token_push = ?',
    [req.usuario.id, token.trim()]
  );
  res.json({ eliminado: resultado.affectedRows > 0 });
});

module.exports = { registrarDispositivo, eliminarDispositivo };
