/**
 * Resumen Service — Cálculo centralizado del resumen económico de un periodo.
 * Reutilizado por:
 *   - GET /api/dashboard/resumen (panel admin)
 *   - GET /api/dashboard/resumen (informes — mismo endpoint, mismo cálculo)
 *
 * Reglas:
 *   - Solo computan partes en estados ENVIADO o FOTO_SUSTITUIDA. Fuera quedan
 *     los BORRADOR y los PENDIENTE_VALIDACION (partes con discrepancias, a la
 *     espera de que el dueño decida — ver retencionParte.service.ts).
 *   - Gastos variables se filtran por fecha del gasto.
 *   - Gastos fijos activos se prorratean segun los DIAS REALES del rango
 *     solicitado (Fase 4, 2026-07-24): antes siempre se mostraba la cuota
 *     mensual equivalente (importe/3 para TRIMESTRAL, etc.) sin mirar si el
 *     rango pedido era una semana, un mes o varios meses — una semana veia
 *     el mismo gasto fijo que un trimestre entero. Ahora se convierte cada
 *     gasto fijo a un importe ANUAL segun periodicidad, se divide entre 365
 *     para obtener una tasa diaria, y se multiplica por los dias del rango.
 *     Si no se pide un rango (desde/hasta ausentes), se mantiene el
 *     equivalente mensual como vista por defecto (no hay un rango que prorratear).
 */
import { Decimal } from '@prisma/client/runtime/library';
import { prisma } from '../lib/prisma';
import { ESTADOS_COMPUTABLES } from './retencionParte.service';
import { calcularSeguridadSocial, mesesDelRango, type DetalleSS } from './seguridadSocial.service';
import { PLACEHOLDER_PASSWORD_HASHES } from '../lib/password';

const DIAS_POR_ANIO = 365;

function vecesPorAnio(periodicidad: string): number {
    if (periodicidad === 'TRIMESTRAL') return 4;
    if (periodicidad === 'SEMESTRAL') return 2;
    if (periodicidad === 'ANUAL') return 1;
    return 12; // MENSUAL (y por defecto)
}

/**
 * Gastos fijos que corresponden al periodo [desde, hasta].
 *
 * ── POR QUÉ YA NO SE PRORRATEA POR DÍAS (2026-08-12) ─────────────────────
 * Hasta hoy esto repartía el gasto anual entre 365 días y multiplicaba por
 * los días del rango. Sobre el papel es impecable; en la pantalla del taxista
 * era un disparate:
 *
 *   · Del 1 al 12 de agosto mostraba 182,66 € de gastos fijos, cuando solo
 *     su cuota de autónomo son 303 €. Alberto lo cazó al instante: "los
 *     gastos están mal, solo el autónomo mío es más que eso".
 *   · Y ni siquiera un mes entero cuadraba: 31 días daban 471,88 € cuando
 *     sus fijos son 463 €. La tarifa diaria nunca acierta, porque los meses
 *     no miden 30,4 días.
 *
 * Una cuota de autónomo se paga entera el día 1, no a trocitos según los días
 * que lleve el mes. Así que ahora **cada mes que toca el periodo devenga su
 * cuota mensual completa**, sin mirar cuántos días de ese mes entran en el
 * rango. Es exactamente la misma regla que Alberto fijó para la Seguridad
 * Social (F4): mes tocado, cuota entera.
 *
 * Los gastos con otra periodicidad se llevan a su equivalente mensual (un
 * seguro de 780 € al año son 65 € al mes), para que no aparezca un mes con
 * 780 € y once meses a cero.
 */
export interface FijoComputable {
    importe: Decimal | number;
    periodicidad: string;
    /** Primer día en que cuenta. null/ausente = desde siempre. */
    fecha_inicio?: Date | null;
    /** Dado de baja: cuenta hasta ese mes incluido. null/ausente = vigente. */
    fecha_baja?: Date | null;
}

function claveMes(d: Date): number {
    return d.getUTCFullYear() * 12 + d.getUTCMonth();
}

