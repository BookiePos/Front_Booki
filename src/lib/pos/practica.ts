/**
 * Venta de práctica: el camino completo de la caja sin que nada quede registrado.
 *
 * Quien empieza con Booki necesita cobrar una vez «de mentiras» antes de hacerlo
 * con un cliente enfrente. Una venta real que después se anula NO sirve para
 * eso: gasta un consecutivo de la serie (que no puede tener huecos), si la sede
 * emite POS electrónico manda un documento a la DIAN que luego exige nota, y
 * deja en el libro un asiento y su contra-asiento. Por eso la práctica nunca
 * llega al servidor: el cobro se arma aquí, con los mismos números que la caja
 * le mostró al cajero, y se descarta al cerrar el comprobante. «Se anula sola»
 * porque nunca existió.
 *
 * Lo que sí es real: el catálogo, los precios, los descuentos y la impresora.
 * Imprimir el tiquete de práctica es justo la forma de probar la impresora sin
 * gastar una venta; por eso el papel dice en grande que no tiene validez.
 */
import type { PaymentMethod, Sale, SaleSeller } from "@/lib/pos/api-sales"
import type { OrderType } from "@/lib/pos/api-delivery"

/** Lo que el comprobante muestra en lugar del número de la venta. */
export const NUMERO_PRACTICA = "PRÁCTICA"

/** Encabezado del tiquete de práctica (en pantalla y en papel). */
export const TITULO_PRACTICA = ["VENTA DE PRÁCTICA", "SIN VALIDEZ - NO ES FACTURA"]

/** Pie del tiquete: por qué el papel no sirve como comprobante. */
export const LEYENDA_PRACTICA =
  "Venta de práctica: no quedó registrada. No descontó inventario, no entró a la caja ni a la contabilidad y no se envió a la DIAN."

/** Parámetro de la URL del POS que abre la práctica. */
export const PARAM_PRACTICA = "practica"

/** Ruta del POS en modo práctica (la usa la implementación guiada). */
export const RUTA_PRACTICA = `/pos?${PARAM_PRACTICA}=1`

export interface LineaPractica {
  productId: string
  name: string
  sku?: string
  unit?: string
  qty: number
  unitPrice: number
  /** Descuento de la línea en pesos (0 si no tiene). */
  discountAmount?: number
  discountName?: string
}

export interface CobroPractica {
  lineas: LineaPractica[]
  /** INC de bolsas, ya calculado por la caja. */
  bagTaxTotal?: number
  tip?: number
  deliveryFee?: number
  orderType?: OrderType
  /**
   * Lo que se cobró en total (bienes + bolsas + propina + domicilio): es la
   * cifra contra la que se calcula la devuelta, igual que en la caja.
   */
  aCobrar: number
  method: PaymentMethod
  /** Efectivo recibido, si se anotó. */
  received?: number
  /** Cobro mixto: cuánto cubrió cada medio. */
  payments?: { method: PaymentMethod; amount: number }[]
  customer?: Sale["customer"]
  seller?: SaleSeller
  cashierEmail: string
  cashierName?: string
  sede?: { _id: string; code?: string; name?: string }
  /** Para las pruebas; por defecto, ahora. */
  ahora?: Date
}

/**
 * La venta de práctica con la forma de `Sale`, para reutilizar el comprobante
 * de siempre. El impuesto no se discrimina (el catálogo del POS no trae la
 * tarifa de cada producto ni el régimen de la sede): el tiquete dice
 * «Impuestos incluidos», como en la venta sin conexión.
 */
export function ventaDePractica(c: CobroPractica): Sale {
  const ahora = (c.ahora ?? new Date()).toISOString()
  const lines = c.lineas.map((l) => ({
    productId: l.productId,
    sku: l.sku ?? "",
    name: l.name,
    unit: l.unit ?? "und",
    qty: l.qty,
    unitPrice: l.unitPrice,
    lineTotal: Math.round(l.qty * l.unitPrice),
    discountAmount: l.discountAmount ? Math.round(l.discountAmount) : undefined,
    discountName: l.discountAmount ? l.discountName : undefined,
  }))
  const subtotal = lines.reduce((s, l) => s + l.lineTotal, 0)
  const discountTotal = lines.reduce((s, l) => s + (l.discountAmount ?? 0), 0)
  const bagTaxTotal = Math.max(0, Math.round(c.bagTaxTotal ?? 0))
  const tip = Math.max(0, Math.round(c.tip ?? 0))
  const deliveryFee = Math.max(0, Math.round(c.deliveryFee ?? 0))
  const conEfectivo =
    c.method === "cash" || (c.payments ?? []).some((p) => p.method === "cash")
  const change =
    conEfectivo && c.received !== undefined
      ? Math.max(0, c.received - c.aCobrar)
      : undefined
  const pagos = c.payments && c.payments.length > 1 ? c.payments : undefined
  return {
    _id: `practica-${ahora}`,
    saleNumber: NUMERO_PRACTICA,
    practica: true,
    sedeId: {
      _id: c.sede?._id ?? "",
      code: c.sede?.code ?? "",
      name: c.sede?.name ?? "",
    },
    cashierEmail: c.cashierEmail,
    cashierName: c.cashierName,
    seller: c.seller,
    status: "completed",
    lines,
    subtotal,
    discountTotal,
    taxTotal: 0,
    bagTaxTotal: bagTaxTotal || undefined,
    total: subtotal - discountTotal + bagTaxTotal,
    tip: tip || undefined,
    orderType: c.orderType,
    deliveryFee: deliveryFee || undefined,
    payment: {
      method: pagos ? pagos[0].method : c.method,
      received: c.received,
      change,
    },
    payments: pagos,
    customer: c.customer,
    createdAt: ahora,
  } as Sale
}
