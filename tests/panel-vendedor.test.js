const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const http = require('node:http');
const path = require('node:path');

let queryHandler;
const fakePool = { query: (...args) => queryHandler(...args) };
const dbPath = path.resolve(__dirname, '../js/config/db.js');
require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: { pool: fakePool, transaccion: (fn) => fn({ query: (...args) => queryHandler(...args) }) },
};

const { verificarVendedorPremium } = require('../js/middlewares/autenticacion');
const producto = require('../js/Controladores/productoController');

test('Express sirve el panel desde la ruta /html/panel-vendedor.html', async () => {
  const app = express();
  app.use('/html', express.static(path.resolve(__dirname, '../html')));
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/html/panel-vendedor.html`);
    const html = await response.text();
    assert.equal(response.status, 200);
    assert.ok(html.includes('../css/panel-vendedor.css'));
    assert.ok(html.includes('/html/panel-vendedor.js'));
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

async function llamar(handler, req) {
  const res = {
    statusCode: 200,
    body: undefined,
    status(codigo) { this.statusCode = codigo; return this; },
    json(body) { this.body = body; return this; },
  };
  let error;
  await handler(req, res, (err) => { error = err; });
  return { res, error };
}

test('el acceso al panel permite únicamente vendedores Premium', async () => {
  let continuo = false;
  verificarVendedorPremium({ usuario: { tipo: 'Vendedor', esPremium: true } }, {}, () => { continuo = true; });
  assert.equal(continuo, true);

  const { error } = await llamar(verificarVendedorPremium, {
    usuario: { tipo: 'Vendedor', esPremium: false },
  });
  assert.equal(error.status, 403);
  assert.equal(error.message, 'Premium requerido');
  assert.equal(error.extra.codigo, 'PREMIUM_REQUERIDO');

  const { error: errorTipo } = await llamar(verificarVendedorPremium, {
    usuario: { tipo: 'Cliente', esPremium: true },
  });
  assert.equal(errorTipo.status, 403);
});

test('el listado privado de productos incluye los ocultos y limita el catálogo al vendedor autenticado', async () => {
  const llamadas = [];
  queryHandler = async (sql, params = []) => {
    llamadas.push({ sql, params });
    if (sql.includes('FROM catalogo c')) return [[{ id_catalogo: 9 }]];
    if (sql.includes('FROM producto p')) {
      return [[{
        id_producto: 22, id_catalogo: 9, id_categoria: 3, categoria: 'Frutas',
        nombre: 'Manzana', descripcion: 'Roja', precio: '12.00', imagen: null, visible: 0,
      }]];
    }
    assert.fail(`Consulta inesperada: ${sql}`);
  };

  const { res, error } = await llamar(producto.obtenerMiosPorCatalogo, {
    params: { catalogoId: '9' },
    usuario: { id: 7, tipo: 'Vendedor' },
  });
  assert.equal(error, undefined);
  assert.equal(res.body.productos.length, 1);
  assert.equal(res.body.productos[0].visible, false);
  assert.deepEqual(llamadas[0].params, [9, 7]);
  assert.deepEqual(llamadas[1].params, [9]);
});

test('el listado privado devuelve 404 si el catálogo pertenece a otro vendedor', async () => {
  let consultasProductos = 0;
  queryHandler = async (sql) => {
    if (sql.includes('FROM catalogo c')) return [[]];
    if (sql.includes('FROM producto p')) consultasProductos += 1;
    return [[]];
  };
  const { error } = await llamar(producto.obtenerMiosPorCatalogo, {
    params: { catalogoId: '9' },
    usuario: { id: 7, tipo: 'Vendedor' },
  });
  assert.equal(error.status, 404);
  assert.equal(consultasProductos, 0);
});
