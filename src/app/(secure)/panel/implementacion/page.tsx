"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Check, ChevronRight, Clock, Minus, CornerDownRight } from "lucide-react"

import { useAuth } from "@/lib/auth-context"
import { useOnboarding } from "@/lib/onboarding/onboarding-context"
import {
  NOMBRE_PLAN,
  estadoVisible,
  mejoraPara,
  pasosPara,
  progreso,
  type EstadoPaso,
  type PasoId,
  type PasoImplementacion,
} from "@/lib/onboarding/implementacion"
import { comprobarPasos, type Comprobacion } from "@/lib/onboarding/implementacion-datos"
import { PLANS } from "@/lib/site"
import type { BusinessPlan } from "@/lib/api"
import { PageHeader } from "@/components/erp/page-header"
import { Button } from "@/components/ui/button"
import { cn, formatCOP } from "@/lib/utils"

const PRECIOS = Object.fromEntries(PLANS.map((p) => [p.id, p.price ?? 0])) as Record<
  BusinessPlan,
  number
>

const ETIQUETA: Record<EstadoPaso, string> = {
  hecho: "Hecho",
  despues: "Después",
  omitido: "No lo uso",
}

/**
 * Implementación guiada: de cero a "ya puedo vender" en un orden fijo.
 *
 * Cada paso dice qué es, por qué importa y qué dejar lleno, y manda a la
 * pantalla donde se llena. Se llena allá —y no en un formulario copiado aquí—
 * para que lo aprendido sirva al día siguiente: es la misma pantalla que la
 * persona va a usar siempre. Para que no se pierda, mientras está fuera el
 * panel le muestra arriba el camino de vuelta (`RutaImplementacionBarra`).
 */
