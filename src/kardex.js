'use strict';

/**
 * Logica pura de kardex. Sin I/O: recibe un producto y un movimiento,
 * valida y devuelve { producto, movimiento } con el saldo resultante.
 * Asi se puede probar con node:test sin levantar el servidor.
 *
 * Reglas:
 * - entrada: suma stock y recalcula el costo promedio ponderado:
 *     nuevoPromedio = (stock * promedio + cantidad * costoUnitario) / (stock + cantidad)
 * - salida: resta stock, NO cambia el costo promedio, nunca deja stock negativo.
 * - ajuste: cantidad con signo (+/-), NO cambia el costo promedio,
 *           nunca deja stock negativo. Sirve para corregir conteos fisicos.
 */

class ErrorKardex extends Error {
  constructor(codigoHttp, codigo, mensaje) {
    super(mensaje);
    this.codigoHttp = codigoHttp;
    this.codigo = codigo;
  }
}

function redondearDinero(valor) {
  return Math.round((valor + Number.EPSILON) * 10000) / 10000;
}

function esNumeroPositivo(n) {
  return typeof n === 'number' && Number.isFinite(n) && n > 0;
}

function aplicarMovimiento(producto, datos) {
  const tipo = datos && datos.tipo;
  if (!['entrada', 'salida', 'ajuste'].includes(tipo)) {
    throw new ErrorKardex(400, 'TIPO_INVALIDO', "El tipo debe ser 'entrada', 'salida' o 'ajuste'.");
  }

  const cantidad = datos.cantidad;
  if (typeof cantidad !== 'number' || !Number.isFinite(cantidad) || cantidad === 0) {
    throw new ErrorKardex(400, 'CANTIDAD_INVALIDA', 'La cantidad debe ser un numero distinto de cero.');
  }
  if (!Number.isInteger(cantidad)) {
    throw new ErrorKardex(400, 'CANTIDAD_INVALIDA', 'La cantidad debe ser un numero entero de unidades.');
  }
  if ((tipo === 'entrada' || tipo === 'salida') && cantidad < 0) {
    throw new ErrorKardex(400, 'CANTIDAD_INVALIDA', `En una ${tipo} la cantidad debe ser positiva.`);
  }

  const stockAnterior = producto.stock;
  const promedioAnterior = producto.costoPromedio;
  let stockNuevo;
  let promedioNuevo = promedioAnterior;
  let costoUnitario = null;

  if (tipo === 'entrada') {
    if (datos.costoUnitario !== undefined && datos.costoUnitario !== null) {
      if (!esNumeroPositivo(datos.costoUnitario)) {
        throw new ErrorKardex(400, 'COSTO_INVALIDO', 'El costoUnitario de una entrada debe ser un numero mayor que cero.');
      }
      costoUnitario = datos.costoUnitario;
    } else {
      costoUnitario = promedioAnterior;
    }
    if (stockAnterior === 0) {
      promedioNuevo = costoUnitario;
    } else {
      promedioNuevo = redondearDinero(
        (stockAnterior * promedioAnterior + cantidad * costoUnitario) / (stockAnterior + cantidad)
      );
    }
    stockNuevo = stockAnterior + cantidad;
  } else if (tipo === 'salida') {
    if (cantidad > stockAnterior) {
      throw new ErrorKardex(
        409,
        'STOCK_INSUFICIENTE',
        `Salida de ${cantidad} supera el stock disponible (${stockAnterior}) de ${producto.sku}.`
      );
    }
    costoUnitario = promedioAnterior;
    stockNuevo = stockAnterior - cantidad;
  } else {
    // ajuste
    stockNuevo = stockAnterior + cantidad;
    if (stockNuevo < 0) {
      throw new ErrorKardex(
        409,
        'STOCK_INSUFICIENTE',
        `El ajuste de ${cantidad} dejaria el stock en ${stockNuevo} para ${producto.sku}.`
      );
    }
    costoUnitario = promedioAnterior;
  }

  const productoActualizado = {
    ...producto,
    stock: stockNuevo,
    costoPromedio: redondearDinero(promedioNuevo),
  };

  const movimiento = {
    tipo,
    cantidad,
    costoUnitario: costoUnitario === null ? null : redondearDinero(costoUnitario),
    stockAnterior,
    saldoResultante: stockNuevo,
    costoPromedioResultante: productoActualizado.costoPromedio,
    motivo: typeof datos.motivo === 'string' && datos.motivo.trim() ? datos.motivo.trim() : null,
  };

  return { producto: productoActualizado, movimiento };
}

function valorizacion(productos) {
  const detalle = productos.map((p) => ({
    sku: p.sku,
    nombre: p.nombre,
    stock: p.stock,
    costoPromedio: p.costoPromedio,
    valorTotal: redondearDinero(p.stock * p.costoPromedio),
  }));
  const total = redondearDinero(detalle.reduce((acc, d) => acc + d.valorTotal, 0));
  return { detalle, total };
}

function stockBajo(productos) {
  return productos.filter((p) => p.stock <= p.stockMinimo);
}

module.exports = { aplicarMovimiento, valorizacion, stockBajo, ErrorKardex, redondearDinero };
