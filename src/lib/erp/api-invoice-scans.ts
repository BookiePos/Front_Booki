/**
 * Cliente HTTP de las facturas de compra cargadas por foto.
 *
 * El flujo tiene tres momentos y por eso hay tres llamadas: subir la imagen,
 * leerla con el modelo y —tras revisarla— aplicarla. Están separadas a
 * propósito: leer puede fallar y se reintenta sin volver a subir, y aplicar
 * solo ocurre cuando una persona lo aprueba.
 */
import { authFetch, parseResponse } from "@/lib/api-admin"
import type { ExpenseStatus, PaymentMethod } from "@/lib/erp/api-finance"

export type InvoiceScanStatus =
  | "uploaded"
  | "extracted"
  | "applied"
  | "discarded"
  | "failed"

export const SCAN_STATUS_LABELS: Record<InvoiceScanStatus, string> = {
  uploaded: "Sin leer",
  extracted: "Por revisar",
  applied: "Aplicada",
  discarded: "Descartada",
  failed: "Falló la lectura",
}

/** Destino de un renglón de la factura. */
export type LineTarget = "inventory" | "expense" | "ignore"

export const LINE_TARGET_LABELS: Record<LineTarget, string> = {
  inventory: "A inventario",
  expense: "A gasto",
  ignore: "Omitir",
}

export interface ScanPage {
  /**
   * URL firmada que vence (bucket privado, ítem 3.8). Si el API no la pudo
   * firmar llega vacía; recargar la factura trae una nueva.
   */
  imageUrl?: string
  imagePathname: string
  model?: string
  extractedAt?: string
}

export interface ExtractedLine {
  description: string
  qty?: number
  unit?: string
  unitCost?: number
  discount?: number
  ivaRate?: number
  lineTotal?: number
  code?: string
  barcode?: string
}

export interface ExtractedInvoice {
  supplier: {
    name?: string
    docNumber?: string
    docType?: "NIT" | "CC" | "CE"
    phone?: string
    address?: string
    city?: string
  }
  invoice: {
    number?: string
    issueDate?: string
    dueDate?: string
    paymentTerms?: "contado" | "credito"
  }
  lines: ExtractedLine[]
  totals: {
    subtotal?: number
    iva?: number
    retentions?: number
    total?: number
  }
}

/**
 * Ficha del producto que hay que crear porque el inventario no lo tiene.
 *
 * Lo que la factura sabe viene prellenado; lo que no —precio de venta,
 * categoría— se pide en la revisión. El SKU es obligatorio: antes se generaba
 * uno automático que quedaba para siempre en el catálogo.
 */
export interface NewProductDraft {
  sku?: string
  name?: string
  unit?: string
  categoryId?: string | null
  cost?: number
  /** Sin precio de venta el producto entra al inventario pero no al POS. */
  salePrice?: number
  barcode?: string
  minStock?: number
  /**
   * Producto (`ingredient`, se compra y se guarda) o Montaje (`assembly`, se
   * arma con otros y lleva lotes). Obligatorio: de una foto no se puede saber.
   */
  itemType?: "ingredient" | "product" | "assembly"
  /**
   * Cómo llega del proveedor cuando no es como se consume: "bulto", "caja",
   * "bolsa" + cuánto trae en unidades de consumo (25000 g el bulto).
   *
   * Se pide en la misma revisión porque la factura ES el momento en que se
   * sabe: el papel dice "3 BULTOS HARINA". Sin esto, el producto nacía sin
   * presentación y la cantidad tenía que traducirse a mano antes de aplicar.
   */
  purchaseUnit?: string
  purchaseFactor?: number
  /** No se vende en el POS (un insumo): no necesita precio de venta. */
  notSold?: boolean
  /**
   * La persona confirmó contra la factura los datos prellenados. Sin esto el
   * servidor no crea el producto al aplicar.
   */
  reviewed?: boolean
}

