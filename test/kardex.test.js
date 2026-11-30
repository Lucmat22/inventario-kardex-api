'use strict';



const { test } = require('node:test');
const assert = require('node:assert/strict');
const { aplicarMovimiento, valorizacion, stockBajo, ErrorKardex } = require('../src/kardex');

function productoBase(extra = {}) {
  return {
    sku: 'TEC-TEST',
    nombre: 'Producto de prueba',
    costoPromedio: 100,
    precio: 150,
    stockMinimo: 5,
    stock: 10,
    ...extra,
  };
}

test('entrada recalcula el costo promedio ponderado', () => {
  const { producto, movimiento } = aplicarMovimiento(productoBase(), {
    tipo: 'entrada', cantidad: 10, costoUnitario: 200,
  });
  assert.equal(producto.stock, 20);
  assert.equal(producto.costoPromedio, 150);
  assert.equal(movimiento.saldoResultante, 20);
  assert.equal(movimiento.costoPromedioResultante, 150);
});

test('entrada sobre stock cero adopta el costo de la entrada', () => {
  const { producto } = aplicarMovimiento(productoBase({ stock: 0, costoPromedio: 0 }), {
    tipo: 'entrada', cantidad: 5, costoUnitario: 40,
  });
  assert.equal(producto.stock, 5);
  assert.equal(producto.costoPromedio, 40);
});

test('secuencia entrada y salida mantiene el promedio en la salida', () => {
  let r = aplicarMovimiento(productoBase({ stock: 5, costoPromedio: 10 }), {
    tipo: 'entrada', cantidad: 5, costoUnitario: 20,
  });
  assert.equal(r.producto.costoPromedio, 15);
  r = aplicarMovimiento(r.producto, { tipo: 'salida', cantidad: 3 });
  assert.equal(r.producto.stock, 7);
  assert.equal(r.producto.costoPromedio, 15);
  assert.equal(r.movimiento.saldoResultante, 7);
});

test('salida mayor que el stock se rechaza y no muta el producto', () => {
  const original = productoBase({ stock: 4 });
  assert.throws(
    () => aplicarMovimiento(original, { tipo: 'salida', cantidad: 5 }),
    (err) => err instanceof ErrorKardex && err.codigoHttp === 409 && err.codigo === 'STOCK_INSUFICIENTE'
  );
  assert.equal(original.stock, 4);
});

test('salida igual al stock deja el saldo en cero', () => {
  const { producto } = aplicarMovimiento(productoBase({ stock: 6 }), { tipo: 'salida', cantidad: 6 });
  assert.equal(producto.stock, 0);
});

test('ajuste positivo suma stock sin tocar el costo promedio', () => {
  const { producto } = aplicarMovimiento(productoBase({ stock: 10, costoPromedio: 50 }), {
    tipo: 'ajuste', cantidad: 3, motivo: 'Conteo fisico',
  });
  assert.equal(producto.stock, 13);
  assert.equal(producto.costoPromedio, 50);
});

test('ajuste negativo no puede dejar el stock bajo cero', () => {
  const base = productoBase({ stock: 10 });
  assert.throws(
    () => aplicarMovimiento(base, { tipo: 'ajuste', cantidad: -12 }),
    (err) => err.codigo === 'STOCK_INSUFICIENTE'
  );
  const { producto } = aplicarMovimiento(base, { tipo: 'ajuste', cantidad: -10 });
  assert.equal(producto.stock, 0);
});

test('cantidad cero, negativa en entrada y tipo desconocido se rechazan con 400', () => {
  const base = productoBase();
  for (const datos of [
    { tipo: 'entrada', cantidad: 0, costoUnitario: 10 },
    { tipo: 'entrada', cantidad: -2, costoUnitario: 10 },
    { tipo: 'salida', cantidad: 2.5 },
    { tipo: 'traspaso', cantidad: 1 },
  ]) {
    assert.throws(() => aplicarMovimiento(base, datos), (err) => err.codigoHttp === 400);
  }
});

test('valorizacion multiplica stock por costo promedio y suma el total', () => {
  const { detalle, total } = valorizacion([
    productoBase({ sku: 'A', stock: 7, costoPromedio: 15 }),
    productoBase({ sku: 'B', stock: 2, costoPromedio: 100 }),
  ]);
  assert.equal(detalle[0].valorTotal, 105);
  assert.equal(detalle[1].valorTotal, 200);
  assert.equal(total, 305);
});

test('reporte de stock bajo incluye productos en o bajo el minimo', () => {
  const bajos = stockBajo([
    productoBase({ sku: 'A', stock: 3, stockMinimo: 5 }),
    productoBase({ sku: 'B', stock: 5, stockMinimo: 5 }),
    productoBase({ sku: 'C', stock: 9, stockMinimo: 5 }),
  ]);
  assert.deepEqual(bajos.map((p) => p.sku), ['A', 'B']);
});

test('una cadena de movimientos conserva la secuencia de saldos', () => {
  let p = productoBase({ stock: 10, costoPromedio: 100 });
  const saldos = [];
  for (const datos of [
    { tipo: 'entrada', cantidad: 10, costoUnitario: 200 },
    { tipo: 'salida', cantidad: 6 },
    { tipo: 'ajuste', cantidad: 1 },
  ]) {
    const r = aplicarMovimiento(p, datos);
    saldos.push(r.movimiento.saldoResultante);
    p = r.producto;
  }
  assert.deepEqual(saldos, [20, 14, 15]);
  assert.equal(p.stock, 15);
});
