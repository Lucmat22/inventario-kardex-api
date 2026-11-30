# Inventario Kardex API

API REST de inventario con **kardex** real: cada producto lleva su historial de
movimientos (entradas, salidas y ajustes), su saldo resultante por movimiento y
su **costo promedio ponderado**, recalculado en cada entrada. Es el mismo
concepto de control de inventario que uso en producción con FactuMat para
Tegnamax (facturación e inventario de una tienda de tecnología con tres
locales en Quito), reducido aquí a una demo pequeña, sin dependencias y con
datos ficticios.

**Autor:** Lucas Matías Guanin Chusin — Lucmatek (Quito, Ecuador)
**Licencia:** MIT

## Qué demuestra este proyecto

- **Diseño de API REST** con Node.js puro (`node:http`, cero dependencias):
  rutas por recurso, métodos HTTP correctos, códigos de estado correctos
  (201 al crear, 204 al borrar, 400 validación, 404 no encontrado,
  409 conflicto de stock o SKU duplicado) y errores siempre en JSON.
- **Lógica de kardex de verdad**, separada y probada: costo promedio ponderado
  en entradas, salidas que nunca dejan stock negativo y ajustes de conteo
  físico con cantidad con signo.
- **Separación de capas**: la lógica (`src/kardex.js`) no hace I/O, la capa de
  datos (`src/store.js`) es una interfaz intercambiable y el servidor
  (`src/app.js`) solo traduce HTTP ↔ lógica.
- **Persistencia segura para una demo**: archivo JSON escrito de forma atómica
  (archivo temporal + `rename`), para no corromper datos si el proceso muere
  a mitad de una escritura.
- **Pruebas automatizadas** con `node:test` y vectores numéricos documentados
  (11 pruebas sobre kardex, promedio ponderado, valorización y stock bajo).

## Cómo correr

Requisitos: Node.js 20 o superior. No hay nada que instalar.

```bash
npm start          # levanta en http://localhost:3000
PORT=4000 npm start
npm test           # corre las pruebas
```

La primera vez se crea `data/inventario.json` con 9 productos ficticios de
tecnología, cada uno con su entrada de inventario inicial. Borra ese archivo
para volver a los datos semilla.

## Endpoints

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/` o `/salud` | Estado del servicio |
| GET | `/productos` | Listar productos |
| POST | `/productos` | Crear producto (stock inicial 0) |
| GET | `/productos/:sku` | Ver un producto |
| PUT | `/productos/:sku` | Reemplazar datos editables (nombre, costo, precio, stock mínimo) |
| PATCH | `/productos/:sku` | Editar parcialmente |
| DELETE | `/productos/:sku` | Eliminar producto (204) |
| POST | `/productos/:sku/movimientos` | Registrar entrada, salida o ajuste |
| GET | `/productos/:sku/kardex` | Historial de movimientos con saldos |
| GET | `/reportes/stock-bajo` | Productos con stock ≤ stock mínimo |
| GET | `/reportes/valorizacion` | Valor del inventario: stock × costo promedio |

El stock **no** se edita directamente: solo cambia con movimientos, como en un
kardex contable. Así el saldo siempre se puede reconstruir desde el historial.

### Ejemplos con curl

```bash
# Listar productos
curl http://localhost:3000/productos

# Crear un producto
curl -X POST http://localhost:3000/productos \
  -H 'Content-Type: application/json' \
  -d '{"sku":"TEC-010","nombre":"Parlante portatil Bluetooth","costo":14,"precio":25,"stockMinimo":5}'

# Entrada de mercaderia: 20 unidades a $13.50 (recalcula el costo promedio)
curl -X POST http://localhost:3000/productos/TEC-010/movimientos \
  -H 'Content-Type: application/json' \
  -d '{"tipo":"entrada","cantidad":20,"costoUnitario":13.5,"motivo":"Compra a proveedor"}'

# Salida por venta: 3 unidades
curl -X POST http://localhost:3000/productos/TEC-010/movimientos \
  -H 'Content-Type: application/json' \
  -d '{"tipo":"salida","cantidad":3,"motivo":"Venta mostrador"}'

# Ajuste por conteo fisico: falta 1 unidad
curl -X POST http://localhost:3000/productos/TEC-010/movimientos \
  -H 'Content-Type: application/json' \
  -d '{"tipo":"ajuste","cantidad":-1,"motivo":"Conteo fisico"}'

# Ver el kardex del producto
curl http://localhost:3000/productos/TEC-010/kardex

# Reportes
curl http://localhost:3000/reportes/stock-bajo
curl http://localhost:3000/reportes/valorizacion
```

### Respuesta de error (ejemplo: salida sin stock)

```json
{
  "error": {
    "codigo": "STOCK_INSUFICIENTE",
    "mensaje": "Salida de 50 supera el stock disponible (22) de TEC-008."
  }
}
```
(HTTP 409 en este caso; 400 si el dato es inválido, 404 si el SKU no existe.)

## Reglas de kardex implementadas

- **Entrada**: `promedioNuevo = (stock × promedio + cantidad × costoUnitario) / (stock + cantidad)`.
  Si el stock era cero, el promedio pasa a ser el costo de la entrada.
- **Salida**: descuenta stock, no toca el promedio, y se rechaza (409) si
  dejaría el saldo negativo.
- **Ajuste**: cantidad con signo para corregir conteos; tampoco puede dejar
  el saldo negativo y no altera el promedio.
- **Valorización**: `Σ stock × costoPromedio` por producto y en total.

## Estructura

```
inventario-kardex-api/
├── src/
│   ├── index.js    # punto de entrada: escucha en PORT (3000 por defecto)
│   ├── app.js      # servidor node:http: rutas, JSON, codigos de estado
│   ├── kardex.js   # logica pura: movimientos, promedio ponderado, reportes
│   ├── store.js    # capa de datos: JSON atomico, interfaz intercambiable
│   └── seed.js     # 9 productos ficticios con su entrada inicial
├── test/
│   └── kardex.test.js  # 11 pruebas con vectores numericos documentados
├── data/           # inventario.json se genera al correr (ignorado en git)
├── package.json
└── LICENSE
```

## Nota de alcance

Es una demo de portafolio: un solo archivo de datos, sin autenticación y sin
concurrencia real. En producción (FactuMat) esta misma lógica vive sobre una
base de datos con transacciones, usuarios, roles y comprobantes electrónicos
del SRI; aquí el objetivo es que cualquiera pueda clonar, correr y leer el
kardex en cinco minutos.
