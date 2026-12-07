import { describe, expect, it } from "vitest"

import { PLANS } from "@/lib/site"
import type { BusinessPlan } from "@/lib/api"
import {
  PASOS,
  estadoVisible,
  mejoraPara,
  pasosPara,
  progreso,
} from "./implementacion"

const PRECIOS = Object.fromEntries(
  PLANS.map((p) => [p.id, p.price ?? 0]),
) as Record<BusinessPlan, number>

describe("mejoraPara", () => {
  it("con Punto, compras pide Negocio y cuesta la diferencia", () => {
    expect(mejoraPara("purchasing", "punto", PRECIOS)).toEqual({
      plan: "negocio",
      diferencia: 70_000,
    })
  })

  it("si el plan ya lo trae, no ofrece nada", () => {
    expect(mejoraPara("purchasing", "negocio", PRECIOS)).toBeNull()
    expect(mejoraPara("einvoicing", "punto", PRECIOS)).toBeNull()
  })

  it("la nómina ofrece también el complemento, más barato que subir de plan", () => {
    const m = mejoraPara("payroll", "negocio", PRECIOS)
    expect(m?.plan).toBe("control")
    expect(m?.diferencia).toBe(110_000)
    expect(m?.complemento?.precio).toBe(34_900)
  })

  it("sin plan conocido (token viejo) no ofrece nada", () => {
    expect(mejoraPara("multi_sede", undefined, PRECIOS)).toBeNull()
  })
})

describe("progreso", () => {
  const pasos = pasosPara("restaurante")

  it("empieza en el primer paso con todo el tiempo por delante", () => {
    const p = progreso(pasos, {}, {})
    expect(p.siguiente).toBe("negocio")
    expect(p.hechos).toBe(0)
    expect(p.total).toBe(PASOS.length - 1)
    expect(p.minutosRestantes).toBeGreaterThanOrEqual(30)
    expect(p.minutosRestantes).toBeLessThanOrEqual(90)
  })

  it("lo que ya está en los datos cuenta como hecho sin pulsar Listo", () => {
    const p = progreso(pasos, {}, { negocio: true, insumos: true })
    expect(p.hechos).toBe(2)
    expect(p.siguiente).toBe("sedes")
  })

  it("lo omitido no cuenta ni en el total ni en el tiempo", () => {
    const sinOmitir = progreso(pasos, {}, {})
    const p = progreso(pasos, { produccion: "omitido" }, {})
    expect(p.total).toBe(sinOmitir.total - 1)
    expect(p.minutosRestantes).toBe(sinOmitir.minutosRestantes - 10)
  })

  it("lo que el plan no trae no suma al tiempo, pero la ruta pasa por ahí una vez", () => {
    const fuera = new Set(["proveedores", "nomina", "plata", "sedes"] as const)
    const completo = progreso(pasos, {}, {})
    const p = progreso(pasos, {}, { negocio: true, equipo: true, insumos: true }, fuera)
    expect(p.total).toBe(completo.total - 4)
    expect(p.minutosRestantes).toBe(completo.minutosRestantes - (5 + 5 + 15) - (3 + 5 + 10 + 5))
    // Las sedes no frenan a un negocio de un local: la oferta que sí sale es
    // la de proveedores.
    expect(p.siguiente).toBe("proveedores")
  })

  it("lo dejado para después se salta, y al final queda el cierre", () => {
    const estados = Object.fromEntries(
      pasos.filter((x) => x.id !== "listo").map((x) => [x.id, "despues"]),
    )
    expect(progreso(pasos, estados, {}).siguiente).toBe("listo")
  })

  it("omitir manda sobre los datos: quien dijo que no lo usa no lo ve hecho", () => {
    expect(estadoVisible("produccion", { produccion: "omitido" }, { produccion: true })).toBe(
      "omitido",
    )
    expect(estadoVisible("produccion", { produccion: "despues" }, { produccion: true })).toBe(
      "hecho",
    )
  })
})
