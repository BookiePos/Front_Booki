/**
 * Cliente HTTP del POS (ventas por sede).
 * Reutiliza authFetch (refresh automático) de api-admin.
 */
import { authFetch, parseResponse } from "@/lib/api-admin"
import type { TranscribirPayload } from "@/lib/contingencia-fe"
import type { OrderType } from "@/lib/pos/api-delivery"
import type { SedeRef } from "@/lib/pos/api-inventory"
import type {
  ConceptoNota,
  ConceptoRebaja,
  EstadoDevolucion,
  NotaFiscalOperacion,
  RebateMethod,
} from "@/lib/pos/notas"

// ─── Types ───────────────────────────────────────────────────────────────────

export type PaymentMethod =
  | "cash"
  | "card"
  | "transfer"
  | "credit"
  | "platform"
  | "saldo_favor"

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: "Efectivo",
  card: "Tarjeta",
  transfer: "Transferencia",
  credit: "Fiado",
  platform: "Plataforma",
  saldo_favor: "Saldo a favor",
}

/** Canal digital de un cobro (ítem 6.4); detalla `card` y `transfer`. */
export type PaymentChannel = "datafono" | "nequi" | "daviplata" | "qr"
export type CardType = "debit" | "credit"
export type CardFranchise = "visa" | "mastercard" | "amex" | "diners" | "otra"

/** Detalle del canal digital que viaja con el cobro. Todo opcional. */
export interface PaymentChannelDetail {
  channel?: PaymentChannel
  /** Solo datáfono. */
  cardType?: CardType
  /** Solo datáfono. */
  franchise?: CardFranchise
  /** Aprobación del datáfono, últimos 4 o número de la billetera. */
  reference?: string
}

export type DiscountType = "amount" | "percent"

export interface SaleDiscount {
  type: DiscountType
  value: number
  amount: number
}

/** Producto vendible con el stock disponible en la sede consultada. */
export interface PosProduct {
  _id: string
  sku: string
  name: string
  unit: string
  salePrice: number
  stock: number
  /** Foto del producto (Vercel Blob). null si no tiene. */
  imageUrl?: string | null
  /** Código de barras del ítem de inventario vinculado (para escanear). */
  barcode?: string | null
  categoryId: string | null
  categoryName: string | null
  /** Es el producto «Bolsa plástica»: lleva INC de bolsas aparte (art. 512-15 ET). */
  bolsaPlastica?: boolean
  // ── Variantes (talla / color) ──────────────────────────────────────────────
  // Cada talla es su propio vendible con su stock; estos campos son lo que
  // permite al POS juntarlas en una sola tarjeta con selector en vez de pintar
  // quince tarjetas casi idénticas de la misma camisa.

  /** Id del producto padre que agrupa las variantes. `null` si no es una. */
  variantGroupId?: string | null
  /** Nombre del padre ("Camisa manga larga"), sin el sufijo de la variante. */
  variantGroupName?: string | null
  /** Valores de los ejes: `{ Talla: "M", Color: "Rojo" }`. */
  variantAttrs?: Record<string, string> | null
  /**
   * Ejes del producto padre con sus valores EN ORDEN (XS, S, M, L…). Es el
   * orden en que se dieron de alta, y el único que tiene sentido para una
   * talla: alfabéticamente saldría "L, M, S, XL".
   */
  variantAxes?: { name: string; values: string[] }[] | null

}

export interface SaleLine {
  productId: string
  sku: string
  name: string
  unit: string
  qty: number
  unitPrice: number
  lineTotal: number
  /** Descuento aplicado a la línea (0 si ninguno). Neto = lineTotal − esto. */
  discountAmount?: number
  /** Nombre del descuento aplicado (para el recibo). */
  discountName?: string
  /**
   * Base gravable de la línea, ya neta del descuento de línea y de la parte
   * que le tocó del descuento de toda la venta.
   */
  taxBase?: number
  /** IVA de la línea, incluido en lo que pagó el cliente. */
  taxAmount?: number
}

