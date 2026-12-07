"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { ArrowLeft, X } from "lucide-react"

import { useAuth } from "@/lib/auth-context"
import { useOnboarding } from "@/lib/onboarding/onboarding-context"
import { pasosPara } from "@/lib/onboarding/implementacion"

/**
 * El camino de vuelta a la implementación guiada.
 *
 * Cada paso de la ruta manda a la pantalla de siempre (Inventario, Sedes…) a
 * llenar los datos. Sin esta franja, quien llegaba a Inventario desde la ruta
 * ya no sabía en qué paso iba ni cómo regresar: es justo el miedo que la ruta
 * quiere quitar. Se quita sola al volver y decidir el paso, o con la X.
 */
export function RutaImplementacionBarra() {
  const { rutaPaso, setRutaPaso } = useOnboarding()
  const { tipoNegocio } = useAuth()
  const pathname = usePathname()

  if (!rutaPaso || pathname === "/panel/implementacion") return null
  const pasos = pasosPara(tipoNegocio)
  const i = pasos.findIndex((p) => p.id === rutaPaso)
  if (i < 0) return null

  return (
    <div
      role="region"
      aria-label="Implementación guiada"
      className="mb-5 flex items-center gap-3 border-b border-border pb-3 text-sm"
    >
      <Link
        href="/panel/implementacion"
        className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline"
      >
        <ArrowLeft className="size-4" />
        Volver a la implementación
      </Link>
      <span className="min-w-0 flex-1 truncate text-muted-foreground">
        Paso {i + 1} de {pasos.length}: {pasos[i].titulo}
      </span>
      <button
        type="button"
        onClick={() => setRutaPaso(null)}
        aria-label="Quitar este aviso"
        className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
      >
        <X className="size-4" />
      </button>
    </div>
  )
}
