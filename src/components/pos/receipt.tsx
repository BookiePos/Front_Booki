import { PAYMENT_METHOD_LABELS, type Sale } from "@/lib/pos/api-sales"
import type { Sede } from "@/lib/pos/api-inventory"
import { money, qty, dateTime } from "@/lib/pos/format"
import { cn } from "@/lib/utils"
import { LEYENDA_CONTINGENCIA } from "@/lib/offline/cola"
import { LEYENDA_PRACTICA } from "@/lib/pos/practica"
import {
  ETIQUETA_PROPINA,
  LEYENDA_CONTINGENCIA_DIAN,
  LEYENDA_RECHAZADO,
  clienteTiquete,
  lineaFabricante,
  lineasResolucion,
  tituloTiquete,
  type TiqueteFiscal,
} from "@/lib/pos/documento-fiscal"
import { QrDocumento } from "@/components/pos/qr-documento"

/**
 * Comprobante estilo tirilla térmica. Se usa tras cobrar y en el detalle del
 * historial. La clase `receipt-printable` la reconoce el CSS de impresión
 * (globals.css) para imprimir solo esta zona.
 *
 * Con `fiscal` (Fase 7) es el tiquete del documento equivalente POS o de la
 * factura electrónica: lleva la denominación, el número con prefijo, la
 * resolución, el CUDE, el QR y el fabricante del software (§4 del anexo POS).
 * La tirilla ESC/POS (`lib/impresion/recibo-escpos.ts`) espeja este contenido.
 */
