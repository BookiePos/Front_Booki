/**
 * Comprueba contra los datos reales qué pasos de la implementación ya están
 * hechos. Cada comprobación es independiente y silenciosa: sin permiso o sin
 * red, el paso simplemente no se marca solo y la persona lo marca a mano.
 */
import { listInvitations, listUsers } from "@/lib/api-admin"
import { listProducts, listSedes } from "@/lib/erp/api-inventory"
import { listSuppliers } from "@/lib/erp/api-suppliers"
import { listBoms } from "@/lib/erp/api-production"
import { listCatalogProducts } from "@/lib/erp/api-catalog"
import { getSalesReport } from "@/lib/erp/api-reports"
import { listResolutions } from "@/lib/erp/api-einvoicing"
import { listEmployees } from "@/lib/erp/api-employees"
import { listAccounts } from "@/lib/erp/api-finance"
import { primeraSedeConDatosPendientes } from "@/lib/onboarding/registro-corto"
import type { PasoId } from "@/lib/onboarding/implementacion"

export interface Comprobacion {
  hecho: boolean
  /** Lo que ya hay, en una línea: "Tienes 12 insumos". */
  detalle?: string
  /** Lleva directo a lo que falta, en vez de a la lista general. */
  href?: string
}

type Comprobador = () => Promise<Comprobacion>

function contar(n: number, uno: string, varios: string): string {
  return n === 1 ? `Tienes 1 ${uno}.` : `Tienes ${n} ${varios}.`
}

function hoy(): string {
  return new Date().toLocaleDateString("en-CA")
}

function haceDias(n: number): string {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return d.toLocaleDateString("en-CA")
}

const COMPROBADORES: Partial<Record<PasoId, Comprobador>> = {
  negocio: async () => {
    const sedes = await listSedes()
    const pendiente = primeraSedeConDatosPendientes(sedes)
    return {
      hecho: sedes.length > 0 && !pendiente,
      detalle: pendiente
        ? `A «${pendiente.name}» le faltan datos fiscales.`
        : undefined,
      href: pendiente ? `/panel/sedes/${pendiente._id}` : undefined,
    }
  },
  sedes: async () => {
    const sedes = await listSedes()
    return {
      hecho: sedes.length > 1,
      detalle: contar(sedes.length, "sede", "sedes"),
    }
  },
  equipo: async () => {
    const [usuarios, invitaciones] = await Promise.all([
      listUsers(),
      listInvitations().catch(() => []),
    ])
    const pendientes = invitaciones.filter((i) => i.status === "pending").length
    return {
      // El dueño ya es un usuario: hace falta alguien más.
      hecho: usuarios.length > 1 || pendientes > 0,
      detalle:
        usuarios.length > 1
          ? contar(usuarios.length, "usuario", "usuarios")
          : pendientes > 0
            ? contar(pendientes, "invitación enviada", "invitaciones enviadas")
            : undefined,
    }
  },
  insumos: async () => {
    const n = (await listProducts()).length
    return { hecho: n > 0, detalle: n > 0 ? contar(n, "ítem en inventario", "ítems en inventario") : undefined }
  },
  proveedores: async () => {
    const n = (await listSuppliers()).length
    return { hecho: n > 0, detalle: n > 0 ? contar(n, "proveedor", "proveedores") : undefined }
  },
  produccion: async () => {
    const n = (await listBoms()).length
    return { hecho: n > 0, detalle: n > 0 ? contar(n, "receta de lote", "recetas de lote") : undefined }
  },
  productos: async () => {
    const n = (await listCatalogProducts()).length
    return { hecho: n > 0, detalle: n > 0 ? contar(n, "producto en caja", "productos en caja") : undefined }
  },
  cobro: async () => {
    const r = await getSalesReport({ from: haceDias(90), to: hoy() })
    // La venta de práctica no llega al servidor: la marca como hecha el propio
    // POS al terminarla (`marcarPaso`). Aquí cuenta la primera venta real.
    return {
      hecho: r.totalTickets > 0,
      detalle: r.totalTickets > 0 ? "Ya hiciste tu primera venta." : undefined,
    }
  },
  factura: async () => {
    const n = (await listResolutions()).length
    return { hecho: n > 0, detalle: n > 0 ? contar(n, "resolución registrada", "resoluciones registradas") : undefined }
  },
  nomina: async () => {
    const conSalario = (await listEmployees()).filter((e) => (e.salary ?? 0) > 0).length
    return {
      hecho: conSalario > 0,
      detalle: conSalario > 0 ? contar(conSalario, "persona con salario", "personas con salario") : undefined,
    }
  },
  plata: async () => {
    const n = (await listAccounts()).filter((a) => a.active).length
    return { hecho: n > 0, detalle: n > 0 ? contar(n, "cuenta registrada", "cuentas registradas") : undefined }
  },
}

/**
 * Corre las comprobaciones de los pasos pedidos y avisa de cada resultado en
 * cuanto llega, para que la lista se vaya marcando sin esperar a la más lenta.
 */
export function comprobarPasos(
  ids: PasoId[],
  alLlegar: (id: PasoId, c: Comprobacion) => void,
): void {
  for (const id of ids) {
    const comprobar = COMPROBADORES[id]
    if (!comprobar) continue
    comprobar()
      .then((c) => alLlegar(id, c))
      .catch(() => {
        /* sin permiso o sin red: se marca a mano */
      })
  }
}
