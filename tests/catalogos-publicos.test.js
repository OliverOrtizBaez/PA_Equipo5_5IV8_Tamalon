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
  exports: { pool: fakePool },
};

const catalogo = require('../js/Controladores/catalogoController');
const producto = require('../js/Controladores/productoController');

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

test('el listado público devuelve solo los catálogos visibles de la cuenta activa', async () => {
  let consulta;
  queryHandler = async (sql, params = []) => {
    consulta = { sql, params };
    return [[{
      id_catalogo: 8,
      id_vendedor: 42,
      nombre: 'Frutas',
      visible: 1,
      fecha_creacion: new Date('2026-01-01T00:00:00Z'),
      total_productos: 2,
    }]];
  };

  const { res, error } = await llamar(catalogo.obtenerPorVendedor, {
    params: { vendedorId: '42' },
  });
  assert.equal(error, undefined);
  assert.deepEqual(consulta.params, [42]);
  assert.match(consulta.sql, /c\.visible = 1 AND u\.id_estado_cuenta = 1/);
  assert.deepEqual(res.body.catalogos.map(({ id_catalogo, visible }) => ({ id_catalogo, visible })), [
    { id_catalogo: 8, visible: true },
  ]);
});

test('el listado público de catálogos devuelve una lista vacía si no hay catálogos visibles', async () => {
  queryHandler = async () => [[]];
  const { res, error } = await llamar(catalogo.obtenerPorVendedor, {
    params: { vendedorId: '42' },
  });
  assert.equal(error, undefined);
  assert.deepEqual(res.body, { catalogos: [] });
});

test('la ruta que consume Android lista productos visibles por vendedor y catálogo', async () => {
  const consultas = [];
  queryHandler = async (sql, params = []) => {
    consultas.push({ sql, params });
    if (sql.includes('FROM vendedor v')) return [[{ 1: 1 }]];
    if (sql.includes('FROM producto p')) {
      return [[{
        id_producto: 9,
        id_catalogo: 8,
        id_categoria: 3,
        categoria: 'Fruta',
        nombre: 'Manzana',
        descripcion: 'Roja',
        precio: '12.50',
        imagen: null,
        visible: 1,
      }]];
    }
    assert.fail(`Consulta inesperada: ${sql}`);
  };

  const app = express();
  app.use('/api/productos', require('../js/routes/productosRoutes'));
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/productos/vendedor/42`);
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.deepEqual(body.productos.map(({ id_producto, id_catalogo, visible }) => ({
      id_producto, id_catalogo, visible,
    })), [{ id_producto: 9, id_catalogo: 8, visible: true }]);
    assert.deepEqual(consultas.map(({ params }) => params), [[42], [42]]);
    assert.match(consultas[1].sql, /c\.visible = 1 AND p\.visible = 1/);
    assert.match(consultas[1].sql, /u\.id_estado_cuenta = 1/);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('la ruta de productos devuelve 404 para vendedores inexistentes o inactivos', async (t) => {
  await t.test('sin vendedor activo', async () => {
    let consultasProductos = 0;
    queryHandler = async (sql) => {
      if (sql.includes('FROM vendedor v')) return [[]];
      if (sql.includes('FROM producto p')) consultasProductos += 1;
      return [[]];
    };
    const { error } = await llamar(producto.obtenerPorVendedor, { params: { id: '42' } });
    assert.equal(error.status, 404);
    assert.equal(consultasProductos, 0);
  });

  await t.test('identificador no válido', async () => {
    let consultas = 0;
    queryHandler = async () => { consultas += 1; return [[]]; };
    const { error } = await llamar(producto.obtenerPorVendedor, { params: { id: 'abc' } });
    assert.equal(error.status, 400);
    assert.equal(consultas, 0);
  });
});
