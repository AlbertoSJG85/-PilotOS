import { describe, it, expect } from 'vitest';
import { mesesDePeriodicidad, edadEnAnios } from '../src/lib/periodicidad';

const itv = (matric: string | null, hecha: string, personalizada?: number) =>
    mesesDePeriodicidad({
        nombreCatalogo: 'ITV del vehiculo',
        frecuenciaCatalogo: 12,
        frecuenciaPersonalizada: personalizada ?? null,
        fechaMatriculacion: matric ? new Date(matric) : null,
        fechaRealizacion: new Date(hecha),
    });

describe('ITV de autotaxi según la edad (DT-044)', () => {
    it('un taxi de 2018 pasa la ITV cada 6 meses en 2026', () => {
        expect(itv('2018-01-01', '2026-12-01')).toBe(6);
    });

    it('un taxi de 3 años la pasa cada año', () => {
        expect(itv('2023-05-10', '2026-12-01')).toBe(12);
    });

    it('el día que cumple 5 años ya es cada 6 meses; el día antes, cada año', () => {
        expect(itv('2021-12-01', '2026-12-01')).toBe(6);
        expect(itv('2021-12-02', '2026-12-01')).toBe(12);
    });

    it('si el dueño fijó su propia periodicidad, manda la suya', () => {
        expect(itv('2018-01-01', '2026-12-01', 12)).toBe(12);
    });

    it('sin año de matriculación se queda la del catálogo', () => {
        expect(itv(null, '2026-12-01')).toBe(12);
    });

    it('la regla solo toca la ITV del vehículo, no el taxímetro', () => {
        expect(mesesDePeriodicidad({
            nombreCatalogo: 'ITV / verificacion del taximetro',
            frecuenciaCatalogo: 12,
            fechaMatriculacion: new Date('2018-01-01'),
            fechaRealizacion: new Date('2026-12-01'),
        })).toBe(12);
    });

    it('edad en años cumplidos', () => {
        expect(edadEnAnios(new Date('2018-06-15'), new Date('2026-06-14'))).toBe(7);
        expect(edadEnAnios(new Date('2018-06-15'), new Date('2026-06-15'))).toBe(8);
    });
});
