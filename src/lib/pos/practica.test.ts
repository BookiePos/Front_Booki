import { describe, expect, it } from "vitest"
import { reciboEscpos } from "@/lib/impresion/recibo-escpos"
import { tituloTiquete } from "@/lib/pos/documento-fiscal"
import {
  NUMERO_PRACTICA,
  TITULO_PRACTICA,
  ventaDePractica,
  type CobroPractica,
} from "@/lib/pos/practica"

const base: CobroPractica = {
  lineas: [
    { productId: "p1", name: "Galleta", qty: 3, unitPrice: 4_000 },
    {
      productId: "p2",
      name: "Café",
      qty: 1,
      unitPrice: 5_000,
      discountAmount: 500,
      discountName: "Hora feliz",
    },
  ],
  aCobrar: 16_500,
  method: "cash",
  received: 20_000,
  cashierEmail: "caja@negocio.co",
  sede: { _id: "s1", code: "PRIN", name: "Principal" },
  ahora: new Date("2026-12-07T15:00:00Z"),
}

describe("ventaDePractica", () => {
  it("cuadra subtotal, descuento, total y devuelta con lo que mostró la caja", () => {
    const v = ventaDePractica(base)
    expect(v.practica).toBe(true)
    expect(v.saleNumber).toBe(NUMERO_PRACTICA)
    expect(v.subtotal).toBe(17_000)
    expect(v.discountTotal).toBe(500)
    expect(v.total).toBe(16_500)
    expect(v.payment).toEqual({ method: "cash", received: 20_000, change: 3_500 })
    expect(v.lines[1]).toMatchObject({ discountAmount: 500, discountName: "Hora feliz" })
    expect(v.lines[0].discountName).toBeUndefined()
  })

  it("las bolsas van dentro del total; la propina y el domicilio, encima", () => {
    const v = ventaDePractica({
      ...base,
      bagTaxTotal: 100,
      tip: 1_600,
      deliveryFee: 4_000,
      aCobrar: 16_500 + 100 + 1_600 + 4_000,
      received: 25_000,
    })
    expect(v.total).toBe(16_600)
    expect(v.tip).toBe(1_600)
    expect(v.deliveryFee).toBe(4_000)
    expect(v.payment.change).toBe(25_000 - 22_200)
  })

  it("sin efectivo no hay devuelta", () => {
    const v = ventaDePractica({ ...base, method: "card", received: undefined })
    expect(v.payment.change).toBeUndefined()
  })

  it("en el cobro mixto conserva el reparto", () => {
    const v = ventaDePractica({
      ...base,
      method: "cash",
      received: 10_000,
      payments: [
        { method: "cash", amount: 10_000 },
        { method: "transfer", amount: 6_500 },
      ],
    })
    expect(v.payments).toHaveLength(2)
    expect(v.payment.method).toBe("cash")
  })
})

describe("tiquete de práctica", () => {
  it("nunca se titula factura, aunque la venta pidiera documento", () => {
    const v = ventaDePractica(base)
    expect(tituloTiquete({ ...v, documentoFiscal: { solicitado: "pos_anonimo", estado: "emitido" } }, null)).toEqual(TITULO_PRACTICA)
  })

  it("el papel dice que no tiene validez y que nada quedó registrado", () => {
    const papel = new TextDecoder("latin1").decode(
      reciboEscpos(ventaDePractica(base), undefined, { ancho: 80 }),
    )
    expect(papel).toContain("VENTA DE PR")
    expect(papel).toContain("SIN VALIDEZ")
    expect(papel).toContain("contabilidad y no se envi")
    expect(papel).toContain("Incluidos")
  })
})
