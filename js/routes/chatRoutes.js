const express = require('express');
const chat = require('../Controladores/chatController');
const { verificarSesion, verificarTipo } = require('../middlewares/autenticacion');
const { TIPOS } = require('../config/constantes');

function crearRouter({ autenticar = verificarSesion } = {}) {
  const router = express.Router();
  router.use(autenticar, verificarTipo(TIPOS.CLIENTE, TIPOS.VENDEDOR));

  router.get('/no-leidos', chat.contarNoLeidos);
  router.get('/conversaciones', chat.listarConversaciones);
  router.post('/conversaciones', chat.iniciarConversacion);
  router.get('/conversaciones/:id/mensajes', chat.listarMensajes);
  router.post('/conversaciones/:id/mensajes', chat.enviarMensaje);

  return router;
}

const router = crearRouter();
router.crearRouter = crearRouter;
module.exports = router;
