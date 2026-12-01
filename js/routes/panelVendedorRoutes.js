const router = require('express').Router();
const { verificarSesion, verificarTipo, verificarVendedorPremium } = require('../middlewares/autenticacion');
const { TIPOS } = require('../config/constantes');

router.get('/acceso', verificarSesion, verificarTipo(TIPOS.VENDEDOR), verificarVendedorPremium, (req, res) => {
  const { id_usuario, nombre, apellidos, id_tipo_vendedor, tipo_vendedor, icono_vendedor } = req.perfil;
  res.json({
    vendedor: {
      id_usuario,
      nombre_completo: `${nombre} ${apellidos}`.trim(),
      id_tipo_vendedor,
      tipo_vendedor,
      icono_vendedor,
    },
  });
});

module.exports = router;
