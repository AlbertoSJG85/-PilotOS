import { describe, it, expect } from 'vitest';
import { plantillaBienvenidaPatron, plantillaBienvenidaAsalariado, plantillaRecordatorioPrimerosPasos } from '../src/services/email-plantillas';
import { pasosPendientes } from '../src/services/recordatorioPrimerosPasos.service';

describe('bienvenida del dueño (2026-12-01)', () => {
    const p = plantillaBienvenidaPatron({ nombre: 'Ana <script>', telefono: '+34600000000', asalariados: [] });

    it('explica qué hace PilotOS y por dónde empezar, en HTML y en texto', () => {
        for (const t of [p.html, p.cuerpo]) {
            expect(t).toMatch(/hace por ti/i);
            expect(t).toContain('foto al ticket del taxímetro');
            expect(t).toMatch(/para empezar, 5 minutos/i);
            expect(t).toContain('gastos fijos');
            expect(t).toContain('ITV');
        }
    });

    it('escapa el nombre', () => {
        expect(p.html).not.toContain('<script>');
    });
});

describe('bienvenida del asalariado', () => {
    it('explica en tres pasos cómo hace su parte', () => {
        const a = plantillaBienvenidaAsalariado({ nombre: 'Luis', telefono: '+34600000001', responsable: 'Ana' });
        expect(a.html).toContain('Así de fácil es tu parte');
        expect(a.cuerpo).toContain('3. Revisa y envía');
    });
});

describe('recordatorio de primeros pasos', () => {
    it('solo lo que falta, en orden', () => {
        expect(pasosPendientes({ partes: 0, fijos: 0, itvConfigurada: false })).toEqual(['parte', 'fijos', 'itv']);
        expect(pasosPendientes({ partes: 3, fijos: 0, itvConfigurada: true })).toEqual(['fijos']);
        expect(pasosPendientes({ partes: 3, fijos: 2, itvConfigurada: true })).toEqual([]);
    });

    it('el correo nombra solo lo pendiente', () => {
        const r = plantillaRecordatorioPrimerosPasos({ nombre: 'Ana', pendientes: ['itv'] });
        expect(r.asunto).toBe('Tu PilotOS está casi listo');
        expect(r.html).toContain('Te queda una cosa');
        expect(r.html).toContain('Sube la foto de tu ITV');
        expect(r.html).not.toContain('Haz tu primer parte');
        expect(r.cuerpo).not.toContain('gastos fijos');
    });
});
