const router = require('express').Router();
const producto = require('../Controladores/productoController');

router.get('/vendedor/:id', producto.obtenerPorVendedor);

module.exports = router;
