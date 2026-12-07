"use client"

import * as React from "react"
import { Loader2, Plus, Trash2 } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { NativeSelect } from "@/components/ui/field"
import { QuantityInput } from "@/components/ui/money-input"
import { useConfirm } from "@/components/ui/confirm-dialog"
import {
  createNombreProveedor,
  deleteNombreProveedor,
  listNombresProveedor,
  updateNombreProveedor,
  type NombreProveedor,
} from "@/lib/erp/api-invoice-scans"
import { describirContenido } from "@/lib/erp/purchase-unit"
import type { Supplier } from "@/lib/erp/api-suppliers"
import { errorMessage } from "@/components/inventario/helpers"

/**
 * Cómo llama cada proveedor a este insumo.
 *
 * El insumo se llama como lo dice la cocina ("Azúcar morena"); el proveedor lo
 * factura como "AZUCAR IMPERIAL MORENA 2.5KG". Esta lista es el puente: con
 * ella la factura por foto reconoce el renglón sola y sabe cuánto trae cada
 * bolsa. Antes solo se aprendía al aplicar una factura y un cruce mal hecho no
 * se podía deshacer desde ninguna parte.
 *
 * Guarda al instante, aparte del botón de la ficha: es otra cosa que la ficha
 * (no cambia el insumo) y obligar a guardar la ficha para borrar un nombre mal
 * aprendido solo confundía.
 */
export function NombresProveedor({
  productId,
  unidadConsumo,
  suppliers,
}: {
  productId: string
  unidadConsumo: string
  suppliers: Supplier[]
}) {
  const confirm = useConfirm()
  const [nombres, setNombres] = React.useState<NombreProveedor[] | null>(null)
  const [agregando, setAgregando] = React.useState(false)
  const [supplierId, setSupplierId] = React.useState("")
  const [texto, setTexto] = React.useState("")
  const [contenido, setContenido] = React.useState<number | null>(null)
  const [guardando, setGuardando] = React.useState(false)
  /** Último contenido guardado de cada nombre, para guardar solo si cambió. */
  const guardados = React.useRef(new Map<string, number | null>())

  const cargar = React.useCallback(async () => {
    try {
      const lista = await listNombresProveedor({ productId })
      guardados.current = new Map(lista.map((n) => [n.id, n.contenido]))
      setNombres(lista)
    } catch (err) {
      setNombres([])
      toast.error(errorMessage(err))
    }
  }, [productId])

  React.useEffect(() => {
    let vivo = true
    listNombresProveedor({ productId })
      .then((lista) => {
        if (!vivo) return
        guardados.current = new Map(lista.map((n) => [n.id, n.contenido]))
        setNombres(lista)
      })
      .catch((err) => {
        if (!vivo) return
        setNombres([])
        toast.error(errorMessage(err))
      })
    return () => {
      vivo = false
    }
  }, [productId])

  async function agregar() {
    if (!supplierId || !texto.trim()) return
    setGuardando(true)
    try {
      await createNombreProveedor({
        supplierId,
        texto: texto.trim(),
        productId,
        contenido: contenido && contenido > 0 ? contenido : undefined,
      })
      setTexto("")
      setContenido(null)
      setAgregando(false)
      await cargar()
      toast.success("Nombre guardado. La próxima factura de ese proveedor lo reconoce sola.")
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setGuardando(false)
    }
  }

  async function guardarContenido(n: NombreProveedor) {
    const nuevo = n.contenido && n.contenido > 0 ? n.contenido : null
    if (nuevo === (guardados.current.get(n.id) ?? null)) return
    try {
      await updateNombreProveedor(n.id, { contenido: nuevo })
      guardados.current.set(n.id, nuevo)
      toast.success("Tamaño guardado.")
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  async function borrar(n: NombreProveedor) {
    const ok = await confirm({
      title: `¿Quitar "${n.texto}"?`,
      description: `La próxima factura de ${n.supplierName} con ese nombre ya no se enlazará sola a este insumo: tocará elegirlo a mano.`,
      confirmLabel: "Quitar",
      destructive: true,
    })
    if (!ok) return
    try {
      await deleteNombreProveedor(n.id)
      setNombres((xs) => xs?.filter((x) => x.id !== n.id) ?? xs)
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  const opciones = suppliers.map((s) => ({ value: s._id, label: s.name }))

  return (
    <div className="flex flex-col gap-2.5">
      <div>
        <p className="text-[0.8125rem] font-semibold text-foreground">
          Cómo lo llama cada proveedor
        </p>
        <p className="text-xs text-muted-foreground">
          Si en la factura llega con otro nombre, escríbelo aquí tal cual. El
          insumo sigue con su nombre y las recetas no cambian.
        </p>
      </div>

      {nombres === null ? (
        <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Cargando" />
      ) : nombres.length === 0 && !agregando ? (
        <p className="text-xs text-muted-foreground">
          Todavía ninguno. Se agregan solos al subir facturas por foto, o
          escríbelos ahora.
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-md border border-border">
          {nombres.map((n) => (
            <li key={n.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[0.8125rem] font-medium text-foreground">
                  {n.texto}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {n.supplierName}
                  {n.veces > 0 && ` · en ${n.veces} ${n.veces === 1 ? "factura" : "facturas"}`}
                </span>
              </span>
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                trae
                <QuantityInput
                  value={n.contenido}
                  onValueChange={(v) => {
                    setNombres((xs) => xs?.map((x) => (x.id === n.id ? { ...x, contenido: v } : x)) ?? xs)
                  }}
                  onBlur={() => void guardarContenido(n)}
                  placeholder="—"
                  className="h-7 w-24"
                  sufijo={unidadConsumo}
                  aria-label={`Cuánto trae una unidad de ${n.texto}`}
                />
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-7"
                onClick={() => void borrar(n)}
                aria-label={`Quitar ${n.texto}`}
              >
                <Trash2 className="size-4" />
              </Button>
            </li>
          ))}
        </ul>
      )}

      {agregando ? (
        <div className="flex flex-col gap-2 rounded-md border border-border p-3">
          <NativeSelect
            value={supplierId}
            onChange={setSupplierId}
            options={opciones}
            placeholder={suppliers.length ? "Proveedor" : "Primero crea el proveedor"}
            aria-label="Proveedor"
          />
          <Input
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder="Como viene en la factura: AZUCAR IMPERIAL MORENA 2.5KG"
            aria-label="Nombre en la factura"
          />
          <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            Cada una trae
            <QuantityInput
              value={contenido}
              onValueChange={setContenido}
              placeholder="Opcional"
              className="h-8 w-28"
              sufijo={unidadConsumo}
              aria-label="Cuánto trae una unidad"
            />
            {contenido && contenido > 0 && (
              <span>= {describirContenido(contenido, unidadConsumo)}</span>
            )}
          </span>
          <div className="flex gap-2">
            <Button
              type="button"
              size="sm"
              onClick={() => void agregar()}
              disabled={guardando || !supplierId || !texto.trim()}
            >
              {guardando && <Loader2 className="size-4 animate-spin" />}
              Guardar nombre
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setAgregando(false)}>
              Cancelar
            </Button>
          </div>
        </div>
      ) : (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-start"
          onClick={() => setAgregando(true)}
        >
          <Plus className="size-4" />
          Agregar nombre del proveedor
        </Button>
      )}
    </div>
  )
}
