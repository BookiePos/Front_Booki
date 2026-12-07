/**
 * Implementación guiada (`/panel/implementacion`): la ruta de 30 a 60 minutos
 * que lleva a un negocio nuevo de cero a "ya puedo vender".
 *
 * Aquí vive solo lo puro: qué pasos hay, en qué orden, qué plan trae cada uno y
 * cuánto falta. La pantalla y la comprobación contra datos reales van aparte
 * para poder probar esto sin red.
 *
 * El orden es fijo a propósito: cada paso necesita el anterior. Sin insumos no
 * hay recetas; sin recetas el producto no sabe cuánto cuesta; sin productos no
 * hay venta de práctica.
 */
import { RUTA_PRACTICA } from "@/lib/pos/practica"

import type { BusinessPlan, PlanFeature } from "@/lib/api"

export type PasoId =
  | "negocio"
  | "sedes"
  | "equipo"
  | "insumos"
  | "proveedores"
  | "produccion"
  | "productos"
  | "cobro"
  | "factura"
  | "nomina"
  | "plata"
  | "listo"

/** Lo que la persona decidió con el paso. Sin entrada = por hacer. */
export type EstadoPaso = "hecho" | "despues" | "omitido"

export interface Enlace {
  texto: string
  href: string
  /** Solo para un giro (las mesas no le sirven a una tienda). */
  giro?: "restaurante" | "retail"
}

export interface PasoImplementacion {
  id: PasoId
  titulo: string
  minutos: number
  /** Qué es, en palabras de la calle, con un ejemplo. */
  queEs: string
  /** Lo que se daña si se salta. */
  porQue: string
  /** Lo que hay que dejar lleno, en orden. */
  queLlenar: string[]
  /** Dónde se hace. El primero es el botón principal. */
  enlaces: Enlace[]
  /** Capacidad del plan sin la cual el paso no se puede hacer. */
  feature?: PlanFeature
  /** Lo que ganaría con el plan que lo trae (solo si `feature` falta). */
  conElPlan?: string
  /** Algún permiso de esta lista hace falta para llenarlo. */
  permisos?: string[]
  /** Solo para un giro. */
  giro?: "restaurante" | "retail"
  /**
   * Si el plan no lo trae, la ruta no se detiene a ofrecerlo: queda en la
   * lista para quien lo busque. Es el caso de las sedes: frenar a un negocio de
   * un solo local para venderle el plan de cadenas era ruido.
   */
  sinOfertaEnRuta?: boolean
}

/**
 * Los doce pasos. Los textos hablan del negocio de un tercero cualquiera, no de
 * un cliente real, y evitan la jerga contable: quien entra por primera vez no
 * sabe qué es un "insumo" ni una "resolución".
 */
