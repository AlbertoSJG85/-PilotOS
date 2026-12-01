/**
 * Poner al día un mantenimiento desde un gasto metido a mano (2026-12-01).
 *
 * Antes, un gasto escrito a mano («Correa de distribución», 338 €) nunca
 * tocaba los mantenimientos: solo lo hacía el gasto que salía de confirmar
 * una factura. El taxista apuntaba la distribución y el mantenimiento seguía
 * «nunca hecho». Ahora, al registrar un gasto de mantenimiento, puede elegir
 * qué mantenimientos deja al día, y se hace con la misma regla que el resto
 * de caminos: se apunta cuándo y con cuántos km se hizo, y el próximo se
 * calcula con la periodicidad (la del cliente, la aprendida o la del
 * catálogo, en ese orden).
 */
import type { Prisma } from '@prisma/client';
import { sumarMeses } from '../lib/fechas';
import { mesesDePeriodicidad } from '../lib/periodicidad';

export async function ponerAlDiaMantenimiento(
    tx: Prisma.TransactionClient,
    params: { mantenimientoId: string; vehiculoId: string; fecha: Date; km: number; detalle: string },
): Promise<{ nombre: string } | null> {
    const mant = await tx.mantenimientoVehiculo.findUnique({
        where: { id: params.mantenimientoId },
        include: { catalogo: true, vehiculo: { select: { fecha_matriculacion: true } } },
    });
    // Tiene que ser de ESE vehículo: el id llega del navegador.
    if (!mant || mant.vehiculo_id !== params.vehiculoId) return null;

    const frecKm = mant.frecuencia_km_personalizada ?? mant.frecuencia_aprendida ?? mant.catalogo.frecuencia_km;
    const frecMeses = mesesDePeriodicidad({
        nombreCatalogo: mant.catalogo.nombre,
        frecuenciaCatalogo: mant.catalogo.frecuencia_meses,
        frecuenciaPersonalizada: mant.frecuencia_meses_personalizada,
        fechaMatriculacion: mant.vehiculo.fecha_matriculacion,
        fechaRealizacion: params.fecha,
    });
    const proximoKm = frecKm ? params.km + frecKm : null;
    const proximaFecha = frecMeses ? sumarMeses(params.fecha, frecMeses) : null;
    const tieneRecurrencia = proximoKm !== null || proximaFecha !== null;

    await tx.mantenimientoVehiculo.update({
        where: { id: mant.id },
        data: {
            ultima_ejecucion_km: params.km,
            ultima_ejecucion_fecha: params.fecha,
            proximo_km: proximoKm,
            proxima_fecha: proximaFecha,
            estado: tieneRecurrencia ? 'PENDIENTE' : 'RESUELTO',
            ultimo_nivel_aviso_km: null,
            ultimo_nivel_aviso_dias: null,
        },
    });
    await tx.seguimientoMantenimiento.create({
        data: {
            mantenimiento_vehiculo_id: mant.id,
            accion: 'RESUELTO',
            detalle: params.detalle,
            km_en_momento: params.km,
        },
    });
    return { nombre: mant.catalogo.nombre };
}