/**
 * Lo que el cliente PAGÓ por una línea: la base más su IVA.
 *
 * Es de aquí —y no de `unitPrice × qty`— de donde sale lo que se le devuelve.
 * El precio de lista no tiene descontado nada, así que devolverlo regalaría el
 * descuento por segunda vez.
 *
 * Las ventas viejas pueden no traer los dos campos; en ese caso se cae al neto
 * de la línea, que es lo más cercano que hay.
 */
export function paidForLine(line: SaleLine): number {
  if (line.taxBase !== undefined && line.taxAmount !== undefined) {
    return line.taxBase + line.taxAmount
  }
  return line.lineTotal - (line.discountAmount ?? 0)
}

/** Descuento predefinido de la sede (se aplica por línea en el POS). */
export interface Discount {
  _id: string
  sedeId: string
  name: string
  type: DiscountType
  value: number
  active: boolean
}

/**
 * Quién vendió. En el mostrador uno atiende y otro cobra, y lo que se quiere
 * saber es cuánto vendió cada uno.
 */
export interface SaleSeller {
  /** Empleado de nómina, si lo es. */
  employeeId?: string
  name: string
}

/**
 * Empaque anotado a mano al cobrar: la bolsa grande, la caja de más. Sale del
 * inventario y suma al costo; no se le cobra al cliente. Lo que cada producto
 * ya gasta por su ficha se descuenta solo y no hay que anotarlo.
 */
export interface SalePackagingInput {
  /** Ítem de INVENTARIO (la bolsa), no un producto vendible. */
  productId: string
  qty: number
}

/** Datos del cliente para la factura (todos opcionales). */
export interface Customer {
  name?: string
  idNumber?: string
  phone?: string
  email?: string
  /**
   * Tipo de documento DIAN (13 CC, 31 NIT…). Lo exige el POS con datos del
   * cliente (`documentoFiscal: "pos_identificado"`): sin tipo, un número suelto
   * no se interpreta.
   */
  docType?: string
  /** DV del NIT (solo con `docType: "31"`). */
  nitDv?: string
}

/**
 * Documento fiscal que se pide al cobrar (Fase 7, D1 del anexo POS). Las tres
 * salidas son excluyentes por venta. Sin él no se emite nada (el cobro de
 * siempre y el de los negocios sin resolución POS).
 */
export type DocumentoFiscalSolicitado = "pos_anonimo" | "pos_identificado" | "fev"

/**
 * Cómo quedó el documento fiscal de la venta. NO es el estado DIAN (ese vive en
 * el documento electrónico): `error` significa que no se emitió, pero la venta
 * quedó cobrada igual.
 */
export type EstadoDocumentoFiscal =
  | "emitido"
  | "en_proceso"
  | "error"
  | "pendiente_contingencia_07"

/** Lo que viaja en la respuesta del cobro y queda guardado en la venta. */
export interface DocumentoFiscalVenta {
  solicitado: DocumentoFiscalSolicitado
  estado: EstadoDocumentoFiscal
  /** `_id` del documento electrónico. */
  documentoId?: string
  tipo?: "pos" | "invoice"
  fullNumber?: string
  /** CUDE (POS) o CUFE (FEV). */
  cude?: string
  qrUrl?: string
  dianStatus?: string
  /** Por qué no se emitió, en lenguaje de la caja. */
  error?: string
  /**
   * Solo en el listado y el detalle de la venta: notas que un reintento de
   * «Transcribir» aún debe emitir, más las emitidas que la DIAN no ha aceptado
   * (solo ventas `emitido` de contingencia).
   */
  notasPendientes?: number
}

