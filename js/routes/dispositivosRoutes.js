const router = require('express').Router();
const dispositivos = require('../Controladores/dispositivosController');
const { verificarSesion } = require('../middlewares/autenticacion');

router.use(verificarSesion);
router.post('/', dispositivos.registrarDispositivo);
router.delete('/', dispositivos.eliminarDispositivo);

module.exports = router;