export const PASOS: PasoImplementacion[] = [
  {
    id: "negocio",
    titulo: "Tu negocio",
    minutos: 5,
    queEs:
      "Los datos que salen en la tirilla y en la factura: razón social, NIT, si cobras IVA o impuesto al consumo, dirección y el logo.",
    porQue:
      "Con ellos el sistema calcula bien los impuestos de cada venta. Si dices que no cobras IVA y sí lo cobras, cada tirilla sale mal y la DIAN lo nota.",
    queLlenar: [
      "Razón social y NIT con dígito de verificación",
      "Responsabilidad fiscal: si cobras IVA, impuesto al consumo o ninguno",
      "Dirección y ciudad",
      "Logo para la tirilla (opcional)",
    ],
    enlaces: [{ texto: "Llenar los datos de mi sede", href: "/panel/sedes" }],
    permisos: ["sede.manage"],
  },
  {
    id: "sedes",
    titulo: "Tus sedes",
    minutos: 3,
    queEs:
      "Cada local donde vendes es una sede: tiene su caja, su inventario y su dirección. Una panadería con dos puntos tiene dos sedes.",
    porQue:
      "El inventario y la caja se cuentan por sede. Si vendes en dos locales con una sola sede, el conteo de la noche nunca cuadra.",
    queLlenar: [
      "Una sede por cada local",
      "Dirección y horario de cada una",
    ],
    enlaces: [{ texto: "Ver mis sedes", href: "/panel/sedes" }],
    feature: "multi_sede",
    sinOfertaEnRuta: true,
    conElPlan:
      "Con el plan Cadena cada local tiene su caja y su inventario, ves todo junto en un solo reporte y pasas mercancía de un local a otro sin hacer cuentas a mano.",
    permisos: ["sede.manage"],
  },
  {
    id: "equipo",
    titulo: "Tu equipo",
    minutos: 5,
    queEs:
      "Las personas que trabajan contigo y lo que puede hacer cada una. El cajero cobra; la cocina ve las comandas; el administrador ve todo menos la plata del dueño.",
    porQue:
      "Si todos entran con tu usuario, no sabes quién anuló una venta ni quién dejó el faltante en la caja.",
    queLlenar: [
      "Una invitación por cada persona que use el sistema",
      "Su rol: cajero, cocina, administrador",
    ],
    enlaces: [
      { texto: "Invitar a mi equipo", href: "/panel/config/usuarios" },
      { texto: "Registrar personas sin usuario", href: "/panel/empleados" },
    ],
    permisos: ["users.manage"],
  },
  {
    id: "insumos",
    titulo: "Insumos e inventario",
    minutos: 15,
    queEs:
      "Todo lo que compras para vender o para cocinar: harina, azúcar morena, vasos, gaseosas. Cada uno con el nombre que usas en tu cocina y la unidad en que se gasta (gramos, mililitros, unidades).",
    porQue:
      "Sin insumos el sistema no sabe cuánto te cuesta lo que vendes ni cuándo se te va a acabar algo. Es el paso que más tiempo toma y el que más te devuelve.",
    queLlenar: [
      "Cada insumo con TU nombre: «Azúcar morena», no el de la factura",
      "La unidad en que se gasta: g, ml o unidades",
      "Cómo te llega del proveedor: «bulto de 25 kg», «caja x 24»",
      "Lo que tienes hoy (conteo inicial) y su costo",
    ],
    enlaces: [
      { texto: "Cargar mis insumos", href: "/panel/inventario" },
    ],
    permisos: ["inventory.adjust", "inventory.view"],
  },
  {
    id: "proveedores",
    titulo: "Proveedores y sus nombres",
    minutos: 5,
    queEs:
      "Quién te vende qué, y cómo te lo factura. Tu proveedor no dice «azúcar morena»: dice «AZUCAR IMPERIAL MORENA 2.5KG». Ese es el nombre del proveedor, y se pega a tu insumo con lo que trae cada bolsa.",
    porQue:
      "Así, cuando subes la foto de la factura, cada renglón se reconoce solo y entra al inventario en la unidad correcta: 3 bolsas son 7.500 g de azúcar morena, no 3.",
    queLlenar: [
      "Tus proveedores con su NIT",
      "Opcional: sube una factura por foto para practicar; los nombres se aprenden solos",
    ],
    enlaces: [
      { texto: "Crear mis proveedores", href: "/panel/proveedores" },
      { texto: "Subir una factura por foto", href: "/panel/compras/facturas" },
    ],
    feature: "purchasing",
    conElPlan:
      "Con el plan Negocio le tomas foto a la factura del proveedor y entra sola al inventario: el sistema reconoce «AZUCAR IMPERIAL MORENA 2.5KG» como tu azúcar morena y suma 2.500 g. Hoy esa factura la escribes a mano, renglón por renglón.",
    permisos: ["purchasing.manage", "inventory.view"],
  },
  {
    id: "produccion",
    titulo: "Producción",
    minutos: 10,
    queEs:
      "Lo que preparas antes de vender: la masa, las salsas, la base del día. Una receta de lote dice qué gastas y cuánto rinde: 1 kg de harina + 600 ml de agua = 1,5 kg de masa.",
    porQue:
      "Cuando registras que hiciste masa, el sistema descuenta la harina y suma la masa con su costo real. Si no fabricas nada (todo lo compras hecho), marca «No lo uso».",
    queLlenar: [
      "Una receta de lote por cada preparación",
      "Lo que rinde cada una",
    ],
    enlaces: [{ texto: "Crear mis recetas de lote", href: "/panel/produccion" }],
    permisos: ["production.manage", "production.view"],
  },
  {
    id: "productos",
    titulo: "Productos y precios",
    minutos: 10,
    queEs:
      "Lo que sale en la pantalla de la caja: la hamburguesa, el café, la gaseosa. Cada uno con su precio y, si lo preparas, de qué está hecho.",
    porQue:
      "Con la receta, cada venta descuenta del inventario lo que gastó y el semáforo de margen te dice si ese precio te deja plata o te hace perder.",
    queLlenar: [
      "Cada producto con su precio de venta",
      "Su receta o el insumo que se vende tal cual",
      "El empaque, si lo lleva",
    ],
    enlaces: [{ texto: "Armar mis productos", href: "/panel/productos" }],
    permisos: ["inventory.adjust", "inventory.view"],
  },
  {
    id: "cobro",
    titulo: "Caja y cobro",
    minutos: 5,
    queEs:
      "Abrir la caja con la base del día, cobrar y cerrar el turno contando la plata. Una venta de práctica te muestra todo el cobro en dos minutos, sin que nada quede registrado.",
    porQue:
      "Es lo que vas a hacer todos los días. Mejor equivocarse hoy en una venta de prueba que mañana con un cliente esperando.",
    queLlenar: [
      "Haz una venta de práctica: no gasta número de factura ni toca el inventario",
      "Abre la caja con la base del día cuando vayas a vender de verdad",
      "Si tienes mesas, crea los salones y las mesas",
    ],
    enlaces: [
      { texto: "Hacer una venta de práctica", href: RUTA_PRACTICA },
      { texto: "Ir al punto de venta", href: "/pos" },
      { texto: "Configurar mis mesas", href: "/panel/restaurante", giro: "restaurante" },
    ],
    permisos: ["pos.sell"],
  },
  {
    id: "factura",
    titulo: "Factura electrónica",
    minutos: 5,
    queEs:
      "La resolución que te da la DIAN con el rango de números de factura. Se registra una vez y el sistema numera solo.",
    porQue:
      "Sin resolución no puedes emitir factura electrónica a quien te la pida. Si aún no la tienes, deja este paso para después: puedes vender con tiquete.",
    queLlenar: [
      "Prefijo y rango autorizado",
      "Fechas de vigencia",
    ],
    enlaces: [{ texto: "Registrar mi resolución", href: "/panel/resoluciones" }],
    feature: "einvoicing",
    permisos: ["einvoicing.issue"],
  },
  {
    id: "nomina",
    titulo: "Nómina",
    minutos: 10,
    queEs:
      "El pago de tu equipo con todo lo de ley: salud, pensión, cesantías, primas. Quincenal o mensual.",
    porQue:
      "Calcularla a mano es donde más se equivoca un negocio pequeño, y un error en prestaciones se paga con intereses.",
    queLlenar: [
      "Cada persona con su salario y tipo de contrato",
      "Si pagas quincenal o mensual",
    ],
    enlaces: [
      { texto: "Registrar mi equipo con salario", href: "/panel/empleados" },
      { texto: "Ver la nómina", href: "/panel/nomina" },
    ],
    feature: "payroll",
    conElPlan:
      "Con la nómina el sistema liquida salud, pensión, cesantías, primas y vacaciones de cada persona, y lo que consumen en el local baja solo del pago. Hoy la haces en Excel o con el contador.",
    permisos: ["payroll.manage", "employees.manage"],
  },
  {
    id: "plata",
    titulo: "La plata del negocio",
    minutos: 5,
    queEs:
      "Tus cuentas de banco con su saldo de hoy, los gastos que se repiten cada mes (arriendo, servicios) y lo que le debes a proveedores.",
    porQue:
      "Con eso el sistema te dice cuánto ganaste de verdad en el mes, no solo cuánto vendiste.",
    queLlenar: [
      "Cada cuenta de banco con su saldo de hoy",
      "Arriendo, servicios y demás gastos fijos",
    ],
    enlaces: [
      { texto: "Registrar mis bancos", href: "/panel/finanzas/bancos" },
      { texto: "Mis gastos fijos", href: "/panel/finanzas/gastos" },
    ],
    feature: "accounting",
    conElPlan:
      "Con el plan Control ves cada mes cuánto ganaste de verdad (ventas menos costo, gastos y nómina), lo que debes y lo que te deben, y le entregas al contador los estados financieros listos.",
    permisos: ["finance.view"],
  },
  {
    id: "listo",
    titulo: "Listo para vender",
    minutos: 1,
    queEs: "Lo que quedó hecho, lo que dejaste para después y lo que no usas.",
    porQue: "Lo pendiente queda en tu Inicio para que lo retomes cuando quieras.",
    queLlenar: [],
    enlaces: [{ texto: "Abrir la caja", href: "/pos" }],
  },
]