export interface Sale {
  _id: string
  saleNumber: string
  /**
   * Solo en el comprobante de una venta cobrada sin conexión (ítem 6.3): el
   * impuesto lo discrimina el servidor al sincronizar, así que se imprime
   * «Impuestos incluidos» con la leyenda de contingencia. Nunca viene del API.
   */
  contingencia?: boolean
  /**
   * Venta de práctica (`lib/pos/practica.ts`): se armó en el navegador y nunca
   * llegó al servidor. El comprobante dice que no tiene validez. Nunca viene del API.
   */
  practica?: boolean
  sedeId: SedeRef
  cashierEmail: string
  cashierName?: string
  /**
   * Quién vendió, si no fue quien cobró. Vacío en ventas viejas y cuando el
   * mismo cajero atendió: en ese caso el vendedor es `cashierName`.
   */
  seller?: SaleSeller
  status: "completed" | "void"
  lines: SaleLine[]
  subtotal: number
  discount?: SaleDiscount
  discountTotal: number
  taxTotal: number
  /** INC de bolsas plásticas (ya está dentro de `total`). */
  bagTaxTotal?: number
  total: number
  /** Propina (restaurante): se cobró encima del total. */
  tip?: number
  /** Cómo salió el pedido. */
  orderType?: OrderType
  /** Lo que se cobró por llevarlo. Va encima del total y sin IVA. */
  deliveryFee?: number
  delivery?: {
    zoneId?: string
    zoneName?: string
    address: string
    phone?: string
    notes?: string
    courier?: string
  }
  payment: {
    method: PaymentMethod
    received?: number
    change?: number
  } & PaymentChannelDetail
  /**
   * Cobro mixto (ítem 6.9): cuánto cubrió cada medio, el efectivo ya sin la
   * devuelta. Ausente en las ventas de un solo medio.
   */
  payments?: ({ method: PaymentMethod; amount: number } & PaymentChannelDetail)[]
  customer?: Customer
  /** Cliente registrado de la venta (no el texto del recibo). */
  customerId?: string
  orderId?: string
  /** Nota que salió al anular (crédito o de ajuste), o por qué no salió. */
  notaAnulacion?: NotaFiscalOperacion
  /** Documento fiscal pedido al cobrar (Fase 7). Ausente si no se pidió. */
  documentoFiscal?: DocumentoFiscalVenta
  /** Momento real de la venta (en las de contingencia, el de la caja); si falta, `createdAt`. */
  soldAt?: string
  createdAt: string
}

export interface SalesPage {
  total: number
  page: number
  limit: number
  rows: Sale[]
}

/** Pago de una venta. `dueDate` (YYYY-MM-DD) solo aplica al fiado (crédito). */
export interface SalePaymentInput extends PaymentChannelDetail {
  method: PaymentMethod
  received?: number
  dueDate?: string
  /**
   * Deudor del fiado (obligatorio en crédito): cliente registrado (→ CxC) o
   * empleado (→ deducción de nómina, pendiente de aprobación).
   */
  debtorType?: "customer" | "employee"
  customerId?: string
  employeeId?: string
}

/** A dónde se lleva el pedido. */
export interface DeliveryInput {
  address?: string
  phone?: string
  notes?: string
  /** Quién lo lleva. Texto libre: casi siempre es un nombre de pila. */
  courier?: string
  /** Zona con tarifa fija. El servidor pone el precio, no esta pantalla. */
  zoneId?: string
  /** Valor a mano, para el pedido que no cae en ninguna zona. */
  fee?: number
}

/**
 * Una parte de un cobro mixto. En efectivo, `amount` es lo que el cliente
 * entrega (la devuelta sale de ahí); la parte fiada lleva su deudor.
 */
export interface SalePaymentPartInput extends PaymentChannelDetail {
  method: PaymentMethod
  amount: number
  dueDate?: string
  debtorType?: "customer" | "employee"
  customerId?: string
  employeeId?: string
}

