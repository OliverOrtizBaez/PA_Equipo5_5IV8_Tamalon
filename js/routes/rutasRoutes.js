const router = require('express').Router();
const rutas = require('../Controladores/rutasController');
const { verificarSesion } = require('../middlewares/autenticacion');

router.get('/vendedor/:id', rutas.obtenerRutasVendedor);
router.get('/', verificarSesion, rutas.obtenerMisRutas);
router.post('/', verificarSesion, rutas.crearRuta);
router.put('/:id', verificarSesion, rutas.actualizarRuta);
router.delete('/:id', verificarSesion, rutas.eliminarRuta);

module.exports = router;