export default function ImplementacionPage() {
  const { plan, hasFeature, hasPermission, tipoNegocio } = useAuth()
  const { ready, implementacion, marcarPaso, rutaPaso, setRutaPaso } = useOnboarding()
  const router = useRouter()

  const pasos = React.useMemo(() => pasosPara(tipoNegocio), [tipoNegocio])
  const [datos, setDatos] = React.useState<Partial<Record<PasoId, Comprobacion>>>({})

  // Se comprueba cada vez que se abre la ruta: quien vuelve de cargar sus
  // insumos ve el paso marcado sin tener que pulsar nada.
  React.useEffect(() => {
    let vivo = true
    comprobarPasos(
      pasos.filter((p) => !p.feature || hasFeature(p.feature)).map((p) => p.id),
      (id, c) => {
        if (vivo) setDatos((d) => ({ ...d, [id]: c }))
      },
    )
    return () => {
      vivo = false
    }
  }, [pasos, hasFeature])

  const conDatos = React.useMemo(
    () =>
      Object.fromEntries(
        Object.entries(datos).map(([id, c]) => [id, Boolean(c?.hecho)]),
      ) as Partial<Record<PasoId, boolean>>,
    [datos],
  )
  const fueraDePlan = React.useMemo(
    () => new Set(pasos.filter((p) => p.feature && !hasFeature(p.feature)).map((p) => p.id)),
    [pasos, hasFeature],
  )
  const avance = progreso(pasos, implementacion, conDatos, fueraDePlan)

  // Paso abierto: el elegido a mano; si no, el que se salió a llenar; si no,
  // el siguiente por hacer.
  const [elegido, setElegido] = React.useState<PasoId | null>(null)
  const actualId = elegido ?? rutaPaso ?? avance.siguiente
  const indice = Math.max(0, pasos.findIndex((p) => p.id === actualId))
  const actual = pasos[indice]

  const decidir = (estado: EstadoPaso) => {
    marcarPaso(actual.id, estado)
    setRutaPaso(null)
    // El siguiente se calcula con la decisión ya puesta.
    const siguiente = progreso(
      pasos,
      { ...implementacion, [actual.id]: estado },
      conDatos,
      fueraDePlan,
    ).siguiente
    setElegido(siguiente)
    window.scrollTo({ top: 0, behavior: "smooth" })
  }

  const salirALlenar = (href: string) => {
    setRutaPaso(actual.id)
    router.push(href)
  }

  if (!hasPermission("sede.manage") && !hasPermission("users.manage")) {
    return (
      <div className="max-w-xl">
        <PageHeader title="Implementación" />
        <p className="text-[15px] text-muted-foreground">
          La implementación la hace el dueño o el administrador del negocio. Si
          necesitas cambiar algo de la configuración, pídeselo a esa persona.
        </p>
      </div>
    )
  }

  const pct = avance.total ? Math.round((avance.hechos / avance.total) * 100) : 0

  return (
    <div>
      <PageHeader
        title="Implementación"
        description="La ruta para dejar tu negocio listo para vender. Lo que ya está cargado se marca solo; lo que dejes para después queda en tu Inicio."
      />

      {/* Avance: una sola línea, sin tarjeta. */}
      <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <div className="h-1.5 w-48 overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-primary transition-[width] duration-500"
            style={{ width: `${pct}%` }}
          />
        </div>
        <span className="tnum text-foreground">
          {avance.hechos} de {avance.total} pasos
        </span>
        {avance.minutosRestantes > 0 && (
          <span className="inline-flex items-center gap-1.5 text-muted-foreground">
            <Clock className="size-3.5" />
            Faltan unos {avance.minutosRestantes} minutos
          </span>
        )}
      </div>

      <div className="grid gap-8 lg:grid-cols-[260px_minmax(0,1fr)]">
        {/* Lista de pasos. En el celular va DEBAJO del paso abierto: arriba,
            los doce renglones empujaban el paso fuera de la pantalla. */}
        <nav aria-label="Pasos de la implementación" className="order-2 lg:order-1">
          <ol className="flex flex-col border-l border-border">
            {pasos.map((p, i) => {
              const estado = estadoVisible(p.id, implementacion, conDatos)
              const fueraDePlan = Boolean(p.feature && !hasFeature(p.feature))
              const activo = p.id === actual.id
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setElegido(p.id)
                      window.scrollTo({ top: 0, behavior: "smooth" })
                    }}
                    aria-current={activo ? "step" : undefined}
                    className={cn(
                      "-ml-px flex w-full items-center gap-3 border-l-2 py-2 pr-2 pl-3 text-left text-sm transition-colors",
                      activo
                        ? "border-primary font-medium text-foreground"
                        : "border-transparent text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <span className="tnum w-5 shrink-0 text-xs">{i + 1}</span>
                    <span
                      className={cn(
                        "min-w-0 flex-1 truncate",
                        estado === "omitido" && "line-through",
                      )}
                    >
                      {p.titulo}
                    </span>
                    {estado === "hecho" ? (
                      <Check className="size-4 shrink-0 text-success-ink" aria-label="Hecho" />
                    ) : estado === "omitido" ? (
                      <Minus className="size-4 shrink-0" aria-label="No lo uso" />
                    ) : estado === "despues" ? (
                      <span className="shrink-0 text-xs">después</span>
                    ) : fueraDePlan ? (
                      <span className="shrink-0 text-xs">otro plan</span>
                    ) : null}
                  </button>
                </li>
              )
            })}
          </ol>
        </nav>

        {/* Paso abierto */}
        <section aria-labelledby="paso-titulo" className="order-1 max-w-2xl lg:order-2">
          {actual.id === "listo" ? (
            <Resumen
              pasos={pasos}
              estados={implementacion}
              conDatos={conDatos}
              abrir={setElegido}
              terminar={() => {
                setRutaPaso(null)
                router.push("/pos")
              }}
            />
          ) : (
            <Paso
              paso={actual}
              numero={indice + 1}
              total={pasos.length}
              estado={estadoVisible(actual.id, implementacion, conDatos)}
              comprobacion={datos[actual.id]}
              tienePlan={!actual.feature || hasFeature(actual.feature)}
              planActual={plan}
              puede={!actual.permisos || actual.permisos.some((x) => hasPermission(x))}
              giro={tipoNegocio}
              listo={ready}
              salirALlenar={salirALlenar}
              decidir={decidir}
              reabrir={() => marcarPaso(actual.id, null)}
            />
          )}
        </section>
      </div>
    </div>
  )
}