export interface CreateSalePayload {
  sedeId: string
  /**
   * Llave de idempotencia del cobro (UUID). Reintentar con la misma no cobra
   * dos veces; si el reintento sale sin red, es el `offlineId` de la cola.
   */
  idempotencyKey?: string
  lines: { productId: string; qty: number; discountId?: string }[]
  /** Un solo medio. Se manda este o `payments`, nunca los dos. */
  payment?: SalePaymentInput
  /** Cobro mixto (ítem 6.9). */
  payments?: SalePaymentPartInput[]
  discount?: { type: DiscountType; value: number }
  customer?: Customer
  /** Propina voluntaria (restaurante), en pesos. */
  tip?: number
  /**
   * Cliente REGISTRADO al que se le vende, pague como pague.
   *
   * `payment.customerId` solo existe para el fiado, donde identifica al deudor.
   * La tienda que compra por cajas paga de contado casi siempre, y su lista de
   * precios tiene que aplicarse igual: para eso está este campo.
   */
  customerId?: string
  /**
   * Lista de precios elegida A MANO en el terminal, para el cliente de paso que
   * se lleva una caja y no está registrado. Requiere `pos.discount.authorize`:
   * elegirla es decidir cobrar menos. La lista que el cliente registrado ya
   * tiene asignada se aplica sola y no pide permiso.
   */
  priceListId?: string
  /** Cómo sale el pedido. Por omisión, mostrador. */
  orderType?: OrderType
  /**
   * A dónde se lleva. Solo cuenta con `orderType: "domicilio"`.
   *
   * El cobro del domicilio NO lleva IVA y se cobra encima del total, igual que
   * la propina. Con zona elegida, la tarifa la pone el servidor: aquí solo
   * viaja el id.
   */
  delivery?: DeliveryInput
  /** Quién vendió. Sin esto, la venta queda a nombre de quien cobra. */
  seller?: SaleSeller
  /** Con qué empaque sale la venta. Ver `packagingExplicit`. */
  packaging?: SalePackagingInput[]
  /**
   * `packaging` es TODO el empaque, no un añadido.
   *
   * Con esto, el empaque que cada producto declara en su ficha deja de
   * descontarse solo: baja exactamente lo de la lista, y una lista vacía
   * significa "sin empaques". El POS lo manda SIEMPRE, incluso cuando no se
   * tocó nada, porque lo que se ve en pantalla es lo que tiene que pasar.
   */
  packagingExplicit?: boolean
  /** Documento fiscal de la venta. Sin él no se emite ninguno. */
  documentoFiscal?: DocumentoFiscalSolicitado
}

// ─── Cuentas abiertas (comandas / mesas) ─────────────────────────────────────

export type OrderStatus = "open" | "closed" | "void"

export interface OrderLine {
  productId: string
  sku: string
  name: string
  unit: string
  qty: number
  unitPrice: number
  lineTotal: number
  /**
   * Cuánto de esta línea ya se cobró. Es lo que permite dividir la cuenta:
   * cada cobro paga una parte y la comanda sigue abierta hasta que no quede
   * nada. En una cuenta que se paga entera vale 0 hasta el cobro.
   */
  paidQty?: number
}

export interface Order {
  _id: string
  orderNumber: string
  sedeId: SedeRef
  status: OrderStatus
  label?: string
  note?: string
  lines: OrderLine[]
  openedByEmail: string
  /** Última venta cobrada de esta cuenta. */
  saleId?: string
  /** Todas las ventas, en orden: una cuenta dividida tiene varias. */
  saleIds?: string[]
  createdAt: string
  updatedAt: string
}

export interface CreateOrderPayload {
  sedeId: string
  label?: string
  note?: string
  lines?: { productId: string; qty: number }[]
}

export interface UpdateOrderPayload {
  label?: string
  note?: string
  lines?: { productId: string; qty: number }[]
}

export interface CheckoutOrderPayload {
  payment?: SalePaymentInput
  payments?: SalePaymentPartInput[]
  discount?: { type: DiscountType; value: number }
  customer?: Customer
  /** Propina voluntaria (restaurante), en pesos. */
  tip?: number
  /**
   * Lo que se cobra AHORA, para dividir la cuenta entre varios.
   *
   * Sin este campo se cobra todo lo que falte: es el cobro de siempre y
   * también el último de una cuenta dividida. Mandar el último sin líneas es
   * lo que hace que lo que no se repartió exacto lo absorba quien paga de
   * último, en vez de quedar un pedazo que nadie paga.
   */
  lines?: { productId: string; qty: number }[]
  /** Quién vendió. Sin esto, la venta queda a nombre de quien cobra. */
  seller?: SaleSeller
  /** Con qué empaque sale este cobro. Ver `packagingExplicit`. */
  packaging?: SalePackagingInput[]
  /** `packaging` es TODO el empaque, no un añadido. Ver `CreateSaleInput`. */
  packagingExplicit?: boolean
  /** Documento fiscal de la venta. Ver `CreateSalePayload`. */
  documentoFiscal?: DocumentoFiscalSolicitado
}

