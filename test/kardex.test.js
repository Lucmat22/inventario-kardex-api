'use strict';

/**
 * Pruebas de la logica de kardex con vectores numericos documentados.
 * Correr con: npm test   (usa node:test, sin dependencias)
 */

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

// Vector 1: stock 10 @ promedio 100 + entrada 10 @ 200
// -> promedio = (10*100 + 10*200) / 20 = 3000 / 20 = 150 ; stock 20
test('entrada recalcula el costo promedio ponderado', () => {
  const { producto, movimiento } = aplicarMovimiento(productoBase(), {
    tipo: 'entrada', cantidad: 10, costoUnitario: 200,
  });
  assert.equal(producto.stock, 20);
  assert.equal(producto.costoPromedio, 150);
  assert.equal(movimiento.saldoResultante, 20);
  assert.equal(movimiento.costoPromedioResultante, 150);
});

// Vector 2: stock 0 @ promedio 0 + entrada 5 @ 40 -> promedio 40 ; stock 5
test('entrada sobre stock cero adopta el costo de la entrada', () => {
  const { producto } = aplicarMovimiento(productoBase({ stock: 0, costoPromedio: 0 }), {
    tipo: 'entrada', cantidad: 5, costoUnitario: 40,
  });
  assert.equal(producto.stock, 5);
  assert.equal(producto.costoPromedio, 40);
});

// Vector 3: stock 5 @ 10 (=50) + entrada 5 @ 20 (=100)
// -> promedio = 150 / 10 = 15 ; luego salida 3 -> stock 7, promedio sigue 15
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

// Vector 4: stock 4, salida 5 -> error 409 STOCK_INSUFICIENTE, producto intacto
test('salida mayor que el stock se rechaza y no muta el producto', () => {
  const original = productoBase({ stock: 4 });
  assert.throws(
    () => aplicarMovimiento(original, { tipo: 'salida', cantidad: 5 }),
    (err) => err instanceof ErrorKardex && err.codigoHttp === 409 && err.codigo === 'STOCK_INSUFICIENTE'
  );
  assert.equal(original.stock, 4);
});

// Vector 5: stock 6, salida 6 -> stock 0 exacto, permitido
test('salida igual al stock deja el saldo en cero', () => {
  const { producto } = aplicarMovimiento(productoBase({ stock: 6 }), { tipo: 'salida', cantidad: 6 });
  assert.equal(producto.stock, 0);
});

// Vector 6: stock 10 @ 50, ajuste +3 (sobrante de conteo) -> stock 13, promedio 50
test('ajuste positivo suma stock sin tocar el costo promedio', () => {
  const { producto } = aplicarMovimiento(productoBase({ stock: 10, costoPromedio: 50 }), {
    tipo: 'ajuste', cantidad: 3, motivo: 'Conteo fisico',
  });
  assert.equal(producto.stock, 13);
  assert.equal(producto.costoPromedio, 50);
});

// Vector 7: stock 10, ajuste -12 -> error 409; ajuste -10 -> stock 0
test('ajuste negativo no puede dejar el stock bajo cero', () => {
  const base = productoBase({ stock: 10 });
  assert.throws(
    () => aplicarMovimiento(base, { tipo: 'ajuste', cantidad: -12 }),
    (err) => err.codigo === 'STOCK_INSUFICIENTE'
  );
  const { producto } = aplicarMovimiento(base, { tipo: 'ajuste', cantidad: -10 });
  assert.equal(producto.stock, 0);
});

// Vector 8: cantidades invalidas -> error 400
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

// Vector 9: valorizacion = suma(stock * costoPromedio)
// 7 @ 15 = 105 ; 2 @ 100 = 200 ; total = 305
test('valorizacion multiplica stock por costo promedio y suma el total', () => {
  const { detalle, total } = valorizacion([
    productoBase({ sku: 'A', stock: 7, costoPromedio: 15 }),
    productoBase({ sku: 'B', stock: 2, costoPromedio: 100 }),
  ]);
  assert.equal(detalle[0].valorTotal, 105);
  assert.equal(detalle[1].valorTotal, 200);
  assert.equal(total, 305);
});

// Vector 10: stock bajo = stock <= stockMinimo (el limite tambien cuenta)
test('reporte de stock bajo incluye productos en o bajo el minimo', () => {
  const bajos = stockBajo([
    productoBase({ sku: 'A', stock: 3, stockMinimo: 5 }),
    productoBase({ sku: 'B', stock: 5, stockMinimo: 5 }),
    productoBase({ sku: 'C', stock: 9, stockMinimo: 5 }),
  ]);
  assert.deepEqual(bajos.map((p) => p.sku), ['A', 'B']);
});

// Vector 11: kardex encadenado conserva los saldos resultantes 10 -> 20 -> 14 -> 15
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
