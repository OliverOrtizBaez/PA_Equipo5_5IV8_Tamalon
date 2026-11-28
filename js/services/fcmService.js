const crypto = require('crypto');

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
let tokenCache = null;

function cargarCuentaServicio() {
  const json = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!json) return null;
  let cuenta;
  try {
    cuenta = JSON.parse(json);
  } catch {
    throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON no contiene JSON válido');
  }
  if (!cuenta.project_id || !cuenta.client_email || !cuenta.private_key) {
    throw new Error('La cuenta de servicio de Firebase no contiene project_id, client_email y private_key');
  }
  return cuenta;
}

function codificarBase64Url(valor) {
  return Buffer.from(valor).toString('base64url');
}

async function obtenerToken(cuenta) {
  if (tokenCache && tokenCache.expira > Date.now() + 60000) return tokenCache.valor;
  const ahora = Math.floor(Date.now() / 1000);
  const encabezado = codificarBase64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const reclamos = codificarBase64Url(JSON.stringify({
    iss: cuenta.client_email,
    scope: SCOPE,
    aud: TOKEN_URL,
    iat: ahora,
    exp: ahora + 3600,
  }));
  const contenido = `${encabezado}.${reclamos}`;
  const firma = crypto.sign('RSA-SHA256', Buffer.from(contenido), cuenta.private_key);
  const assertion = `${contenido}.${codificarBase64Url(firma)}`;
  const respuesta = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });
  if (!respuesta.ok) throw new Error(`Google OAuth respondió HTTP ${respuesta.status}`);
  const datos = await respuesta.json();
  if (!datos.access_token || !Number.isFinite(datos.expires_in)) {
    throw new Error('Google OAuth devolvió una respuesta incompleta');
  }
  tokenCache = { valor: datos.access_token, expira: Date.now() + datos.expires_in * 1000 };
  return tokenCache.valor;
}

async function enviarNotificacion(tokenPush, titulo, cuerpo) {
  const cuenta = cargarCuentaServicio();
  if (!cuenta) return { configurado: false };
  const accessToken = await obtenerToken(cuenta);
  const respuesta = await fetch(
    `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(cuenta.project_id)}/messages:send`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message: { token: tokenPush, notification: { title: titulo, body: cuerpo } },
      }),
    }
  );
  if (respuesta.status === 404) return { configurado: true, tokenInvalido: true };
  if (!respuesta.ok) throw new Error(`Firebase Cloud Messaging respondió HTTP ${respuesta.status}`);
  return { configurado: true, enviada: true };
}

module.exports = { enviarNotificacion };