/** Lo que falta por cobrar de cada producto de una comanda. */
export function pendingOf(order: Order): Map<string, number> {
  const out = new Map<string, number>()
  for (const l of order.lines) {
    const falta = l.qty - (l.paidQty ?? 0)
    out.set(l.productId, (out.get(l.productId) ?? 0) + falta)
  }
  return out
}

/** Cuánto falta por cobrar de la comanda, en plata. */
export function pendingTotal(order: Order): number {
  return order.lines.reduce(
    (s, l) => s + (l.qty - (l.paidQty ?? 0)) * l.unitPrice,
    0,
  )
}

// ─── API ─────────────────────────────────────────────────────────────────────

export async function posProducts(sedeId: string): Promise<PosProduct[]> {
  const res = await authFetch(
    `/sales/pos-products?sedeId=${encodeURIComponent(sedeId)}`,
  )
  return parseResponse<PosProduct[]>(res)
}

/** Descuentos predefinidos de la sede (para aplicar por línea). */
export async function listDiscounts(sedeId: string): Promise<Discount[]> {
  const res = await authFetch(
    `/discounts?sedeId=${encodeURIComponent(sedeId)}`,
  )
  return parseResponse<Discount[]>(res)
}

export async function createSale(payload: CreateSalePayload): Promise<Sale> {
  const res = await authFetch("/sales", {
    method: "POST",
    body: JSON.stringify(payload),
  })
  return parseResponse<Sale>(res)
}

/** De dónde salió la sugerencia de empaque. El POS lo dice en pantalla. */
export type OrigenSugerencia = "historial" | "ficha" | "ninguno"

export interface SugerenciaEmpaque {
  lineas: { productId: string; name: string; qty: number }[]
  origen: OrigenSugerencia
  /** Cuántas ventas pasadas la respaldan (0 si viene de la ficha). */
  apoyo: number
}

/**
 * Con qué empaque suele salir este carrito.
 *
 * Solo lee (va por POST por el tamaño del carrito, no porque escriba). Si
 * falla, el cobro sigue igual: una sugerencia es una comodidad, no un
 * requisito.
 */
export async function sugerirEmpaque(
  sedeId: string,
  lines: { productId: string; qty: number }[],
): Promise<SugerenciaEmpaque> {
  const res = await authFetch("/sales/packaging-suggestion", {
    method: "POST",
    body: JSON.stringify({ sedeId, lines }),
  })
  return parseResponse<SugerenciaEmpaque>(res)
}

export async function listSales(
  sedeId: string,
  page = 1,
  limit = 20,
): Promise<SalesPage> {
  const qs = `sedeId=${encodeURIComponent(sedeId)}&page=${page}&limit=${limit}`
  const res = await authFetch(`/sales?${qs}`)
  return parseResponse<SalesPage>(res)
}

/** Anula una venta y devuelve su consumo al inventario. */
// ─── Devoluciones parciales ───────────────────────────────────────────────────

export type ReturnReason =
  | "defectuoso"
  | "equivocado"
  | "sobrante"
  | "garantia"
  | "otro"

export const RETURN_REASON_LABELS: Record<ReturnReason, string> = {
  defectuoso: "Vino malo o dañado",
  equivocado: "No era lo que pidió",
  sobrante: "Compró de más",
  garantia: "Garantía",
  otro: "Otro",
}

/** Qué se hace con lo devuelto. */
export type RestockMode = "inventory" | "waste"

