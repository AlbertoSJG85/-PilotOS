/**
 * Cómo se escribe cada mantenimiento cuando lo lee una persona (avisos, WhatsApp, correo, GlorIA).
 *
 * El `nombre` del catálogo NO se cambia en la base de datos: el lector de documentos y el sembrado lo usan como clave.
 * Un nombre que no esté aquí (los que se añade el propio cliente) sale tal como lo escribió.
 */
const NOMBRE_LEGIBLE: Record<string, string> = {
    'Cambio de aceite y filtro': 'Cambio de aceite y filtro',
    'Filtro de combustible (diesel)': 'Filtro de combustible (diésel)',
    'Filtro de habitaculo / polen': 'Filtro de habitáculo / polen',
    'Aceite de transmision automatica': 'Aceite de transmisión automática',
    'Aceite de transmision manual': 'Aceite de transmisión manual',
    'Transmision automatica (revision)': 'Transmisión automática (revisión)',
    'Correa de distribucion': 'Correa de distribución',
    'Liquido refrigerante': 'Líquido refrigerante',
    'Liquido de frenos': 'Líquido de frenos',
    'Neumaticos': 'Neumáticos',
    'Bateria 12V': 'Batería 12V',
    'Seguro del vehiculo': 'Seguro del vehículo',
    'ITV del vehiculo': 'ITV del vehículo',
    'ITV / verificacion del taximetro': 'Verificación del taxímetro',
    'Inspeccion tecnica autotaxi': 'Inspección técnica de autotaxi',
    'Presentacion de renta anual': 'Presentación de la renta anual',
};

export function nombreMantenimiento(nombre: string): string {
    return NOMBRE_LEGIBLE[nombre] ?? nombre;
}
