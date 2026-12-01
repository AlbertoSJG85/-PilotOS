/** Nombre que ve la persona para cada estado de un parte. El código interno no se enseña nunca. */
const ESTADO_PARTE: Record<string, string> = {
  BORRADOR: 'Borrador',
  ENVIADO: 'Enviado',
  PENDIENTE_VALIDACION: 'Pendiente de revisión',
  FOTO_ILEGIBLE: 'Foto ilegible',
  FOTO_SUSTITUIDA: 'Foto sustituida',
  VALIDADO: 'Validado',
  CON_INCIDENCIA: 'Con incidencia',
};

export function etiquetaEstadoParte(estado: string): string {
  return ESTADO_PARTE[estado] ?? estado.replace(/_/g, ' ').toLowerCase();
}

const TIPO_MANTENIMIENTO: Record<string, string> = {
  POR_FECHA: 'Por fecha',
  POR_KILOMETRAJE: 'Por kilometraje',
  SEGUN_USO: 'Según uso',
};

export function etiquetaTipoMantenimiento(tipo: string): string {
  return TIPO_MANTENIMIENTO[tipo] ?? tipo.replace(/_/g, ' ').toLowerCase();
}

/** Cómo se escribe cada mantenimiento en pantalla (mismo criterio que el backend: el nombre del catálogo no cambia). */
const NOMBRE_MANTENIMIENTO: Record<string, string> = {
  'Filtro de combustible (diesel)': 'Filtro de combustible (diésel)',
  'Filtro de habitaculo / polen': 'Filtro de habitáculo / polen',
  'Aceite de transmision automatica': 'Aceite de transmisión automática',
  'Aceite de transmision manual': 'Aceite de transmisión manual',
  'Transmision automatica (revision)': 'Transmisión automática (revisión)',
  'Correa de distribucion': 'Correa de distribución',
  'Liquido refrigerante': 'Líquido refrigerante',
  'Liquido de frenos': 'Líquido de frenos',
  Neumaticos: 'Neumáticos',
  'Bateria 12V': 'Batería 12V',
  'Seguro del vehiculo': 'Seguro del vehículo',
  'ITV del vehiculo': 'ITV del vehículo',
  'ITV / verificacion del taximetro': 'Verificación del taxímetro',
  'Inspeccion tecnica autotaxi': 'Inspección técnica de autotaxi',
  'Presentacion de renta anual': 'Presentación de la renta anual',
};

export function nombreMantenimiento(nombre: string): string {
  return NOMBRE_MANTENIMIENTO[nombre] ?? nombre;
}

/**
 * Obligaciones con Hacienda que viven en el calendario de mantenimientos
 * (2026-12-01). Se enseñan aparte, tras una línea, y no se ofrecen al apuntar
 * un gasto de mantenimiento del coche.
 */
const MANTENIMIENTOS_IMPUESTO = new Set(['Impuestos trimestrales (IGIC/IRPF)', 'Presentacion de renta anual']);

export function esMantenimientoImpuesto(nombreCatalogo: string): boolean {
  return MANTENIMIENTOS_IMPUESTO.has(nombreCatalogo);
}