/**
 * ¿Cuenta este fijo en el mes `mes`? (2026-12-01)
 *
 * Un fijo nuevo (la cuota del coche que se compra en diciembre) no puede
 * restar en los meses de antes, y uno dado de baja deja de restar después del
 * mes de la baja, pero lo que ya se pagó antes sigue contando: era real.
 */
export function fijoVigenteEnMes(f: FijoComputable, mes: Date): boolean {
    const m = claveMes(mes);
    if (f.fecha_inicio && claveMes(f.fecha_inicio) > m) return false;
    if (f.fecha_baja && claveMes(f.fecha_baja) < m) return false;
    return true;
}

/**
 * Qué fijos hay que leer de la base de datos para calcular un periodo: los
 * vigentes y los dados de baja (que cuentan en los meses anteriores a su
 * baja). Un fijo inactivo SIN fecha de baja es de antes de este cambio y no
 * cuenta, como hasta ahora.
 */
export function filtroFijosComputables(cliente_id: string) {
    return { cliente_id, OR: [{ activo: true }, { fecha_baja: { not: null } }] };
}

export function calcularGastosFijosDelPeriodo(
    fijos: FijoComputable[],
    desde?: Date,
    hasta?: Date,
): number {
    const ahora = new Date();
    const meses = (desde && hasta)
        ? mesesDelRango(desde, hasta)
        : [new Date(Date.UTC(ahora.getUTCFullYear(), ahora.getUTCMonth(), 1))];

    return fijos.reduce((acc, f) => {
        const importe = Number(f.importe);
        const equivalenteMensual = (importe * vecesPorAnio(f.periodicidad)) / 12;
        const mesesQueCuenta = meses.filter((m) => fijoVigenteEnMes(f, m)).length;
        return acc + equivalenteMensual * mesesQueCuenta;
    }, 0);
}

/**
 * @deprecated Nombre antiguo, cuando esto prorrateaba por días. Se mantiene
 * para no romper llamadas existentes; usa `calcularGastosFijosDelPeriodo`.
 */
export const prorratearGastosFijos = calcularGastosFijosDelPeriodo;

export interface ResumenInput {
    cliente_id: string;
    desde?: Date;
    hasta?: Date;
}

/**
 * El lado del negocio que corresponde a un asalariado (2026-08-12).
 *
 * El recorrido, que es el que pidió Alberto ver separado:
 *   genera (bruto − combustible) → su reparto pactado → menos su Seguridad
 *   Social = lo que percibe. Y aparte, lo que le queda al dueño de su trabajo.
 *
 * `neto_generado` coincide EXACTAMENTE con el "entregado neto" que el
 * asalariado ve en su panel. Si las dos pantallas no dijeran lo mismo, la
 * conversación entre dueño y asalariado empezaría mal.
 */
export interface DetalleAsalariado {
    conductor_id: string;
    nombre: string;
    /** true = son los días que ha conducido el propio dueño: su importe es íntegro suyo. */
    es_patron: boolean;
    partes: number;
    bruto: number;
    combustible: number;
    /** Lo que ha cobrado por tarjeta. */
    datafono: number;
    /** Lo que lleva en mano: bruto − datáfono. */
    efectivo: number;
    neto_generado: number;
    /** Su parte del reparto ANTES de descontarle la Seguridad Social. */
    reparto: number;
    seguridad_social: number;
    /** Lo que cobra de verdad: reparto − Seguridad Social. */
    percibe: number;
    /** Lo que le queda al dueño del trabajo de esta persona. */
    para_el_patron: number;
    /** Sigue en la flota. false = dado de baja (sale solo por los partes que hizo). */
    activo: boolean;
    /** Ya entró con su contraseña. false = sigue con el código de activación pendiente. */
    cuenta_activada: boolean;
}

