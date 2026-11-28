/**
 * Los vencimientos del taxi en frases que GlorIA puede repetir tal cual (2026-11-28). PilotOS es el dueño del dato y de
 * cómo se dice: GlorIA no calcula fechas ni km.
 */
import { nombreMantenimiento } from './nombreMantenimiento';

export interface MantenimientoParaFrase {
    proxima_fecha: Date | null;
    proximo_km: number | null;
    catalogo: { nombre: string };
    vehiculo: { matricula: string; km_actuales: number };
}

export const MAX_VENCIMIENTOS = 12;

const DIA_MS = 86_400_000;
const miles = (n: number) => n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
/** Las fechas de vencimiento se guardan a medianoche UTC: se comparan y se escriben como día, sin hora. */
const fechaEs = (d: Date) => `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`;

export function frasesDeVencimientos(mantenimientos: MantenimientoParaFrase[], ahora = new Date()): string[] {
    const hoy = Date.parse(new Intl.DateTimeFormat('en-CA', { timeZone: 'Atlantic/Canary' }).format(ahora));
    return mantenimientos
        .filter((m) => m.proxima_fecha || m.proximo_km !== null)
        .map((m) => {
            const dias = m.proxima_fecha ? Math.round((Date.parse(m.proxima_fecha.toISOString().slice(0, 10)) - hoy) / DIA_MS) : null;
            const km = m.proximo_km !== null ? m.proximo_km - m.vehiculo.km_actuales : null;
            const partes: string[] = [];
            if (m.proxima_fecha && dias !== null) {
                partes.push(dias < 0 ? `venció el ${fechaEs(m.proxima_fecha)}` : `vence el ${fechaEs(m.proxima_fecha)} (${dias === 0 ? 'hoy' : dias === 1 ? 'mañana' : `en ${dias} días`})`);
            }
            if (m.proximo_km !== null && km !== null) {
                partes.push(km <= 0 ? `tocaba a los ${miles(m.proximo_km)} km (pasado en ${miles(-km)} km)` : `toca a los ${miles(m.proximo_km)} km (quedan ${miles(km)} km)`);
            }
            // Para ordenar: lo pasado primero; los km se ponderan como ~200 km al día.
            const urgencia = Math.min(dias ?? Infinity, km !== null ? km / 200 : Infinity);
            return { urgencia, texto: `${m.vehiculo.matricula} · ${nombreMantenimiento(m.catalogo.nombre)}: ${partes.join(' y ')}` };
        })
        .sort((a, b) => a.urgencia - b.urgencia)
        .slice(0, MAX_VENCIMIENTOS)
        .map((x) => x.texto);
}
