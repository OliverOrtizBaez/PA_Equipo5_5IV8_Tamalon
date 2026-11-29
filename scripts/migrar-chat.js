require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { pool } = require('../js/config/db');

const archivoMigracion = path.join(__dirname, '..', 'database', 'migracion_chat.sql');

async function migrarChat() {
  const contenido = fs.readFileSync(archivoMigracion, 'utf8');
  const sentencias = contenido.split(';').map((sentencia) => sentencia.trim()).filter(Boolean);
  if (sentencias.length === 0) throw new Error('La migración de chat no contiene sentencias.');

  try {
    for (let indice = 0; indice < sentencias.length; indice += 1) {
      const sentencia = sentencias[indice];
      await pool.query(sentencia);
      const coincidencia = sentencia.match(/CREATE TABLE IF NOT EXISTS `([^`]+)`/i);
      const nombre = coincidencia ? coincidencia[1] : `sentencia ${indice + 1}/${sentencias.length}`;
      console.log(`Tabla ${nombre}: creada o ya existente.`);
    }
    console.log('Migración de chat completada. Las tablas ya existían o fueron creadas.');
  } finally {
    await pool.end();
  }
}

migrarChat().catch((error) => {
  console.error(`Falló la migración de chat (${error.code || error.name || 'Error'}).`);
  process.exitCode = 1;
});
