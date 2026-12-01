/**
 * Recordatorio de primeros pasos (2026-12-01, pedido por Alberto).
 *
 * A los 3 días del alta, un correo al dueño con SOLO lo que todavía no ha
 * hecho: su primer parte, sus gastos fijos o la foto de su ITV. Si ya lo ha
 * hecho todo, no recibe nada. Se manda UNA vez por cliente: queda apuntado en
 * el registro de eventos (`dedupe_key` único) y no se repite.
 *
 * Solo a quien se dio de alta hace entre 3 y 10 días: los clientes de antes de
 * este cambio no reciben un «bienvenido, empieza por aquí» meses después.
 * Si el envío falla, no se apunta y se reintenta al día siguiente (dentro de
 * esa ventana).
 */
import { prisma } from '../lib/prisma';
import { enviarEmail, esEmailEntregable } from './email.service';
import { plantillaRecordatorioPrimerosPasos, type PasoPendiente } from './email-plantillas';
import { NOMBRE_ITV_VEHICULO } from '../lib/periodicidad';

export const DIAS_HASTA_RECORDATORIO = 3;
export const DIAS_VENTANA_RECORDATORIO = 10;
const DIA_MS = 24 * 60 * 60 * 1000;

/** Qué le falta, en el orden en que tiene sentido hacerlo. */
export function pasosPendientes(estado: { partes: number; fijos: number; itvConfigurada: boolean }): PasoPendiente[] {
    const pendientes: PasoPendiente[] = [];
    if (estado.partes === 0) pendientes.push('parte');
    if (estado.fijos === 0) pendientes.push('fijos');
    if (!estado.itvConfigurada) pendientes.push('itv');
    return pendientes;
}

export function claveRecordatorio(clienteId: string): string {
    return `recordatorio-primeros-pasos-${clienteId}`;
}

async function estadoDelCliente(clienteId: string) {
    const [partes, fijos, itv] = await Promise.all([
        prisma.parteDiario.count({ where: { vehiculo: { cliente_id: clienteId }, estado: { not: 'BORRADOR' } } }),
        prisma.gastoFijo.count({ where: { cliente_id: clienteId, activo: true } }),
        prisma.mantenimientoVehiculo.count({
            where: {
                vehiculo: { cliente_id: clienteId },
                catalogo: { nombre: NOMBRE_ITV_VEHICULO },
                OR: [{ ultima_ejecucion_fecha: { not: null } }, { proxima_fecha: { not: null } }],
            },
        }),
    ]);
    return { partes, fijos, itvConfigurada: itv > 0 };
}

async function apuntar(clienteId: string, resultado: string, datos: Record<string, unknown>) {
    await prisma.ledgerEvento.create({
        data: {
            tipo_evento: 'RECORDATORIO_PRIMEROS_PASOS',
            source: 'PILOTOS',
            dedupe_key: claveRecordatorio(clienteId),
            datos: { cliente_id: clienteId, resultado, ...datos },
        },
    });
}

export async function enviarRecordatoriosPrimerosPasos(ahora: Date = new Date()): Promise<{ enviados: number; sinPendientes: number; fallidos: number }> {
    const resumen = { enviados: 0, sinPendientes: 0, fallidos: 0 };
    const clientes = await prisma.cliente.findMany({
        where: {
            activo: true,
            created_at: {
                gte: new Date(ahora.getTime() - DIAS_VENTANA_RECORDATORIO * DIA_MS),
                lte: new Date(ahora.getTime() - DIAS_HASTA_RECORDATORIO * DIA_MS),
            },
        },
        select: { id: true, patron: { select: { nombre: true, email: true } } },
    });

    for (const c of clientes) {
        try {
            const ya = await prisma.ledgerEvento.findUnique({ where: { dedupe_key: claveRecordatorio(c.id) }, select: { id: true } });
            if (ya) continue;

            const pendientes = pasosPendientes(await estadoDelCliente(c.id));
            if (pendientes.length === 0) {
                await apuntar(c.id, 'NADA_PENDIENTE', {});
                resumen.sinPendientes++;
                continue;
            }
            if (!esEmailEntregable(c.patron?.email)) {
                await apuntar(c.id, 'SIN_EMAIL', { pendientes });
                continue;
            }
            const plantilla = plantillaRecordatorioPrimerosPasos({ nombre: c.patron?.nombre ?? '', pendientes });
            const r = await enviarEmail(c.patron!.email!, plantilla.asunto, plantilla.cuerpo, { html: plantilla.html });
            if (r.ok) {
                await apuntar(c.id, 'ENVIADO', { pendientes });
                resumen.enviados++;
            } else {
                console.warn(`[RECORDATORIO] cliente ${c.id}: no se pudo enviar (${r.error}); se reintenta mañana.`);
                resumen.fallidos++;
            }
        } catch (err: any) {
            console.warn(`[RECORDATORIO] cliente ${c.id}: fallo inesperado:`, err?.message);
            resumen.fallidos++;
        }
    }
    if (clientes.length > 0) console.log('[RECORDATORIO] primeros pasos:', JSON.stringify(resumen));
    return resumen;
}