export function Receipt({
  sale,
  sede,
  fiscal,
  className,
}: {
  sale: Sale
  sede?: Pick<Sede, "businessName" | "name" | "nit" | "address" | "phone" | "legalNote">
  fiscal?: TiqueteFiscal | null
  className?: string
}) {
  const { payment } = sale
  const cashier = sale.cashierName || sale.cashierEmail
  // Título = marca del negocio si existe; si no, el nombre de la sede.
  const title = sede?.businessName || sede?.name || "Punto de venta"
  // Subtítulo = sede, solo cuando hay una marca distinta arriba.
  const subtitle = sede?.businessName ? sede?.name : undefined
  // Con documento fiscal, el cliente del papel es el adquiriente del XML.
  const cliente = clienteTiquete(sale, fiscal ?? null)
  const titulo = tituloTiquete(sale, fiscal ?? null)
  return (
    <div
      className={cn(
        "receipt-printable mx-auto w-full max-w-xs rounded-xl border border-dashed border-border bg-card p-5 font-mono text-xs text-foreground",
        className,
      )}
    >
      {/* Encabezado */}
      <div className="text-center">
        <p className="text-sm font-semibold tracking-tight">{title}</p>
        {subtitle && <p className="text-muted-foreground">{subtitle}</p>}
        {sede?.nit && (
          <p className="text-muted-foreground">NIT {sede.nit}</p>
        )}
        {sede?.address && (
          <p className="text-muted-foreground">{sede.address}</p>
        )}
        {sede?.phone && (
          <p className="text-muted-foreground">Tel {sede.phone}</p>
        )}
        <p className="mt-1 text-muted-foreground">{dateTime(sale.createdAt)}</p>
      </div>

      <Dashed />

      {fiscal ? (
        <div className="mb-2 text-center">
          <p className="font-semibold leading-snug">{titulo[0]}</p>
          <p className="mt-1 text-sm font-bold">No. {fiscal.fullNumber}</p>
          {fiscal.rechazado && (
            <p className="mt-1 font-bold">{LEYENDA_RECHAZADO}</p>
          )}
          {lineasResolucion(fiscal.resolucion).map((l) => (
            <p key={l} className="text-muted-foreground">
              {l}
            </p>
          ))}
          {fiscal.fecha && (
            <p className="text-muted-foreground">
              Generado {fiscal.fecha} {(fiscal.hora ?? "").slice(0, 8)}
            </p>
          )}
        </div>
      ) : (
        <div className="mb-2 text-center">
          <p className="font-semibold tracking-wide">{titulo[0]}</p>
          {titulo[1] && <p className="text-muted-foreground">{titulo[1]}</p>}
        </div>
      )}

      <div className="flex justify-between">
        <span className="text-muted-foreground">Comprobante</span>
        <span className="font-semibold">{sale.saleNumber}</span>
      </div>
      <div className="flex justify-between">
        <span className="text-muted-foreground">Cajero</span>
        <span className="max-w-[60%] truncate">{cashier}</span>
      </div>
      {sale.seller?.name && (
        <div className="flex justify-between">
          <span className="text-muted-foreground">Vendedor</span>
          <span className="max-w-[60%] truncate">{sale.seller.name}</span>
        </div>
      )}

      {cliente && (
        <>
          <Dashed />
          <p className="mb-1 text-muted-foreground">
            {fiscal ? "Adquiriente" : "Cliente"}
          </p>
          {cliente.name && <p className="font-medium">{cliente.name}</p>}
          {cliente.identificacion && (
            <div className="flex justify-between gap-2">
              <span className="text-muted-foreground">Identificación</span>
              <span className="text-right">{cliente.identificacion}</span>
            </div>
          )}
          {cliente.phone && (
            <div className="flex justify-between">
              <span className="text-muted-foreground">Teléfono</span>
              <span>{cliente.phone}</span>
            </div>
          )}
        </>
      )}

      <Dashed />

      {/* Líneas */}
      <ul className="flex flex-col gap-1.5">
        {sale.lines.map((l, i) => {
          const disc = l.discountAmount ?? 0
          const net = l.lineTotal - disc
          return (
            <li key={i} className="leading-tight">
              <div className="flex justify-between gap-2">
                <span className="min-w-0 flex-1 truncate">{l.name}</span>
                <span className="tabular-nums">{money(net)}</span>
              </div>
              <div className="text-[11px] text-muted-foreground">
                {/* §4.5: con documento fiscal, cada artículo lleva su código. */}
                {fiscal && l.sku ? `${l.sku} · ` : ""}
                {qty(l.qty)} {l.unit} × {money(l.unitPrice)}
              </div>
              {disc > 0 && (
                <div className="text-[11px] text-muted-foreground">
                  Desc. {l.discountName ?? ""} −{money(disc)}
                </div>
              )}
            </li>
          )
        })}
      </ul>

      <Dashed />

      {/* Totales */}
      <div className="flex flex-col gap-1">
        {(sale.discountTotal > 0 || sale.taxTotal > 0 || (sale.bagTaxTotal ?? 0) > 0 || sale.contingencia || sale.practica) && (
          <Row label="Subtotal" value={money(sale.subtotal)} muted />
        )}
        {sale.discountTotal > 0 && (
          <Row
            label={
              sale.discount?.type === "percent"
                ? `Descuento (${sale.discount.value}%)`
                : "Descuento"
            }
            value={`−${money(sale.discountTotal)}`}
            muted
          />
        )}
        {fiscal?.impuestos ? (
          // §4.6: discriminados por tributo y tarifa, como van en el documento.
          fiscal.impuestos.map((t) => (
            <Row key={t.etiqueta} label={t.etiqueta} value={money(t.valor)} muted />
          ))
        ) : (
          <>
            {sale.contingencia || sale.practica ? (
              <Row label="Impuestos" value="Incluidos" muted />
            ) : (
              sale.taxTotal > 0 && (
                <Row label="Impuestos" value={money(sale.taxTotal)} muted />
              )
            )}
            {(sale.bagTaxTotal ?? 0) > 0 && (
              <Row label="INC bolsas" value={money(sale.bagTaxTotal ?? 0)} muted />
            )}
          </>
        )}
        <div className="flex justify-between text-sm font-semibold">
          <span>TOTAL</span>
          <span className="tabular-nums">{money(sale.total)}</span>
        </div>
        {(sale.tip ?? 0) > 0 && (
          <>
            <Row label={ETIQUETA_PROPINA} value={money(sale.tip ?? 0)} muted />
            <div className="flex justify-between text-sm font-semibold">
              <span>TOTAL A PAGAR</span>
              <span className="tabular-nums">
                {money(sale.total + (sale.tip ?? 0))}
              </span>
            </div>
          </>
        )}
      </div>

      <Dashed />

      {/* Pago */}
      <div className="flex flex-col gap-1">
        {sale.payments && sale.payments.length > 1 ? (
          // Cobro mixto (ítem 6.9): cuánto cubrió cada medio.
          sale.payments.map((p) => (
            <Row
              key={p.method}
              label={`Pago ${PAYMENT_METHOD_LABELS[p.method].toLowerCase()}`}
              value={money(p.amount)}
            />
          ))
        ) : (
          <Row label="Pago" value={PAYMENT_METHOD_LABELS[payment.method]} />
        )}
        {payment.received !== undefined && (
          <Row label="Recibido" value={money(payment.received)} muted />
        )}
        {payment.change !== undefined && payment.change > 0 && (
          <Row label="Devuelta" value={money(payment.change)} muted />
        )}
      </div>

      <Dashed />

      {fiscal && (
        <>
          <div className="flex flex-col items-center gap-2 text-center">
            {fiscal.cude && (
              <div className="w-full">
                <p className="font-semibold">
                  {fiscal.tipo === "pos" ? "CUDE" : "CUFE"}
                </p>
                <p className="break-all text-muted-foreground">{fiscal.cude}</p>
              </div>
            )}
            {fiscal.qr && (
              <QrDocumento
                contenido={fiscal.qr}
                etiqueta={`Código QR de consulta en la DIAN del documento ${fiscal.fullNumber}`}
              />
            )}
            {fiscal.contingencia && (
              <p className="font-medium">{LEYENDA_CONTINGENCIA_DIAN}</p>
            )}
            {lineaFabricante(fiscal.fabricante) && (
              <p className="text-muted-foreground">
                {lineaFabricante(fiscal.fabricante)}
              </p>
            )}
          </div>
          <Dashed />
        </>
      )}

      {sede?.legalNote && (
        <p className="mb-2 text-center text-[11px] leading-snug text-muted-foreground">
          {sede.legalNote}
        </p>
      )}
      {sale.contingencia && (
        <p className="text-center text-muted-foreground">{LEYENDA_CONTINGENCIA}</p>
      )}
      {sale.practica && (
        <p className="text-center font-semibold">{LEYENDA_PRACTICA}</p>
      )}
      <p className="text-center text-muted-foreground">¡Gracias por su compra!</p>
    </div>
  )
}

function Row({
  label,
  value,
  muted,
}: {
  label: string
  value: string
  muted?: boolean
}) {
  return (
    <div className="flex justify-between">
      <span className={muted ? "text-muted-foreground" : ""}>{label}</span>
      <span className={cn("tabular-nums", muted && "text-muted-foreground")}>
        {value}
      </span>
    </div>
  )
}

function Dashed() {
  return <div className="my-3 border-t border-dashed border-border" />
}
