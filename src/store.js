'use strict';

/**
 * Capa de datos separada del resto de la API.
 *
 * Hoy persiste en un archivo JSON con escritura segura:
 * escribe primero en un archivo temporal y luego lo renombra
 * (rename es atomico en el mismo volumen), asi un corte de luz
 * a mitad de escritura nunca deja el archivo principal corrupto.
 *
 * Para pasar a SQLite/Postgres basta reimplementar esta misma
 * interfaz (cargar / guardar) sin tocar kardex.js ni app.js.
 */

const fs = require('node:fs');
const path = require('node:path');
const { crearDatosSemilla } = require('./seed');

class AlmacenJson {
  constructor(rutaArchivo) {
    this.ruta = rutaArchivo || path.join(__dirname, '..', 'data', 'inventario.json');
    this.datos = null;
  }

  cargar() {
    if (this.datos) return this.datos;
    if (fs.existsSync(this.ruta)) {
      const crudo = fs.readFileSync(this.ruta, 'utf8');
      this.datos = JSON.parse(crudo);
    } else {
      this.datos = crearDatosSemilla();
      this.guardar();
    }
    return this.datos;
  }

  guardar() {
    fs.mkdirSync(path.dirname(this.ruta), { recursive: true });
    const temporal = `${this.ruta}.tmp`;
    fs.writeFileSync(temporal, JSON.stringify(this.datos, null, 2), 'utf8');
    fs.renameSync(temporal, this.ruta);
  }

  // --- Productos ---
  listarProductos() {
    return this.cargar().productos;
  }

  buscarProducto(sku) {
    return this.cargar().productos.find((p) => p.sku === sku) || null;
  }

  agregarProducto(producto) {
    const datos = this.cargar();
    datos.productos.push(producto);
    this.guardar();
    return producto;
  }

  reemplazarProducto(sku, productoActualizado) {
    const datos = this.cargar();
    const i = datos.productos.findIndex((p) => p.sku === sku);
    if (i === -1) return null;
    datos.productos[i] = productoActualizado;
    this.guardar();
    return productoActualizado;
  }

  eliminarProducto(sku) {
    const datos = this.cargar();
    const i = datos.productos.findIndex((p) => p.sku === sku);
    if (i === -1) return false;
    datos.productos.splice(i, 1);
    this.guardar();
    return true;
  }

  // --- Movimientos ---
  agregarMovimiento(sku, movimientoSinId) {
    const datos = this.cargar();
    const movimiento = {
      id: datos.siguienteIdMovimiento++,
      sku,
      ...movimientoSinId,
      fecha: new Date().toISOString(),
    };
    datos.movimientos.push(movimiento);
    this.guardar();
    return movimiento;
  }

  kardexDe(sku) {
    return this.cargar().movimientos.filter((m) => m.sku === sku);
  }

  /** Actualiza el producto y registra su movimiento con una sola escritura. */
  registrarMovimiento(productoActualizado, movimientoSinId) {
    const datos = this.cargar();
    const i = datos.productos.findIndex((p) => p.sku === productoActualizado.sku);
    if (i === -1) return null;
    datos.productos[i] = productoActualizado;
    const movimiento = {
      id: datos.siguienteIdMovimiento++,
      sku: productoActualizado.sku,
      ...movimientoSinId,
      fecha: new Date().toISOString(),
    };
    datos.movimientos.push(movimiento);
    this.guardar();
    return movimiento;
  }
}

module.exports = { AlmacenJson };
