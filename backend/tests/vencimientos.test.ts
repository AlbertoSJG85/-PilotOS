import { describe, it, expect } from 'vitest';
import { frasesDeVencimientos, MAX_VENCIMIENTOS } from '../src/lib/vencimientos';

const vehiculo = { matricula: '1234ABC', km_actuales: 184_560 };
const m = (nombre: string, fecha: string | null, km: number | null) => ({ catalogo: { nombre }, proxima_fecha: fecha ? new Date(fecha) : null, proximo_km: km, vehiculo });
const AHORA = new Date('2026-11-28T10:00:00Z');

describe('frasesDeVencimientos', () => {
    it('dice la fecha exacta y los días que faltan, con el nombre bien escrito', () => {
        expect(frasesDeVencimientos([m('ITV del vehiculo', '2026-12-10', null)], AHORA)).toEqual(['1234ABC · ITV del vehículo: vence el 10/12/2026 (en 12 días)']);
    });
    it('por km: lo que queda y lo que ya se pasó; lo pasado va primero', () => {
        expect(frasesDeVencimientos([m('Cambio de aceite y filtro', null, 185_110), m('Filtro de habitaculo / polen', null, 183_360)], AHORA)).toEqual([
            '1234ABC · Filtro de habitáculo / polen: tocaba a los 183.360 km (pasado en 1.200 km)',
            '1234ABC · Cambio de aceite y filtro: toca a los 185.110 km (quedan 550 km)',
        ]);
    });
    it('sin fecha ni km no se dice nada, y hay un tope', () => {
        expect(frasesDeVencimientos([m('Bateria 12V', null, null)], AHORA)).toEqual([]);
        expect(frasesDeVencimientos(Array.from({ length: 30 }, () => m('Seguro del vehiculo', '2027-05-01', null)), AHORA)).toHaveLength(MAX_VENCIMIENTOS);
    });
});
