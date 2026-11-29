const { asyncHandler } = require('../utils/errores');
const chat = require('../services/chatService');

const iniciarConversacion = asyncHandler(async (req, res) => {
  const resultado = await chat.iniciarConversacion(req.usuario, req.body?.id_vendedor);
  res.status(resultado.creada ? 201 : 200).json(resultado);
});

const listarConversaciones = asyncHandler(async (req, res) => {
  res.json(await chat.listarConversaciones(req.usuario, req.query));
});

const listarMensajes = asyncHandler(async (req, res) => {
  res.json(await chat.listarMensajes(req.usuario, req.params.id, req.query));
});

const enviarMensaje = asyncHandler(async (req, res) => {
  const mensaje = await chat.enviarMensaje(req.usuario, req.params.id, req.body);
  res.status(201).json({ mensaje });
});

const contarNoLeidos = asyncHandler(async (req, res) => {
  res.json(await chat.contarNoLeidos(req.usuario));
});

module.exports = {
  iniciarConversacion,
  listarConversaciones,
  listarMensajes,
  enviarMensaje,
  contarNoLeidos,
};