/** Cómo se le devuelve la plata. */
export type RefundMethod = "cash" | "transfer" | "credit_note" | "none"

export const REFUND_METHOD_LABELS: Record<RefundMethod, string> = {
  cash: "Efectivo de la caja",
  transfer: "Transferencia",
  credit_note: "Le queda a favor",
  none: "Cambio por otro producto",
}

export interface SaleReturn {
  _id: string
  saleId: string
  saleNumber: string
  lines: {
    productId: string
    sku: string
    name: string
    qty: number
    refund: number
    refundTax: number
  }[]
  reason: ReturnReason
  restock: RestockMode
  /** Si la merma alcanzó a registrarse (solo importa cuando restock = waste). */
  wasteRecorded: boolean
  refundMethod: RefundMethod
  refundTotal: number
  refundTax: number
  note?: string
  userEmail: string
  createdAt: string
  /** `rebaja`: menor valor sin que vuelva mercancía (Fase 6C). */
  kind?: "devolucion" | "rebaja"
  concepto?: ConceptoRebaja
  /** Ausente en las devoluciones anteriores al manejo por pasos. */
  estado?: EstadoDevolucion
  idempotencyKey?: string
  /** Parte que quedó como saldo a favor del cliente. */
  aSaldoFavor?: number
  /** Nota crédito o de ajuste de la operación. */
  notaFiscal?: NotaFiscalOperacion
  sedeId?: string
  /** Cliente efectivo: el de la venta o el elegido al registrarla. */
  customerId?: string
}

export interface CreateSaleReturnPayload {
  lines: { productId: string; qty: number }[]
  reason: ReturnReason
  restock: RestockMode
  refundMethod: RefundMethod
  note?: string
  /**
   * A quién le queda el saldo a favor. Solo para ventas SIN cliente: si la
   * venta ya lo tiene, el servidor rechaza (400) cualquier otro.
   */
  customerId?: string
  /** Estable por intento: reintentar con la misma no devuelve dos veces. */
  idempotencyKey?: string
}

export type { ConceptoNota }

/** Devoluciones ya registradas de una venta (para no devolver dos veces). */
export async function listSaleReturns(saleId: string): Promise<SaleReturn[]> {
  const res = await authFetch(`/sales/${saleId}/returns`)
  return parseResponse<SaleReturn[]>(res)
}

export async function createSaleReturn(
  saleId: string,
  payload: CreateSaleReturnPayload,
): Promise<SaleReturn> {
  const res = await authFetch(`/sales/${saleId}/returns`, {
    method: "POST",
    body: JSON.stringify(payload),
  })
  return parseResponse<SaleReturn>(res)
}

/**
 * Completa a mano una devolución que quedó a medias (`en_curso` o
 * `pendiente_caja`). Idempotente; 409 si no hay caja abierta o si otra
 * petición la está completando.
 */
export async function completarDevolucion(returnId: string): Promise<SaleReturn> {
  const res = await authFetch(`/sales/returns/${returnId}/completar`, {
    method: "POST",
  })
  return parseResponse<SaleReturn>(res)
}

export interface DevolucionesPendientesPage {
  items: SaleReturn[]
  total: number
  page: number
  limit: number
}

/**
 * Bandeja de devoluciones y rebajas que quedaron a medias (`en_curso` o
 * `pendiente_caja`), de la más vieja a la más nueva (`pos.refund`). Sin sede,
 * las de todas las sedes del usuario; con una sede ajena, 403.
 */
export async function listDevolucionesPendientes(
  q: { sedeId?: string; page?: number; limit?: number } = {},
): Promise<DevolucionesPendientesPage> {
  const qs = new URLSearchParams()
  if (q.sedeId) qs.set("sedeId", q.sedeId)
  if (q.page) qs.set("page", String(q.page))
  if (q.limit) qs.set("limit", String(q.limit))
  const sufijo = qs.size > 0 ? `?${qs.toString()}` : ""
  const res = await authFetch(`/sales/returns/pendientes${sufijo}`)
  return parseResponse<DevolucionesPendientesPage>(res)
}

