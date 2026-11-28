const router = require('express').Router();
const usuario = require('../Controladores/usuarioController');
const ubicacion = require('../Controladores/ubicacionController');
const { verificarSesion } = require('../middlewares/autenticacion');

// Todas estas rutas requieren sesión activa
router.use(verificarSesion);

router.get('/perfil', usuario.obtenerPerfil);            // Datos del usuario logueado
router.get('/me', usuario.obtenerMe);
router.put('/perfil', usuario.actualizarPerfil);         // Nombre, teléfono
router.put('/preferencias', usuario.actualizarPreferencias);
router.put('/foto', usuario.actualizarFotoPerfil);       // Subir o cambiar foto de perfil
router.get('/vendedores', ubicacion.listarVendedores);

module.exports = router;