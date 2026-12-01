/**
 * Gastos fijos: sugerencias y avisos comunes al onboarding y a Gastos (2026-12-01).
 *
 * Pocas sugerencias a propósito: son atajos para rellenar, no una lista
 * cerrada. Cualquier otro se escribe a mano.
 */

export interface SugerenciaFijo {
  descripcion: string;
  tipo: string;
  periodicidad: 'MENSUAL' | 'TRIMESTRAL' | 'SEMESTRAL' | 'ANUAL';
}

export const SUGERENCIAS_FIJOS: SugerenciaFijo[] = [
  { descripcion: 'Cuota de autónomo', tipo: 'AUTONOMO', periodicidad: 'MENSUAL' },
  { descripcion: 'Seguro del taxi', tipo: 'SEGURO', periodicidad: 'ANUAL' },
  { descripcion: 'Gestoría', tipo: 'OTRO', periodicidad: 'MENSUAL' },
  { descripcion: 'Emisora', tipo: 'EMISORA', periodicidad: 'MENSUAL' },
  { descripcion: 'Cuota del coche', tipo: 'OTRO', periodicidad: 'MENSUAL' },
];

export const PERIODICIDADES_FIJO: { valor: SugerenciaFijo['periodicidad']; etiqueta: string }[] = [
  { valor: 'MENSUAL', etiqueta: 'Al mes' },
  { valor: 'TRIMESTRAL', etiqueta: 'Al trimestre' },
  { valor: 'SEMESTRAL', etiqueta: 'Al semestre' },
  { valor: 'ANUAL', etiqueta: 'Al año' },
];

export function etiquetaPeriodicidad(p: string): string {
  return PERIODICIDADES_FIJO.find((x) => x.valor === p)?.etiqueta.toLowerCase() ?? p.toLowerCase();
}

/**
 * ¿Parece un impuesto? El Modelo 131, el IGIC o la renta se pagan a Hacienda
 * por trimestre o por año y dependen de lo que se factura: no son un gasto
 * fijo del negocio. Solo avisa; no bloquea.
 */
export function pareceImpuesto(descripcion: string): boolean {
  const t = descripcion
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
  return /\b(mod(elo)?\.?\s*(1[0-9]{2}|3[0-9]{2})|1[23]0|303|igic|iva|irpf|renta|impuestos?|hacienda|tributos?)\b/.test(t);
}

export const AVISO_IMPUESTO =
  'Esto parece un impuesto (se paga a Hacienda por trimestre o por año y depende de lo que factures). No es un gasto fijo: mejor no lo pongas aquí.';

/** 'YYYY-MM' del mes en curso, para los selectores de mes. */
export function mesActualIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** «noviembre de 2026» a partir de una fecha ISO. */
export function nombreMes(fechaIso: string): string {
  return new Date(fechaIso).toLocaleDateString('es-ES', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}
