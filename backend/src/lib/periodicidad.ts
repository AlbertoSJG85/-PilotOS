/**
 * Cada cuántos meses toca un mantenimiento (2026-12-01, DT-044).
 *
 * Un único sitio para esta cuenta: la usan la foto (app y GlorIA, vía
 * aplicarDocumentoConfirmado), «Modificar», el gasto que pone al día un
 * mantenimiento y la vista previa del lector. Si cada uno la hiciera a su
 * manera, la misma ITV saldría con dos fechas distintas según por dónde
 * entrara.
 *
 * ITV de un AUTOTAXI (regla que dio Alberto, la del reglamento de ITV para
 * vehículos de servicio público): hasta 5 años, cada año; con 5 años o más,
 * cada 6 meses. La edad se mira el día en que se pasa la ITV, así que el año
 * en que el coche cumple 5 el cambio sale solo. El resto de inspecciones
 * (taxímetro, municipal) siguen con la periodicidad del catálogo.
 *
 * Orden de prioridad: lo que el dueño haya fijado para ese vehículo manda
 * siempre; después la regla de la ITV; después el catálogo.
 */

export const NOMBRE_ITV_VEHICULO = 'ITV del vehiculo';
export const ANIOS_ITV_ANUAL = 5;
export const MESES_ITV_JOVEN = 12;
export const MESES_ITV_MAYOR = 6;

/** Años cumplidos del coche en `fecha`. */
export function edadEnAnios(fechaMatriculacion: Date, fecha: Date): number {
    let anios = fecha.getUTCFullYear() - fechaMatriculacion.getUTCFullYear();
    const antesDelAniversario =
        fecha.getUTCMonth() < fechaMatriculacion.getUTCMonth() ||
        (fecha.getUTCMonth() === fechaMatriculacion.getUTCMonth() && fecha.getUTCDate() < fechaMatriculacion.getUTCDate());
    if (antesDelAniversario) anios -= 1;
    return anios;
}

export function mesesDePeriodicidad(p: {
    nombreCatalogo: string;
    frecuenciaCatalogo: number | null | undefined;
    frecuenciaPersonalizada?: number | null;
    fechaMatriculacion?: Date | null;
    /** El día en que se hizo (fecha del documento o la que dice la persona). */
    fechaRealizacion: Date;
}): number | null {
    if (p.frecuenciaPersonalizada) return p.frecuenciaPersonalizada;
    if (p.nombreCatalogo === NOMBRE_ITV_VEHICULO && p.fechaMatriculacion) {
        return edadEnAnios(p.fechaMatriculacion, p.fechaRealizacion) >= ANIOS_ITV_ANUAL ? MESES_ITV_MAYOR : MESES_ITV_JOVEN;
    }
    return p.frecuenciaCatalogo ?? null;
}
