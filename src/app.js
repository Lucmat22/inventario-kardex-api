'use strict';

/**
 * Servidor HTTP con node:http puro: cero dependencias.
 * Enrutamiento manual por metodo + patron de URL, cuerpo JSON
 * parseado con limite de tamano y errores siempre en JSON.
 */

const http = require('node:http');
const { AlmacenJson } = require('./store');
const { aplicarMovimiento, valorizacion, stockBajo, ErrorKardex } = require('./kardex');

function enviarJson(res, estado, cuerpo) {
  const texto = JSON.stringify(cuerpo, null, 2);
  res.writeHead(estado, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(texto);
}

function enviarError(res, estado, codigo, mensaje) {
  enviarJson(res, estado, { error: { codigo, mensaje } });
}

function leerCuerpoJson(req) {
  return new Promise((resolve, reject) => {
    const partes = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > 1_000_000) {
        reject(new ErrorKardex(413, 'CUERPO_MUY_GRANDE', 'El cuerpo supera 1 MB.'));
        req.destroy();
        return;
      }
      partes.push(chunk);
    });
    req.on('end', () => {
      const texto = Buffer.concat(partes).toString('utf8').trim();
      if (!texto) return resolve({});
      try {
        resolve(JSON.parse(texto));
      } catch {
        reject(new ErrorKardex(400, 'JSON_INVALIDO', 'El cuerpo no es JSON valido.'));
      }
    });
    req.on('error', reject);
  });
}

function validarProducto(datos, { parcial = false } = {}) {
  const errores = [];
  const limpio = {};

  if (!parcial || datos.nombre !== undefined) {
    if (typeof datos.nombre !== 'string' || !datos.nombre.trim()) errores.push('nombre es obligatorio y debe ser texto.');
    else limpio.nombre = datos.nombre.trim();
  }
  for (const campo of ['costo', 'precio']) {
    if (!parcial || datos[campo] !== undefined) {
      if (typeof datos[campo] !== 'number' || !Number.isFinite(datos[campo]) || datos[campo] < 0) {
        errores.push(`${campo} debe ser un numero mayor o igual a cero.`);
      } else limpio[campo] = datos[campo];
    }
  }
  if (!parcial || datos.stockMinimo !== undefined) {
    if (!Number.isInteger(datos.stockMinimo) || datos.stockMinimo < 0) {
      errores.push('stockMinimo debe ser un entero mayor o igual a cero.');
    } else limpio.stockMinimo = datos.stockMinimo;
  }
  return { errores, limpio };
}

