const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

let queryHandler;
const fakePool = {
  query: (...args) => queryHandler(...args),
};
const dbPath = path.resolve(__dirname, '../js/config/db.js');
require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: { pool: fakePool },
};

const favorito = require('../js/Controladores/favoritoController');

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

function responderConteo(total, existe = true) {
  queryHandler = async (sql, params = []) => {
    assert.ok(sql.includes('?'), 'Las consultas deben estar parametrizadas');
    if (sql.includes('FROM vendedor v JOIN usuario u')) {
      assert.deepEqual(params, [12]);
      return [existe ? [{ 1: 1 }] : []];
    }
    if (sql.includes('SELECT COUNT(*) AS total FROM favorito')) {
      assert.deepEqual(params, [12]);
      return [[{ total }]];
    }
    assert.fail(`Consulta inesperada: ${sql}`);
  };
}

test('conteo de favoritos devuelve el total para un vendedor existente', async () => {
  responderConteo('3');
  const { res, error } = await llamar(favorito.contarFavoritosVendedor, {
    usuario: { id: 8, tipo: 'Cliente' },
    params: { vendedorId: '12' },
  });
  assert.equal(error, undefined);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, { id_vendedor: 12, total_favoritos: 3 });
});

test('conteo de favoritos devuelve cero cuando no hay favoritos', async () => {
  responderConteo(0);
  const { res, error } = await llamar(favorito.contarFavoritosVendedor, {
    usuario: { id: 8, tipo: 'Cliente' },
    params: { vendedorId: '12' },
  });
  assert.equal(error, undefined);
  assert.deepEqual(res.body, { id_vendedor: 12, total_favoritos: 0 });
});

test('conteo de favoritos responde 404 si el vendedor no existe o está inactivo', async (t) => {
  for (const caso of ['inexistente', 'inactivo']) {
    await t.test(caso, async () => {
      responderConteo(0, false);
      const { error } = await llamar(favorito.contarFavoritosVendedor, {
        usuario: { id: 8, tipo: 'Cliente' },
        params: { vendedorId: '12' },
      });
      assert.equal(error.status, 404);
      assert.equal(error.message, 'No se encontró una cuenta de vendedor con ese identificador');
    });
  }
});

test('conteo de favoritos responde 400 si el ID no es numérico', async () => {
  let consultas = 0;
  queryHandler = async () => { consultas += 1; return [[]]; };
  const { error } = await llamar(favorito.contarFavoritosVendedor, {
    usuario: { id: 8, tipo: 'Cliente' },
    params: { vendedorId: 'abc' },
  });
  assert.equal(error.status, 400);
  assert.equal(consultas, 0);
});

test('conteo de favoritos responde 403 si la cuenta no es de cliente', async () => {
  let consultas = 0;
  queryHandler = async () => { consultas += 1; return [[]]; };
  const { error } = await llamar(favorito.contarFavoritosVendedor, {
    usuario: { id: 12, tipo: 'Vendedor' },
    params: { vendedorId: '12' },
  });
  assert.equal(error.status, 403);
  assert.equal(consultas, 0);
});