export interface LineDecision {
  lineIndex: number
  target: LineTarget
  productId?: string | null
  createProduct?: boolean
  categoryId?: string | null
  /** Datos del producto a crear (solo si `createProduct`). */
  newProduct?: NewProductDraft
  /**
   * La cantidad de la factura viene en la PRESENTACIÓN de compra del producto
   * ("3 BULTOS"), no en la unidad en que se consume.
   *
   * Se propone en true cuando el producto emparejado tiene presentación
   * definida, porque el proveedor factura en lo que vende. La persona lo
   * confirma o lo quita antes de aplicar.
   */
  inPurchaseUnits?: boolean
  /**
   * Cuánto trae UNA unidad del renglón en la unidad de consumo: "AZUCAR
   * MORENA 2.5KG" son 2.500 g. Es lo que vende ESTE proveedor y manda sobre
   * la presentación de la ficha. Al aplicar, queda aprendido con el nombre.
   */
  contenido?: number
  /** 'alias' = aprendido de facturas anteriores · 'texto' = leído del nombre · 'manual'. */
  contenidoFuente?: "alias" | "texto" | "manual"
  /** Vencimiento del lote (AAAA-MM-DD), obligatorio si el insumo es perecedero. */
  expiresAt?: string
  /** Cómo se emparejó: alias | barcode | sku | name | manual | none. */
  matchedBy?: string
}

export interface ScanHistoryEntry {
  at: string
  userEmail?: string
  action: string
  detail?: string
}

export interface InvoiceScan {
  _id: string
  pages: ScanPage[]
  status: InvoiceScanStatus
  draft?: ExtractedInvoice
  supplierDocNumber?: string
  invoiceNumber?: string
  supplierId?: string | null
  supplierMatch: string
  sedeId?: string | null
  lineDecisions: LineDecision[]
  appliedTo: {
    supplierId?: string
    purchaseOrderId?: string
    expenseIds: string[]
    createdProductIds: string[]
    /** Cuenta por pagar, si se aplicó como gasto a crédito. */
    payableId?: string
  }
  history: ScanHistoryEntry[]
  error?: string
  createdByEmail: string
  createdAt: string
}

export interface UpdateInvoiceScanPayload {
  draft?: ExtractedInvoice
  supplierId?: string | null
  sedeId?: string | null
  lineDecisions?: LineDecision[]
}

export async function listInvoiceScans(
  status?: InvoiceScanStatus,
): Promise<InvoiceScan[]> {
  const res = await authFetch(
    `/invoice-scans${status ? `?status=${status}` : ""}`,
  )
  return parseResponse<InvoiceScan[]>(res)
}

export async function getInvoiceScan(id: string): Promise<InvoiceScan> {
  const res = await authFetch(`/invoice-scans/${id}`)
  return parseResponse<InvoiceScan>(res)
}

/**
 * Sube UNA foto. Varias imágenes son varias llamadas: el cuerpo máximo de una
 * función de Vercel es 4.5 MB, así que mandarlas juntas sería pedirle al
 * servidor que las rechace.
 *
 * No se fija `Content-Type`: con FormData lo pone el navegador con su boundary
 * (ver `applyContentType` en api-admin).
 */
export async function uploadInvoiceScan(
  file: File | Blob,
  /**
   * Texto del PDF, si la página lo traía. Su presencia hace que el backend lea
   * la factura SIN OCR: más exacto en los precios, más barato y más rápido.
   */
  text?: string,
  /**
   * XML de la factura electrónica DIAN. Con él la factura vuelve ya leída
   * (`status: "extracted"`), con los datos exactos y sin pasar por la IA.
   */
  xml?: string,
): Promise<InvoiceScan> {
  const body = new FormData()
  body.append("file", file)
  if (text) body.append("text", text)
  if (xml) body.append("xml", xml)
  const res = await authFetch("/invoice-scans", { method: "POST", body })
  return parseResponse<InvoiceScan>(res)
}

/** Lee la factura con el modelo. Puede tardar; se reintenta si falla. */
export async function extractInvoiceScan(id: string): Promise<InvoiceScan> {
  const res = await authFetch(`/invoice-scans/${id}/extract`, { method: "POST" })
  return parseResponse<InvoiceScan>(res)
}