/** Orden de los planes, del más barato al más completo. */
const ORDEN_PLANES: BusinessPlan[] = ["punto", "negocio", "control", "cadena"]

/** Plan más barato que trae cada capacidad (mismo criterio que el backend). */
const PLAN_MINIMO: Record<PlanFeature, BusinessPlan> = {
  pos: "punto",
  inventory: "punto",
  caja: "punto",
  customers: "punto",
  reports: "punto",
  einvoicing: "punto",
  restaurant: "negocio",
  lots: "negocio",
  purchasing: "negocio",
  expenses: "negocio",
  accounting: "control",
  audit: "control",
  payroll: "control",
  multi_sede: "cadena",
  transfers: "cadena",
  roles_per_sede: "cadena",
}

export const NOMBRE_PLAN: Record<BusinessPlan, string> = {
  punto: "Punto",
  negocio: "Negocio",
  control: "Control",
  cadena: "Cadena",
}

/** Complemento de nómina para Punto y Negocio (ver `ADD_ONS` en `site.ts`). */
export const PRECIO_COMPLEMENTO_NOMINA = 34_900

export interface Mejora {
  /** Plan que lo trae. */
  plan: BusinessPlan
  /** Diferencia mensual contra el plan actual, en pesos. */
  diferencia: number
  /** Alternativa más barata que subir de plan (hoy solo la nómina). */
  complemento?: { nombre: string; precio: number }
}