function Paso({
  paso,
  numero,
  total,
  estado,
  comprobacion,
  tienePlan,
  planActual,
  puede,
  giro,
  listo,
  salirALlenar,
  decidir,
  reabrir,
}: {
  paso: PasoImplementacion
  numero: number
  total: number
  estado: EstadoPaso | undefined
  comprobacion: Comprobacion | undefined
  tienePlan: boolean
  planActual: BusinessPlan | undefined
  puede: boolean
  giro: "restaurante" | "retail" | undefined
  listo: boolean
  salirALlenar: (href: string) => void
  decidir: (estado: EstadoPaso) => void
  reabrir: () => void
}) {
  const mejora = !tienePlan && paso.feature ? mejoraPara(paso.feature, planActual, PRECIOS) : null
  const enlaces = paso.enlaces
    .filter((e) => !e.giro || !giro || e.giro === giro)
    .map((e, i) => (i === 0 && comprobacion?.href ? { ...e, href: comprobacion.href } : e))

  return (
    <article>
      <p className="text-xs text-muted-foreground">
        Paso {numero} de {total} · unos {paso.minutos} minutos
        {estado && <> · {ETIQUETA[estado]}</>}
      </p>
      <h2
        id="paso-titulo"
        className="mt-1 text-xl leading-tight font-semibold tracking-[-0.01em] text-foreground"
      >
        {paso.titulo}
      </h2>
      <p className="mt-3 text-[15px] leading-relaxed text-foreground">{paso.queEs}</p>

      <h3 className="mt-6 text-sm font-semibold text-foreground">Por qué importa</h3>
      <p className="mt-1 text-[15px] leading-relaxed text-muted-foreground">{paso.porQue}</p>

      {paso.id === "insumos" && <InsumoVsProveedor />}

      {tienePlan ? (
        <>
          {paso.queLlenar.length > 0 && (
            <>
              <h3 className="mt-6 text-sm font-semibold text-foreground">Qué dejar lleno</h3>
              <ol className="mt-2 flex flex-col gap-1.5 text-[15px] text-foreground">
                {paso.queLlenar.map((q, i) => (
                  <li key={q} className="flex gap-2.5">
                    <span className="tnum w-4 shrink-0 text-muted-foreground">{i + 1}.</span>
                    <span>{q}</span>
                  </li>
                ))}
              </ol>
            </>
          )}

          {comprobacion?.detalle && (
            <p
              className={cn(
                "mt-5 flex items-center gap-2 text-sm",
                comprobacion.hecho ? "text-success-ink" : "text-warning-ink",
              )}
            >
              {comprobacion.hecho ? <Check className="size-4" /> : <CornerDownRight className="size-4" />}
              {comprobacion.detalle}
            </p>
          )}

          {!puede && (
            <p className="mt-5 text-sm text-muted-foreground">
              Tu usuario no tiene permiso para este paso. Pídeselo al dueño o déjalo para después.
            </p>
          )}

          {puede && enlaces.length > 0 && (
            <div className="mt-6 flex flex-wrap gap-2">
              {enlaces.map((e, i) => (
                <Button
                  key={e.href}
                  variant={i === 0 ? "default" : "outline"}
                  className="gap-1.5"
                  onClick={() => salirALlenar(e.href)}
                >
                  {e.texto}
                  <ChevronRight className="size-4" />
                </Button>
              ))}
            </div>
          )}
          {puede && enlaces.length > 0 && (
            <p className="mt-2 text-xs text-muted-foreground">
              Se abre la pantalla de siempre. Arriba vas a ver cómo volver aquí.
            </p>
          )}

          <div className="mt-8 flex flex-wrap items-center gap-2 border-t border-border pt-5">
            {estado === "hecho" || estado === "omitido" ? (
              <>
                <Button onClick={() => decidir(estado)} disabled={!listo}>
                  Seguir con el siguiente
                </Button>
                {estado === "omitido" && (
                  <Button variant="ghost" onClick={reabrir}>
                    Sí lo uso
                  </Button>
                )}
              </>
            ) : (
              <>
                <Button onClick={() => decidir("hecho")} disabled={!listo}>
                  Listo, sigamos
                </Button>
                <Button variant="outline" onClick={() => decidir("despues")} disabled={!listo}>
                  Lo hago después
                </Button>
                <Button variant="ghost" onClick={() => decidir("omitido")} disabled={!listo}>
                  No lo uso
                </Button>
              </>
            )}
          </div>
        </>
      ) : (
        <div className="mt-6 border-t border-border pt-5">
          <h3 className="text-sm font-semibold text-foreground">
            {planActual
              ? `Tu plan ${NOMBRE_PLAN[planActual]} no trae este paso`
              : "Tu plan no trae este paso"}
          </h3>
          {paso.conElPlan && (
            <p className="mt-1 text-[15px] leading-relaxed text-muted-foreground">
              {paso.conElPlan}
            </p>
          )}
          {mejora && (
            <p className="mt-3 text-[15px] text-foreground">
              Con el plan {NOMBRE_PLAN[mejora.plan]} son{" "}
              <span className="tnum font-medium">{formatCOP(mejora.diferencia)}</span> más al mes
              {mejora.complemento && (
                <>
                  ; o solo el {mejora.complemento.nombre}, por{" "}
                  <span className="tnum font-medium">{formatCOP(mejora.complemento.precio)}</span> al
                  mes
                </>
              )}
              .
            </p>
          )}
          <div className="mt-5 flex flex-wrap gap-2">
            <Button variant="outline" render={<Link href="/panel/config/plan" />}>
              {mejora ? `Ver el plan ${NOMBRE_PLAN[mejora.plan]}` : "Ver los planes"}
            </Button>
            <Button onClick={() => decidir("omitido")} disabled={!listo}>
              Seguir sin esto
            </Button>
          </div>
        </div>
      )}
    </article>
  )
}