export async function updateInvoiceScan(
  id: string,
  payload: UpdateInvoiceScanPayload,
): Promise<InvoiceScan> {
  const res = await authFetch(`/invoice-scans/${id}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  })
  return parseResponse<InvoiceScan>(res)
}

/** Une otra factura a esta como página adicional. */
export async function mergeInvoiceScans(
  id: string,
  sourceId: string,
): Promise<InvoiceScan> {
  const res = await authFetch(`/invoice-scans/${id}/merge`, {
    method: "POST",
    body: JSON.stringify({ sourceId }),
  })
  return parseResponse<InvoiceScan>(res)
}

/** Separa una página en una factura aparte. */
export async function splitInvoiceScan(
  id: string,
  pageIndex: number,
): Promise<InvoiceScan> {
  const res = await authFetch(`/invoice-scans/${id}/split`, {
    method: "POST",
    body: JSON.stringify({ pageIndex }),
  })
  return parseResponse<InvoiceScan>(res)
}

/** Aplica la factura: inventario, gastos, cuenta por pagar y proveedor. */
export async function applyInvoiceScan(
  id: string,
  opts: { paymentMethod?: "cash" | "transfer" | "card" } = {},
): Promise<InvoiceScan> {
  const res = await authFetch(`/invoice-scans/${id}/apply`, {
    method: "POST",
    body: JSON.stringify(opts),
  })
  return parseResponse<InvoiceScan>(res)
}

/**
 * Datos para registrar la factura COMPLETA como un gasto.
 *
 * Base, IVA y retenciones van por separado porque terminan en cuentas
 * distintas: el IVA es descontable y lo retenido se le debe a la DIAN.
 */
export interface ApplyAsExpensePayload {
  sedeId: string
  categoryId: string
  concept: string
  /** YYYY-MM-DD. */
  date: string
  /** Base gravable, antes de IVA. */
  amount: number
  taxAmount?: number
  /** ReteFuente + ReteIVA + ReteICA. */
  withholdingAmount?: number
  status: ExpenseStatus
  /** Obligatorio si `status = paid`. */
  paymentMethod?: PaymentMethod
  /** Vencimiento de la cuenta por pagar, si es a crédito. */
  dueDate?: string
  note?: string
}

/** Aplica la factura entera como gasto. A crédito deja la cuenta por pagar. */
export async function applyInvoiceScanAsExpense(
  id: string,
  payload: ApplyAsExpensePayload,
): Promise<InvoiceScan> {
  const res = await authFetch(`/invoice-scans/${id}/apply-expense`, {
    method: "POST",
    body: JSON.stringify(payload),
  })
  return parseResponse<InvoiceScan>(res)
}

export async function discardInvoiceScan(
  id: string,
): Promise<{ ok: boolean }> {
  const res = await authFetch(`/invoice-scans/${id}`, { method: "DELETE" })
  return parseResponse<{ ok: boolean }>(res)
}

// ─── Nombres del proveedor ───────────────────────────────────────────────────
//
// Cómo llama cada proveedor a un insumo: "AZUCAR IMPERIAL MORENA 2.5KG" es la
// Azúcar morena y trae 2.500 g. Se aprenden al aplicar facturas por foto y se
// pueden ver, corregir o cargar a mano desde la ficha del insumo.

export interface NombreProveedor {
  id: string
  supplierId: string
  supplierName: string
  productId: string
  /** Tal como lo escribe el proveedor. */
  texto: string
  /** Cuánto trae una unidad, en la unidad de consumo del insumo. */
  contenido: number | null
  veces: number
  ultimaVez: string | null
}

export async function listNombresProveedor(filtro: {
  productId?: string
  supplierId?: string
}): Promise<NombreProveedor[]> {
  const qs = new URLSearchParams()
  if (filtro.productId) qs.set("productId", filtro.productId)
  if (filtro.supplierId) qs.set("supplierId", filtro.supplierId)
  const res = await authFetch(`/supplier-aliases?${qs.toString()}`)
  return parseResponse<NombreProveedor[]>(res)
}

export async function createNombreProveedor(payload: {
  supplierId: string
  texto: string
  productId: string
  contenido?: number
}): Promise<{ id: string }> {
  const res = await authFetch("/supplier-aliases", {
    method: "POST",
    body: JSON.stringify(payload),
  })
  return parseResponse<{ id: string }>(res)
}

export async function updateNombreProveedor(
  id: string,
  payload: { productId?: string; contenido?: number | null },
): Promise<{ id: string }> {
  const res = await authFetch(`/supplier-aliases/${id}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  })
  return parseResponse<{ id: string }>(res)
}

export async function deleteNombreProveedor(id: string): Promise<{ id: string }> {
  const res = await authFetch(`/supplier-aliases/${id}`, { method: "DELETE" })
  return parseResponse<{ id: string }>(res)
}