export interface ResumenOutput {
    bruto: number;
    datafono: number;
    /** Estimación de cobros en efectivo del periodo: bruto - datafono.
     *  Es una derivación, no un campo nuevo de negocio: solo formaliza
     *  el complementario del datáfono sobre el bruto declarado. */
    efectivo_estimado: number;
    combustible: number;
    neto: number;
    parte_conductor: number;
    parte_patron: number;
    gastos_variables: number;
    gastos_fijos_prorrateados: number;
    /// Seguridad Social de los asalariados devengada en el periodo (F4).
    /// Cuota completa por mes tocado: nunca se prorratea por dias.
    seguridad_social: number;
    ss_modo_descuento: 'parte' | 'cierre';
    seguridad_social_detalle: DetalleSS[];
    /** Desglose por asalariado: lo que genera, lo que se lleva y lo que te queda. */
    asalariados: DetalleAsalariado[];
    /** Hay al menos un asalariado activo en la flota, tenga partes o no. */
    tiene_asalariados: boolean;
    /** Los días que ha conducido el propio dueño. Su importe va íntegro para él. */
    patron: DetalleAsalariado | null;
    beneficio_estimado: number;
    /** Lo que ingresa el dueno antes de gastos: lo suyo integro + su parte de lo del asalariado. */
    ingreso_patron: number;
    partes_count: number;
    rango: { desde: string | null; hasta: string | null };
}

function toNum(d: Decimal | null | undefined): number {
    if (!d) return 0;
    return Number(d);
}

function cuentaActivada(hash: string | null | undefined): boolean {
    return !!hash && !(PLACEHOLDER_PASSWORD_HASHES as readonly string[]).includes(hash);
}