/**
 * La diferencia que más confunde al cargar: el nombre de cocina contra el de
 * la factura. Se explica justo antes de cargar insumos, que es cuando se toma
 * la decisión equivocada de bautizar el insumo como lo factura el proveedor.
 */
function InsumoVsProveedor() {
  return (
    <>
      <h3 className="mt-6 text-sm font-semibold text-foreground">
        Tu nombre y el nombre del proveedor
      </h3>
      <dl className="mt-2 grid grid-cols-[minmax(0,10rem)_minmax(0,1fr)] gap-x-4 gap-y-2 text-[15px]">
        <dt className="text-muted-foreground">Tu insumo</dt>
        <dd className="text-foreground">Azúcar morena, en gramos. Las recetas usan este.</dd>
        <dt className="text-muted-foreground">Proveedor A</dt>
        <dd className="text-foreground">«AZUCAR IMPERIAL MORENA 2.5KG»: cada bolsa trae 2.500 g.</dd>
        <dt className="text-muted-foreground">Proveedor B</dt>
        <dd className="text-foreground">«AZ. MORENA BOLSA X 1000»: cada bolsa trae 1.000 g.</dd>
      </dl>
      <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
        No le cambies el nombre a tu insumo para que se parezca a la factura. El nombre del
        proveedor se pega solo la primera vez que subes su factura, o lo escribes en la ficha
        del insumo, en «Cómo te llega del proveedor». Si un día te mandan crema de leche en vez
        de mantequilla, eso no es otro nombre: es otro insumo, y se carga aparte.
      </p>
    </>
  )
}

function Resumen({
  pasos,
  estados,
  conDatos,
  abrir,
  terminar,
}: {
  pasos: PasoImplementacion[]
  estados: Partial<Record<PasoId, EstadoPaso>>
  conDatos: Partial<Record<PasoId, boolean>>
  abrir: (id: PasoId) => void
  terminar: () => void
}) {
  const grupos: { titulo: string; estado: EstadoPaso | undefined }[] = [
    { titulo: "Quedó hecho", estado: "hecho" },
    { titulo: "Lo dejaste para después", estado: "despues" },
    { titulo: "Sin hacer", estado: undefined },
    { titulo: "No lo usas", estado: "omitido" },
  ]
  const cuerpo = pasos.filter((p) => p.id !== "listo")
  const pendientes = cuerpo.filter((p) => {
    const e = estadoVisible(p.id, estados, conDatos)
    return e === "despues" || e === undefined
  }).length

  return (
    <article>
      <h2 id="paso-titulo" className="text-xl leading-tight font-semibold text-foreground">
        {pendientes === 0 ? "Tu negocio está listo para vender" : "Ya puedes vender"}
      </h2>
      <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
        {pendientes === 0
          ? "Todo lo que usas quedó cargado. Abre la caja y haz la primera venta del día."
          : `Te quedan ${pendientes} ${pendientes === 1 ? "paso" : "pasos"} por terminar. No impiden vender; quedan en tu Inicio para cuando tengas tiempo.`}
      </p>

      {grupos.map((g) => {
        const lista = cuerpo.filter((p) => estadoVisible(p.id, estados, conDatos) === g.estado)
        if (lista.length === 0) return null
        return (
          <div key={g.titulo} className="mt-6">
            <h3 className="text-sm font-semibold text-foreground">{g.titulo}</h3>
            <ul className="mt-1 divide-y divide-border">
              {lista.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => abrir(p.id)}
                    className="flex w-full items-center justify-between py-2 text-left text-[15px] text-foreground hover:text-primary"
                  >
                    {p.titulo}
                    <ChevronRight className="size-4 text-muted-foreground" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )
      })}

      <div className="mt-8 border-t border-border pt-5">
        <Button onClick={terminar}>Abrir la caja</Button>
      </div>
    </article>
  )
}
