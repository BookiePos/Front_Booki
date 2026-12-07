"use client"

import * as React from "react"
import Link from "next/link"
import {
  Store,
  Boxes,
  ShoppingCart,
  UtensilsCrossed,
  Users,
  CheckCircle2,
  ChevronRight,
  X,
  PartyPopper,
  Compass,
  Route,
} from "lucide-react"
import type { LucideIcon } from "lucide-react"

import { useAuth } from "@/lib/auth-context"
import { useOnboarding } from "@/lib/onboarding/onboarding-context"
import { listProducts, listSedes } from "@/lib/erp/api-inventory"
import { primeraSedeConDatosPendientes } from "@/lib/onboarding/registro-corto"
import { getSalesReport } from "@/lib/erp/api-reports"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"

interface Step {
  id: string
  title: string
  body: string
  /** Destino del CTA. Se ignora si el paso define `action`. */
  href: string
  cta: string
  icon: LucideIcon
  /** Si se define, el CTA ejecuta esta acción en vez de navegar a `href`. */
  action?: () => void
  /** Recorrido guiado opcional, junto al enlace del CTA. */
  guide?: () => void
  /** Comprobación automática de "hecho" contra datos reales (opcional). */
  derive?: () => Promise<boolean>
}

function daysAgo(n: number): string {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return d.toLocaleDateString("en-CA")
}

