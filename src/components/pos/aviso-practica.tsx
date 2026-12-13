import { GraduationCap } from "lucide-react"
import { Button } from "@/components/ui/button"

/**
 * Franja fija de la venta de práctica. Tiene que estar a la vista todo el
 * tiempo: si alguien se distrae y cree que está cobrando de verdad, el cliente
 * se va sin venta registrada.
 */
export function AvisoPractica({ onTerminar }: { onTerminar: () => void }) {
  return (
    <div
      role="status"
      className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-primary/30 bg-primary/5 px-4 py-3"
    >
      <GraduationCap className="size-5 shrink-0 text-primary" aria-hidden />
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-semibold text-foreground">
          Venta de práctica: nada de esto se guarda
        </p>
        <p className="text-muted-foreground">
          Agrega productos y cobra como siempre. No descuenta inventario, no
          entra a la caja ni a la contabilidad y no va a la DIAN.
        </p>
      </div>
      <Button variant="outline" size="sm" onClick={onTerminar}>
        Terminar la práctica
      </Button>
    </div>
  )
}
