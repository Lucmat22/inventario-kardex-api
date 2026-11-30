'use strict';

/**
 * Datos semilla ficticios: productos de tecnologia genericos.
 * Cada producto nace con una entrada inicial, para que su kardex
 * tenga al menos un movimiento y el saldo cuadre desde el inicio.
 */

const PRODUCTOS_SEMILLA = [
  { sku: 'TEC-001', nombre: 'Mouse inalambrico ergonomico', costo: 8.5, precio: 15, stockMinimo: 10, stockInicial: 40 },
  { sku: 'TEC-002', nombre: 'Teclado mecanico retroiluminado', costo: 28, precio: 49, stockMinimo: 8, stockInicial: 25 },
  { sku: 'TEC-003', nombre: 'Monitor LED 24 pulgadas Full HD', costo: 95, precio: 149, stockMinimo: 5, stockInicial: 12 },
  { sku: 'TEC-004', nombre: 'Disco SSD NVMe 1 TB', costo: 62, precio: 95, stockMinimo: 10, stockInicial: 30 },
  { sku: 'TEC-005', nombre: 'Memoria RAM DDR5 16 GB 5600 MHz', costo: 78, precio: 120, stockMinimo: 6, stockInicial: 4 },
  { sku: 'TEC-006', nombre: 'Cable HDMI 2.1 de 1.5 m', costo: 4.25, precio: 9, stockMinimo: 20, stockInicial: 80 },
  { sku: 'TEC-007', nombre: 'Hub USB-C multipuerto 6 en 1', costo: 18, precio: 32, stockMinimo: 8, stockInicial: 7 },
  { sku: 'TEC-008', nombre: 'Audifonos con microfono para oficina', costo: 12, precio: 24, stockMinimo: 10, stockInicial: 22 },
  { sku: 'TEC-009', nombre: 'Camara web Full HD con tapa de privacidad', costo: 16.5, precio: 29, stockMinimo: 6, stockInicial: 0 },
];

function crearDatosSemilla() {
  const productos = [];
  const movimientos = [];
  let idMovimiento = 1;

  for (const s of PRODUCTOS_SEMILLA) {
    productos.push({
      sku: s.sku,
      nombre: s.nombre,
      costoPromedio: s.costo,
      precio: s.precio,
      stockMinimo: s.stockMinimo,
      stock: s.stockInicial,
    });
    if (s.stockInicial > 0) {
      movimientos.push({
        id: idMovimiento++,
        sku: s.sku,
        tipo: 'entrada',
        cantidad: s.stockInicial,
        costoUnitario: s.costo,
        stockAnterior: 0,
        saldoResultante: s.stockInicial,
        costoPromedioResultante: s.costo,
        motivo: 'Inventario inicial (datos de demostracion)',
        fecha: new Date().toISOString(),
      });
    }
  }

  return { siguienteIdMovimiento: idMovimiento, productos, movimientos };
}

module.exports = { crearDatosSemilla, PRODUCTOS_SEMILLA };