export function OnboardingChecklist() {
  const { isRetail, isRestaurant, hasPermission } = useAuth()
  const {
    checklistHidden,
    hideChecklist,
    isStepCompleted,
    markStepCompleted,
    openGuide,
    startSedeGuide,
  } = useOnboarding()

  // Primera sede con datos fiscales pendientes: a ella lleva el paso «sede».
  const [sedePendiente, setSedePendiente] = React.useState<string | null>(null)

  const steps = React.useMemo<Step[]>(() => {
    const list: Step[] = []

    // Un solo paso para la sede y sus datos fiscales (ítem 6.5): el registro
    // ya no los pide. Solo lo ve quien puede editar sedes; enlaza a la primera
    // sede con datos pendientes. «Hecho» = todas las sedes tienen NIT,
    // responsabilidad fiscal, dirección y ciudad, que es lo que dice el texto.
    if (hasPermission("sede.manage")) {
      list.push({
        id: "sede",
        title: "Completa los datos de tu sede",
        body: "NIT, responsabilidad fiscal, dirección y ciudad. Con ellos los impuestos y los comprobantes salen bien.",
        href: "/panel/sedes",
        cta: "Completar",
        icon: Store,
        guide: startSedeGuide,
        derive: async () => {
          const sedes = await listSedes()
          const pendiente = primeraSedeConDatosPendientes(sedes)
          setSedePendiente(pendiente?._id ?? null)
          return sedes.length > 0 && !pendiente
        },
      })
    }

    list.push(
      {
        id: "productos",
        title: isRetail ? "Carga tus productos" : "Carga productos y recetas",
        body: isRetail
          ? "Da de alta tus productos con su código de barras para escanearlos."
          : "Registra tu inventario y arma las recetas que vende el POS.",
        href: isRetail ? "/panel/inventario" : "/panel/productos",
        cta: "Agregar",
        icon: Boxes,
        derive: async () => (await listProducts()).length > 0,
      },
      {
        id: "venta",
        title: "Abre caja y haz tu primera venta",
        body: "Abre el turno de caja y cobra desde el punto de venta.",
        href: "/pos",
        cta: "Ir al POS",
        icon: ShoppingCart,
        derive: async () => {
          if (!hasPermission("reports.view")) return false
          const report = await getSalesReport({
            from: daysAgo(90),
            to: new Date().toLocaleDateString("en-CA"),
          })
          // Tiquetes y no ingresos: `totalRevenue` va neto de devoluciones
          // (1.16 R3) y una venta devuelta entera no deshace «ya vendiste».
          return report.totalTickets > 0
        },
      },
    )

    if (isRestaurant) {
      list.push({
        id: "mesas",
        title: "Configura tus mesas",
        body: "Crea los salones y mesas para abrir comandas.",
        href: "/panel/restaurante",
        cta: "Configurar",
        icon: UtensilsCrossed,
      })
    }

    if (hasPermission("users.manage")) {
      list.push({
        id: "equipo",
        title: "Invita a tu equipo",
        body: "Crea usuarios y define qué puede hacer cada uno.",
        href: "/panel/config/usuarios",
        cta: "Invitar",
        icon: Users,
      })
    }

    return list
  }, [isRetail, isRestaurant, hasPermission, startSedeGuide])

  // Estado "hecho" derivado de datos (best-effort, no bloquea el render).
  const [derived, setDerived] = React.useState<Record<string, boolean>>({})

  React.useEffect(() => {
    if (checklistHidden) return
    let active = true
    for (const step of steps) {
      if (!step.derive) continue
      step
        .derive()
        .then((ok) => {
          if (active && ok) setDerived((d) => ({ ...d, [step.id]: true }))
        })
        .catch(() => {
          /* sin datos o sin permiso: se marca al hacer clic */
        })
    }
    return () => {
      active = false
    }
  }, [steps, checklistHidden])

  if (checklistHidden) return null

  const isDone = (step: Step) => derived[step.id] || isStepCompleted(step.id)
  const doneCount = steps.filter(isDone).length
  const total = steps.length
  const allDone = doneCount === total
  const pct = Math.round((doneCount / total) * 100)

  if (allDone) {
    return (
      <Card
        data-tour="checklist"
        className="mb-4 border-success/40 bg-success/5"
      >
        <CardContent className="flex items-center gap-3 py-4">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-success/15 text-success-ink">
            <PartyPopper className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-foreground">
              ¡Listo! Ya diste tus primeros pasos.
            </p>
            <p className="text-sm text-muted-foreground">
              Tu negocio está en marcha. Puedes reabrir la guía cuando quieras.
            </p>
          </div>
          <Button variant="ghost" size="sm" onClick={hideChecklist}>
            Ocultar
          </Button>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card data-tour="checklist" className="mb-7 gap-0 py-0">
      <CardContent className="flex flex-col gap-0 p-0">
        {/* Una franja y los pasos que faltan: los hechos ya no ocupan una
            tarjeta verde cada uno, solo cuentan en el progreso. */}
        <div className="flex items-center justify-between gap-3 border-b border-border/70 px-4 py-2.5">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <p className="text-sm font-semibold text-foreground">Primeros pasos</p>
            <div className="hidden h-1 w-32 overflow-hidden rounded-full bg-muted sm:block">
              <div
                className="h-full rounded-full bg-primary transition-[width] duration-500 ease-salida"
                style={{ width: `${pct}%` }}
              />
            </div>
            <span className="tnum shrink-0 text-[13px] text-muted-foreground">
              {doneCount} de {total}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {/* La ruta completa, para quien quiere dejarlo todo listo y no
                solo estos cinco pasos. */}
            {(hasPermission("sede.manage") || hasPermission("users.manage")) && (
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5"
                render={<Link href="/panel/implementacion" />}
              >
                <Route className="size-4" />
                Implementación paso a paso
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              className="gap-1.5"
              onClick={openGuide}
              title="Reabrir la guía"
            >
              <Compass className="size-4" />
              Guía
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Ocultar primeros pasos"
              onClick={hideChecklist}
            >
              <X />
            </Button>
          </div>
        </div>

        <ul className="flex flex-col divide-y divide-border/60">
          {steps.filter((s) => !isDone(s)).map((step) => {
            const done = isDone(step)
            return (
              <li key={step.id}>
                <div
                  className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-muted/50"
                >
                  <span
                    className={
                      done
                        ? "flex size-7 shrink-0 items-center justify-center text-success-ink [&_svg]:size-4"
                        : "flex size-7 shrink-0 items-center justify-center text-muted-foreground [&_svg]:size-4"
                    }
                  >
                    {done ? <CheckCircle2 /> : <step.icon />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p
                      className={`text-sm font-medium ${
                        done
                          ? "text-muted-foreground line-through"
                          : "text-foreground"
                      }`}
                    >
                      {step.title}
                    </p>
                    {!done && (
                      <p className="text-xs text-muted-foreground">
                        {step.body}
                      </p>
                    )}
                  </div>
                  {done ? (
                    <span className="shrink-0 text-xs font-medium text-success-ink">
                      Hecho
                    </span>
                  ) : step.action ? (
                    <Button
                      size="sm"
                      variant="outline"
                      className="shrink-0 gap-1"
                      onClick={() => {
                        markStepCompleted(step.id)
                        step.action?.()
                      }}
                    >
                      {step.cta}
                      <ChevronRight className="size-4" />
                    </Button>
                  ) : (
                    <div className="flex shrink-0 items-center gap-1">
                      {step.guide && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            markStepCompleted(step.id)
                            step.guide?.()
                          }}
                        >
                          Guía
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="outline"
                        className="shrink-0 gap-1"
                        render={
                        <Link
                          href={
                            step.id === "sede" && sedePendiente
                              ? `/panel/sedes/${sedePendiente}`
                              : step.href
                          }
                        />
                      }
                      onClick={() => markStepCompleted(step.id)}
                    >
                      {step.cta}
                        <ChevronRight className="size-4" />
                      </Button>
                    </div>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      </CardContent>
    </Card>
  )
}
