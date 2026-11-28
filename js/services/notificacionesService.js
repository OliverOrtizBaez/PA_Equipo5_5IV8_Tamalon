const { pool } = require('../config/db');
const fcm = require('./fcmService');

async function notificarInicioJornada(idVendedor) {
  if (!process.env.FIREBASE_SERVICE_ACCOUNT_JSON) return;
  const [filas] = await pool.query(
    `SELECT f.id_cliente, d.id_dispositivo, d.token_push
       FROM favorito f
       JOIN cliente c ON c.id_cliente = f.id_cliente AND c.notif_favoritos = 1
       JOIN dispositivo d ON d.id_usuario = f.id_cliente
      WHERE f.id_vendedor = ?
        AND NOT EXISTS (
          SELECT 1 FROM notificacion_enviada n
           WHERE n.id_cliente = f.id_cliente AND n.id_vendedor = f.id_vendedor
             AND n.tipo = 'inicio_jornada'
             AND n.fecha >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 30 MINUTE)
        )
      ORDER BY f.id_cliente, d.id_dispositivo`,
    [idVendedor]
  );
  const dispositivosPorCliente = new Map();
  for (const fila of filas) {
    if (!dispositivosPorCliente.has(fila.id_cliente)) dispositivosPorCliente.set(fila.id_cliente, []);
    dispositivosPorCliente.get(fila.id_cliente).push(fila);
  }
  for (const [idCliente, dispositivos] of dispositivosPorCliente) {
    let enviada = false;
    for (const dispositivo of dispositivos) {
      try {
        const resultado = await fcm.enviarNotificacion(
          dispositivo.token_push,
          'Vendedor en ruta',
          'Un vendedor de tus favoritos inició su jornada.'
        );
        if (resultado.tokenInvalido) {
          await pool.query('DELETE FROM dispositivo WHERE id_dispositivo = ?', [dispositivo.id_dispositivo]);
        } else if (resultado.enviada) {
          enviada = true;
        }
      } catch (error) {
        console.error('[notificaciones] No se pudo enviar aviso de inicio de jornada:', error.message);
      }
    }
    if (enviada) {
      await pool.query(
        'INSERT INTO notificacion_enviada (id_cliente, id_vendedor, tipo) VALUES (?, ?, ?)',
        [idCliente, idVendedor, 'inicio_jornada']
      );
    }
  }
}

module.exports = { notificarInicioJornada };