export async function calcularResumen({ cliente_id, desde, hasta }: ResumenInput): Promise<ResumenOutput> {
    // 1. Partes válidos del periodo (mismos estados que cierres MVP).
    // PENDIENTE_VALIDACION queda FUERA a propósito (2026-08-12): un parte con
    // discrepancias no suma hasta que el dueño lo acepta. Esta línea y su
    // gemela en cierre.routes.ts son la puerta de los globales.
    const wherePartes: any = {
        vehiculo: { cliente_id },
        estado: { in: [...ESTADOS_COMPUTABLES] },
    };
    if (desde || hasta) {
        wherePartes.fecha_trabajada = {};
        if (desde) wherePartes.fecha_trabajada.gte = desde;
        if (hasta) wherePartes.fecha_trabajada.lte = hasta;
    }

    const partes = await prisma.parteDiario.findMany({
        where: wherePartes,
        // El conductor hace falta para separar lo que ha generado cada
        // asalariado: el dueño necesita ver ese lado del negocio aparte.
        include: { calculo: true, conductor: { include: { usuario: { select: { nombre: true, password_hash: true } } } } },
    });

    let bruto = 0, datafono = 0, combustible = 0, neto = 0;
    let parteConductor = 0, partePatron = 0;
    for (const p of partes) {
        bruto += toNum(p.ingreso_bruto);
        datafono += toNum(p.ingreso_datafono);
        combustible += toNum(p.combustible);
        if (p.calculo) {
            neto += toNum(p.calculo.neto_diario);
            parteConductor += toNum(p.calculo.parte_conductor);
            partePatron += toNum(p.calculo.parte_patron);
        } else {
            // Fallback si no hay cálculo (config no definida): asumimos parte = bruto
            neto += toNum(p.ingreso_bruto);
            partePatron += toNum(p.ingreso_bruto);
        }
    }

    // 2. Gastos variables del periodo
    const whereGastos: any = { cliente_id };
    if (desde || hasta) {
        whereGastos.fecha = {};
        if (desde) whereGastos.fecha.gte = desde;
        if (hasta) whereGastos.fecha.lte = hasta;
    }
    const gastos = await prisma.gasto.findMany({ where: whereGastos });
    const gastosVariables = gastos.reduce((acc, g) => acc + toNum(g.importe), 0);

    // 3. Gastos fijos activos, prorrateados por los dias reales del rango
    const fijos = await prisma.gastoFijo.findMany({ where: filtroFijosComputables(cliente_id) });
    const gastosFijosProrrateados = calcularGastosFijosDelPeriodo(fijos, desde, hasta);

    // Seguridad Social de los asalariados (F4, regla del 2026-08-11). Es un
    // coste del patron como cualquier otro, asi que baja el beneficio. Ojo:
    // en modo 'parte' la cuota ya se le ha descontado al conductor y ha
    // subido parte_patron en la misma cantidad, asi que restarla aqui deja el
    // beneficio correcto en los dos modos -- no se cuenta dos veces.
    const cliente = await prisma.cliente.findUnique({ where: { id: cliente_id }, select: { ss_modo_descuento: true } });
    const modoSS = cliente?.ss_modo_descuento === 'parte' ? 'parte' as const : 'cierre' as const;

    const ss = (desde && hasta)
        ? await calcularSeguridadSocial(cliente_id, desde, hasta)
        : { total: 0, detalle: [] as DetalleSS[] };


    // ── El lado de cada asalariado (2026-08-12) ──────────────────────────
    // El dueño necesita ver, por persona: lo que ha generado, lo que se
    // lleva por el reparto pactado, su Seguridad Social y lo que le queda a
    // él. Sin esto, el panel dice cuánto entra pero no de quién sale.
    const porAsalariado = new Map<string, DetalleAsalariado>();
    for (const p of partes) {
        if (!p.conductor) continue;
        const id = p.conductor_id;
        const acumulado = porAsalariado.get(id) ?? {
            conductor_id: id,
            nombre: p.conductor.usuario?.nombre ?? 'Asalariado',
            es_patron: p.conductor.es_patron,
            partes: 0, bruto: 0, combustible: 0, datafono: 0, efectivo: 0, neto_generado: 0,
            reparto: 0, seguridad_social: 0, percibe: 0, para_el_patron: 0,
            activo: p.conductor.activo,
            cuenta_activada: cuentaActivada(p.conductor.usuario?.password_hash),
        };
        acumulado.partes += 1;
        acumulado.bruto += toNum(p.ingreso_bruto);
        acumulado.combustible += toNum(p.combustible);
        acumulado.datafono += toNum(p.ingreso_datafono);
        // El reparto se toma ANTES de la SS: en modo "parte" el cálculo ya
        // se la descontó, así que se le vuelve a sumar para no restarla dos
        // veces al llegar abajo. Así la cifra final es la misma en los dos
        // modos de descuento, que es lo que espera quien la lee.
        acumulado.reparto += toNum(p.calculo?.parte_conductor) + toNum(p.calculo?.descuento_ss);
        acumulado.para_el_patron += toNum(p.calculo?.parte_patron) - toNum(p.calculo?.descuento_ss);
        porAsalariado.set(id, acumulado);
    }

    // Los asalariados activos SIN partes en el periodo también salen
    // (2026-12-10). Antes el bloque se construía solo con los partes, así que
    // uno recién dado de alta no aparecía en el panel aunque ya estuviera en
    // la flota y en la factura, y el dueño no sabía si le faltaba activar la
    // cuenta o simplemente no había trabajado. Solo los que ya existían al
    // acabar el periodo: en un mes anterior a su alta no pinta nada. `hasta`
    // es el día a las 00:00, así que se cuenta el día entero: si no, uno dado
    // de alta hoy no salía en «Mes actual» hasta mañana.
    const finDelPeriodo = hasta ? new Date(hasta.getTime() + 24 * 60 * 60 * 1000) : null;
    const activosSinPartes = await prisma.conductor.findMany({
        where: {
            cliente_id,
            es_patron: false,
            activo: true,
            id: { notIn: [...porAsalariado.keys()] },
            ...(finDelPeriodo ? { created_at: { lt: finDelPeriodo } } : {}),
        },
        include: { usuario: { select: { nombre: true, password_hash: true } } },
    });
    for (const c of activosSinPartes) {
        porAsalariado.set(c.id, {
            conductor_id: c.id,
            nombre: c.usuario?.nombre ?? 'Asalariado',
            es_patron: false,
            partes: 0, bruto: 0, combustible: 0, datafono: 0, efectivo: 0, neto_generado: 0,
            reparto: 0, seguridad_social: 0, percibe: 0, para_el_patron: 0,
            activo: true,
            cuenta_activada: cuentaActivada(c.usuario?.password_hash),
        });
    }
    const tieneAsalariados = (await prisma.conductor.count({
        where: { cliente_id, es_patron: false, activo: true },
    })) > 0;

    for (const detalle of porAsalariado.values()) {
        detalle.neto_generado = detalle.bruto - detalle.combustible;
        // El efectivo es lo que lleva encima al terminar: bruto menos lo que
        // pasó por el datáfono. Es la cifra que se cuenta al entregar.
        detalle.efectivo = Math.max(0, detalle.bruto - detalle.datafono);
        detalle.seguridad_social = ss.detalle.find((d) => d.conductor_id === detalle.conductor_id)?.total ?? 0;
        detalle.percibe = detalle.reparto - detalle.seguridad_social;
    }
    const todos = [...porAsalariado.values()];
    const asalariados = todos.filter((d) => !d.es_patron).sort((a, b) => b.neto_generado - a.neto_generado);
    // Los días que ha trabajado el propio dueño: su reparto es el suyo (100%
    // si así lo tiene configurado) y NO se divide con nadie. Por eso va
    // aparte y no mezclado con los asalariados.
    const patron = todos.find((d) => d.es_patron) ?? null;
    // ── Lo que gana el dueño (2026-08-12, corregido) ─────────────────────
    // Antes esto era `partePatron - gastos - SS`, y tenía DOS errores que se
    // tapaban entre ellos:
    //
    //  1. `partePatron` solo recoge la parte del patrón en el reparto. Los
    //     días que conduce ÉL van a `parte_conductor` (su config es 100/0),
    //     así que su propio trabajo no entraba en su beneficio. Con dos
    //     jornadas suyas se perdían 290 € de sus ingresos.
    //  2. Se restaba la Seguridad Social como si fuera un coste suyo, pero
    //     la cuota se le descuenta al asalariado de su liquidación: el dueño
    //     la retiene y la paga al Estado. Entra y sale — es neutra para él.
    //     Restarla otra vez era cobrársela dos veces.
    //
    // Ahora: lo que trabaja él (íntegro) + su parte de lo que trabaja el
    // asalariado − sus gastos. La SS no aparece porque no es dinero suyo.
    // De los días que conduce ÉL le corresponden LAS DOS partes del reparto,
    // no solo una: el dinero es suyo entero, y da igual en qué lado lo haya
    // dejado su configuración económica. Esto no es teoría — en producción,
    // la config de Alberto manda todo su neto al lado "patrón" y en el
    // entorno de prueba, al lado "conductor". Mirando solo uno, su ingreso
    // salía CERO en producción y el beneficio, negativo por el importe
    // exacto de sus gastos. De los días del asalariado, en cambio, solo le
    // toca la parte del patrón.
    const ingresoDelPatron = (patron ? patron.reparto + patron.para_el_patron : 0)
        + asalariados.reduce((acc, a) => acc + a.para_el_patron, 0);
    const beneficio = ingresoDelPatron - gastosVariables - gastosFijosProrrateados;

    // Efectivo estimado = bruto - datafono. Clampamos a 0 por seguridad
    // si en algún parte se introduce datafono > bruto (input incorrecto).
    const efectivoEstimado = Math.max(0, bruto - datafono);

    return {
        bruto,
        datafono,
        efectivo_estimado: efectivoEstimado,
        combustible,
        neto,
        parte_conductor: parteConductor,
        parte_patron: partePatron,
        gastos_variables: gastosVariables,
        gastos_fijos_prorrateados: gastosFijosProrrateados,
        seguridad_social: ss.total,
        asalariados,
        tiene_asalariados: tieneAsalariados,
        patron,
        ss_modo_descuento: modoSS,
        seguridad_social_detalle: ss.detalle,
        beneficio_estimado: beneficio,
        ingreso_patron: ingresoDelPatron,
        partes_count: partes.length,
        rango: {
            desde: desde ? desde.toISOString().slice(0, 10) : null,
            hasta: hasta ? hasta.toISOString().slice(0, 10) : null,
        },
    };
}