function crearServidor(almacen) {
  const store = almacen || new AlmacenJson();
  store.cargar();

  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      const partes = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
      const metodo = req.method;

      // GET /  y  GET /salud
      if (partes.length === 0 || (partes.length === 1 && partes[0] === 'salud')) {
        if (metodo !== 'GET') return enviarError(res, 405, 'METODO_NO_PERMITIDO', 'Usa GET en esta ruta.');
        return enviarJson(res, 200, {
          servicio: 'inventario-kardex-api',
          estado: 'ok',
          autor: 'Lucas Matias Guanin Chusin / Lucmatek',
        });
      }

      // /reportes/...
      if (partes[0] === 'reportes' && partes.length === 2 && metodo === 'GET') {
        if (partes[1] === 'stock-bajo') {
          const bajos = stockBajo(store.listarProductos());
          return enviarJson(res, 200, { total: bajos.length, productos: bajos });
        }
        if (partes[1] === 'valorizacion') {
          const { detalle, total } = valorizacion(store.listarProductos());
          return enviarJson(res, 200, { moneda: 'USD', totalInventario: total, detalle });
        }
        return enviarError(res, 404, 'NO_ENCONTRADO', 'Reporte no existe.');
      }

      // /productos...
      if (partes[0] !== 'productos') {
        return enviarError(res, 404, 'NO_ENCONTRADO', 'Ruta no existe.');
      }

      // GET /productos  |  POST /productos
      if (partes.length === 1) {
        if (metodo === 'GET') {
          return enviarJson(res, 200, { total: store.listarProductos().length, productos: store.listarProductos() });
        }
        if (metodo === 'POST') {
          const datos = await leerCuerpoJson(req);
          if (typeof datos.sku !== 'string' || !datos.sku.trim()) {
            return enviarError(res, 400, 'VALIDACION', 'sku es obligatorio y debe ser texto.');
          }
          const sku = datos.sku.trim().toUpperCase();
          const { errores, limpio } = validarProducto(datos);
          if (errores.length) return enviarError(res, 400, 'VALIDACION', errores.join(' '));
          if (store.buscarProducto(sku)) {
            return enviarError(res, 409, 'SKU_DUPLICADO', `Ya existe un producto con SKU ${sku}.`);
          }
          const producto = {
            sku,
            nombre: limpio.nombre,
            costoPromedio: limpio.costo,
            precio: limpio.precio,
            stockMinimo: limpio.stockMinimo,
            stock: 0,
          };
          store.agregarProducto(producto);
          return enviarJson(res, 201, producto);
        }
        return enviarError(res, 405, 'METODO_NO_PERMITIDO', `Metodo ${metodo} no permitido aqui.`);
      }

      const sku = partes[1].toUpperCase();
      const producto = store.buscarProducto(sku);

      // /productos/:sku
      if (partes.length === 2) {
        if (!producto) return enviarError(res, 404, 'NO_ENCONTRADO', `No existe el producto ${sku}.`);
        if (metodo === 'GET') return enviarJson(res, 200, producto);
        if (metodo === 'PUT' || metodo === 'PATCH') {
          const datos = await leerCuerpoJson(req);
          const { errores, limpio } = validarProducto(datos, { parcial: metodo === 'PATCH' });
          if (errores.length) return enviarError(res, 400, 'VALIDACION', errores.join(' '));
          const actualizado = { ...producto };
          if (limpio.nombre !== undefined) actualizado.nombre = limpio.nombre;
          if (limpio.costo !== undefined) actualizado.costoPromedio = limpio.costo;
          if (limpio.precio !== undefined) actualizado.precio = limpio.precio;
          if (limpio.stockMinimo !== undefined) actualizado.stockMinimo = limpio.stockMinimo;
          store.reemplazarProducto(sku, actualizado);
          return enviarJson(res, 200, actualizado);
        }
        if (metodo === 'DELETE') {
          store.eliminarProducto(sku);
          res.writeHead(204);
          return res.end();
        }
        return enviarError(res, 405, 'METODO_NO_PERMITIDO', `Metodo ${metodo} no permitido aqui.`);
      }

      // /productos/:sku/movimientos  |  /productos/:sku/kardex
      if (partes.length === 3 && (partes[2] === 'movimientos' || partes[2] === 'kardex')) {
        if (!producto) return enviarError(res, 404, 'NO_ENCONTRADO', `No existe el producto ${sku}.`);
        if (partes[2] === 'kardex') {
          if (metodo !== 'GET') return enviarError(res, 405, 'METODO_NO_PERMITIDO', 'Usa GET para consultar el kardex.');
          const movimientos = store.kardexDe(sku);
          return enviarJson(res, 200, { sku, stockActual: producto.stock, totalMovimientos: movimientos.length, movimientos });
        }
        if (metodo !== 'POST') return enviarError(res, 405, 'METODO_NO_PERMITIDO', 'Usa POST para registrar un movimiento.');
        const datos = await leerCuerpoJson(req);
        const { producto: actualizado, movimiento } = aplicarMovimiento(producto, datos);
        const guardado = store.registrarMovimiento(actualizado, movimiento);
        return enviarJson(res, 201, { producto: actualizado, movimiento: guardado });
      }

      return enviarError(res, 404, 'NO_ENCONTRADO', 'Ruta no existe.');
    } catch (err) {
      if (err instanceof ErrorKardex) return enviarError(res, err.codigoHttp, err.codigo, err.message);
      console.error(err);
      return enviarError(res, 500, 'ERROR_INTERNO', 'Error interno del servidor.');
    }
  });
}

module.exports = { crearServidor };