export interface CreateRebatePayload {
  concepto: ConceptoRebaja
  lines: { productId: string; amount: number }[]
  refundMethod: RebateMethod
  reason: string
  idempotencyKey: string
}

/** Rebaja posterior sobre una venta (`pos.void.authorize`). */
export async function createRebaja(
  saleId: string,
  payload: CreateRebatePayload,
): Promise<SaleReturn> {
  const res = await authFetch(`/sales/${saleId}/rebajas`, {
    method: "POST",
    body: JSON.stringify(payload),
  })
  return parseResponse<SaleReturn>(res)
}

/** Saldo a favor disponible de un cliente (el POS lo muestra antes de cobrar). */
export async function getSaldoFavor(customerId: string): Promise<number> {
  const res = await authFetch(`/sales/saldos-favor/${customerId}`)
  const data = await parseResponse<{ customerId: string; saldo: number }>(res)
  return data.saldo
}

export async function voidSale(id: string): Promise<Sale> {
  const res = await authFetch(`/sales/${id}/void`, { method: "POST" })
  return parseResponse<Sale>(res)
}

// ─── Cuentas abiertas ────────────────────────────────────────────────────────

/** Cuentas de una sede por estado (abiertas por defecto). */
export async function listOrders(
  sedeId: string,
  status: OrderStatus = "open",
): Promise<Order[]> {
  const qs = `sedeId=${encodeURIComponent(sedeId)}&status=${status}`
  const res = await authFetch(`/orders?${qs}`)
  return parseResponse<Order[]>(res)
}

export async function getOrder(id: string): Promise<Order> {
  const res = await authFetch(`/orders/${id}`)
  return parseResponse<Order>(res)
}

/** Abre una cuenta (opcionalmente con ítems iniciales). */
export async function createOrder(payload: CreateOrderPayload): Promise<Order> {
  const res = await authFetch("/orders", {
    method: "POST",
    body: JSON.stringify(payload),
  })
  return parseResponse<Order>(res)
}

/** Actualiza etiqueta / nota / líneas de una cuenta abierta. */
export async function updateOrder(
  id: string,
  payload: UpdateOrderPayload,
): Promise<Order> {
  const res = await authFetch(`/orders/${id}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  })
  return parseResponse<Order>(res)
}

/** Liquida la cuenta: crea la venta y descuenta inventario. */
export async function checkoutOrder(
  id: string,
  payload: CheckoutOrderPayload,
): Promise<Sale> {
  const res = await authFetch(`/orders/${id}/checkout`, {
    method: "POST",
    body: JSON.stringify(payload),
  })
  return parseResponse<Sale>(res)
}

/** Cierra la cuenta sin cobrar (no toca inventario). */
export async function voidOrder(id: string): Promise<Order> {
  const res = await authFetch(`/orders/${id}/void`, { method: "POST" })
  return parseResponse<Order>(res)
}

// ─── Contingencia (Fase 9) ───────────────────────────────────────────────────

/** Lo que devuelve la transcripción: el documento y las notas que se emitieron tras él. */
export interface ResultadoTranscripcion {
  documento: { documentoId: string; tipo?: string; fullNumber?: string; dianStatus?: string }
  notas: { operacion: string; id: string; error?: string }[]
  /** Notas que quedaron sin emitir. */
  pendientes: number
}

/**
 * Transcribe a documento electrónico una venta de contingencia (talonario o
 * sin conexión). Exige `einvoicing.issue`. Errores: 400 (número fuera de la
 * serie, fecha o numeración mal) y 409 (serie agotada, número repetido, la
 * venta ya tiene otro documento), con el mensaje listo para mostrar.
 */
export async function transcribirContingencia(
  saleId: string,
  payload: TranscribirPayload,
): Promise<ResultadoTranscripcion> {
  const res = await authFetch(`/sales/${saleId}/contingencia/transcribir`, {
    method: "POST",
    body: JSON.stringify(payload),
  })
  return parseResponse<ResultadoTranscripcion>(res)
}