/**
 * Qué plan hace falta para una capacidad y cuánto cuesta la diferencia. `null`
 * si el plan actual ya la trae o si no se conoce el plan (token viejo).
 */
export function mejoraPara(
  feature: PlanFeature,
  actual: BusinessPlan | undefined,
  precios: Record<BusinessPlan, number>,
): Mejora | null {
  if (!actual) return null
  const plan = PLAN_MINIMO[feature]
  if (ORDEN_PLANES.indexOf(plan) <= ORDEN_PLANES.indexOf(actual)) return null
  const mejora: Mejora = { plan, diferencia: precios[plan] - precios[actual] }
  if (feature === "payroll") {
    mejora.complemento = {
      nombre: "complemento de nómina",
      precio: PRECIO_COMPLEMENTO_NOMINA,
    }
  }
  return mejora
}

/** Pasos que aplican a este negocio (el giro filtra; el plan no: se muestra). */
export function pasosPara(giro: "restaurante" | "retail" | undefined) {
  return PASOS.filter((p) => !p.giro || !giro || p.giro === giro)
}

export interface Progreso {
  hechos: number
  /** Pasos que cuentan: todos menos el cierre y los omitidos. */
  total: number
  /** Minutos que faltan de lo que no está hecho ni omitido. */
  minutosRestantes: number
  /**
   * Primer paso por hacer (ni hecho, ni omitido, ni para después). Si ya no
   * queda ninguno, el cierre: lo dejado para después se ve en el resumen.
   */
  siguiente: PasoId
}

/**
 * Cuenta el avance. Un paso hecho según los datos cuenta como hecho aunque la
 * persona no haya pulsado «Listo»: lo que manda es lo que ya está cargado.
 */
export function progreso(
  pasos: PasoImplementacion[],
  estados: Partial<Record<PasoId, EstadoPaso>>,
  conDatos: Partial<Record<PasoId, boolean>>,
  /**
   * Pasos que el plan no trae. No suman al total ni al tiempo —la persona no
   * puede hacerlos—, pero la ruta pasa una vez por ellos para mostrar lo que
   * ganaría, hasta que diga «Seguir sin esto».
   */
  fueraDePlan: ReadonlySet<PasoId> = new Set(),
): Progreso {
  const efectivo = (id: PasoId): EstadoPaso | undefined =>
    estados[id] === "omitido" ? "omitido" : conDatos[id] ? "hecho" : estados[id]
  const cuentan = pasos.filter(
    (p) => p.id !== "listo" && efectivo(p.id) !== "omitido" && !fueraDePlan.has(p.id),
  )
  const hechos = cuentan.filter((p) => efectivo(p.id) === "hecho").length
  const minutosRestantes = cuentan
    .filter((p) => efectivo(p.id) !== "hecho")
    .reduce((acc, p) => acc + p.minutos, 0)
  const siguiente =
    pasos.find(
      (p) =>
        p.id !== "listo" &&
        efectivo(p.id) === undefined &&
        !(p.sinOfertaEnRuta && fueraDePlan.has(p.id)),
    )?.id ?? "listo"
  return { hechos, total: cuentan.length, minutosRestantes, siguiente }
}

/** Estado que se pinta: el de los datos manda sobre "por hacer" y "después". */
export function estadoVisible(
  id: PasoId,
  estados: Partial<Record<PasoId, EstadoPaso>>,
  conDatos: Partial<Record<PasoId, boolean>>,
): EstadoPaso | undefined {
  if (estados[id] === "omitido") return "omitido"
  if (conDatos[id]) return "hecho"
  return estados[id]
}
