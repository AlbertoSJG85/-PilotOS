import { Router, Response } from 'express';
import { prisma } from '../lib/prisma';
import { requireAuth, requireClienteContext, requirePatron, isSameTenant, AuthRequest } from '../middleware/auth.middleware';
import { ponerAlDiaMantenimiento } from '../services/ponerAlDiaMantenimiento.service';

const router = Router();

const PERIODICIDADES = ['MENSUAL', 'TRIMESTRAL', 'SEMESTRAL', 'ANUAL'];

/** Importe válido: número finito mayor que cero. Un gasto de 0 € no es un gasto. */
function importeValido(v: unknown): number | null {
    const n = typeof v === 'string' ? Number(v.replace(',', '.')) : Number(v);
    return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
}

/** 'YYYY-MM-DD' → Date (UTC, sin hora). null si no es una fecha válida. */
function fechaDia(v: unknown): Date | null {
    if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(v)) return null;
    const d = new Date(`${v.slice(0, 10)}T00:00:00.000Z`);
    return Number.isNaN(d.getTime()) ? null : d;
}

function primeroDeMes(d: Date): Date {
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
}

// POST /api/gastos
// `mantenimientos` (opcional, 2026-12-01): ids de mantenimientos del vehículo
// que este gasto deja al día. Antes un gasto escrito a mano nunca tocaba los
// mantenimientos. Solo el patrón: es quien resuelve mantenimientos.
router.post('/', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
        if (!req.usuario?.cliente_id) { res.status(400).json({ status: 'FAIL', error: 'no_client_context' }); return; }
        const { vehiculo_id, tipo, descripcion, fecha, forma_pago, url_factura, mantenimientos, km } = req.body;
        if (!tipo || typeof descripcion !== 'string' || !descripcion.trim() || !fecha) {
            res.status(400).json({ status: 'FAIL', error: 'missing_fields' });
            return;
        }
        const importe = importeValido(req.body.importe);
        if (importe === null) {
            res.status(400).json({ status: 'FAIL', error: 'importe_invalido', message: 'El importe tiene que ser mayor que 0.' });
            return;
        }

        const idsMantenimiento: string[] = Array.isArray(mantenimientos)
            ? mantenimientos.filter((x: unknown): x is string => typeof x === 'string')
            : [];
        if (idsMantenimiento.length > 0) {
            if (!req.usuario.es_patron && req.usuario.role !== 'admin') {
                res.status(403).json({ status: 'FAIL', error: 'patron_required' }); return;
            }
            if (!vehiculo_id) {
                res.status(400).json({ status: 'FAIL', error: 'vehiculo_requerido', message: 'Elige el vehículo para poner al día sus mantenimientos.' }); return;
            }
        }

        let vehiculo: { cliente_id: string; km_actuales: number } | null = null;
        if (vehiculo_id) {
            vehiculo = await prisma.vehiculo.findUnique({ where: { id: vehiculo_id }, select: { cliente_id: true, km_actuales: true } });
            if (!vehiculo || !isSameTenant(req, vehiculo.cliente_id)) {
                res.status(404).json({ status: 'FAIL', error: 'vehiculo_not_found' }); return;
            }
        }

        const kmNum = Number(km);
        const kmGasto = Number.isFinite(kmNum) && kmNum > 0 ? Math.round(kmNum) : (vehiculo?.km_actuales ?? 0);
        const fechaGasto = new Date(fecha);
        const descripcionLimpia = descripcion.trim();

        const { gasto, puestosAlDia } = await prisma.$transaction(async (tx) => {
            const g = await tx.gasto.create({
                data: { cliente_id: req.usuario!.cliente_id!, vehiculo_id: vehiculo_id || null, tipo, descripcion: descripcionLimpia, importe, fecha: fechaGasto, forma_pago: forma_pago || null, url_factura: url_factura || null, estado: 'REGISTRADO' },
            });
            const nombres: string[] = [];
            for (const id of idsMantenimiento) {
                const r = await ponerAlDiaMantenimiento(tx, {
                    mantenimientoId: id,
                    vehiculoId: vehiculo_id,
                    fecha: fechaGasto,
                    km: kmGasto,
                    detalle: `${descripcionLimpia} — según gasto registrado a mano`,
                });
                if (r) nombres.push(r.nombre);
            }
            await tx.ledgerEvento.create({
                data: { tipo_evento: 'GASTO_REGISTRADO', source: 'PILOTOS', dedupe_key: `gasto-${g.id}`, datos: { gasto_id: g.id, tipo, importe, origen: 'FRONTEND', mantenimientos_al_dia: nombres } },
            });
            return { gasto: g, puestosAlDia: nombres };
        });

        res.status(201).json({ status: 'OK', data: gasto, mantenimientos_al_dia: puestosAlDia });
    } catch (err: any) {
        console.error('[GASTOS] Error:', err.message);
        res.status(500).json({ status: 'FAIL', error: 'server_error' });
    }
});

// GET /api/gastos
router.get('/', requireAuth, requireClienteContext, async (req: AuthRequest, res: Response) => {
    try {
        const { vehiculo_id, tipo, desde, hasta } = req.query;
        const where: any = {};
        if (req.usuario?.role !== 'admin') where.cliente_id = req.usuario!.cliente_id;
        if (vehiculo_id) where.vehiculo_id = vehiculo_id;
        if (tipo) where.tipo = tipo;
        if (desde || hasta) {
            where.fecha = {};
            if (desde) where.fecha.gte = new Date(desde as string);
            if (hasta) where.fecha.lte = new Date(hasta as string);
        }

        const gastos = await prisma.gasto.findMany({ where, orderBy: { fecha: 'desc' } });
        const totales = await prisma.gasto.groupBy({ by: ['tipo'], _sum: { importe: true }, where });

        res.json({ status: 'OK', data: gastos, totales });
    } catch (err: any) {
        console.error('[GASTOS] Error:', err.message);
        res.status(500).json({ status: 'FAIL', error: 'server_error' });
    }
});

// GET /api/gastos/resumen
router.get('/resumen', requireAuth, requireClienteContext, async (req: AuthRequest, res: Response) => {
    try {
        const where: any = {};
        if (req.usuario?.role !== 'admin') where.cliente_id = req.usuario!.cliente_id;

        const porTipo = await prisma.gasto.groupBy({ by: ['tipo'], _sum: { importe: true }, _count: { id: true }, where });
        const total = await prisma.gasto.aggregate({ _sum: { importe: true }, _count: { id: true }, where });

        res.json({ status: 'OK', porTipo, total: { importe: total._sum.importe || 0, cantidad: total._count.id || 0 } });
    } catch (err: any) {
        console.error('[GASTOS] Error resumen:', err.message);
        res.status(500).json({ status: 'FAIL', error: 'server_error' });
    }
});

// GET /api/gastos/fijos
// Vigentes y dados de baja (2026-12-01): los de baja se enseñan aparte porque
// siguen contando en los meses anteriores a su baja.
router.get('/fijos', requireAuth, requireClienteContext, async (req: AuthRequest, res: Response) => {
    try {
        const where: any = { OR: [{ activo: true }, { fecha_baja: { not: null } }] };
        if (req.usuario?.role !== 'admin') where.cliente_id = req.usuario!.cliente_id;
        const gastosFijos = await prisma.gastoFijo.findMany({
            where,
            include: { vehiculo: { select: { matricula: true } } },
            orderBy: [{ created_at: 'asc' }, { descripcion: 'asc' }, { id: 'asc' }],
        });
        res.json({ status: 'OK', data: gastosFijos });
    } catch (err: any) {
        console.error('[GASTOS] Error fijos:', err.message);
        res.status(500).json({ status: 'FAIL', error: 'server_error' });
    }
});

// POST /api/gastos/fijos — Fase 3 RBAC: solo el patron puede crear gastos fijos.
// 2026-12-01: se puede añadir en cualquier momento (no solo en el onboarding),
// con nombre e importe obligatorios y el mes desde el que cuenta.
router.post('/fijos', requireAuth, requirePatron, async (req: AuthRequest, res: Response) => {
    try {
        if (!req.usuario?.cliente_id) { res.status(400).json({ status: 'FAIL', error: 'no_client_context' }); return; }
        const { vehiculo_id, tipo, periodicidad } = req.body;
        const descripcion = typeof req.body.descripcion === 'string' ? req.body.descripcion.trim() : '';
        const importe = importeValido(req.body.importe);
        if (!descripcion) { res.status(400).json({ status: 'FAIL', error: 'descripcion_requerida', message: 'Ponle un nombre al gasto.' }); return; }
        if (importe === null) { res.status(400).json({ status: 'FAIL', error: 'importe_invalido', message: 'El importe tiene que ser mayor que 0.' }); return; }
        if (!PERIODICIDADES.includes(periodicidad)) { res.status(400).json({ status: 'FAIL', error: 'periodicidad_invalida' }); return; }
        // Desde qué mes cuenta. Por defecto, el mes en curso: la cuota de un
        // coche comprado hoy no puede restar en los meses de antes.
        const fechaInicio = primeroDeMes(fechaDia(req.body.fecha_inicio) ?? new Date());

        if (vehiculo_id) {
            const v = await prisma.vehiculo.findUnique({ where: { id: vehiculo_id }, select: { cliente_id: true } });
            if (!v || !isSameTenant(req, v.cliente_id)) {
                res.status(404).json({ status: 'FAIL', error: 'vehiculo_not_found' }); return;
            }
        }

        const gf = await prisma.$transaction(async (tx) => {
            const creado = await tx.gastoFijo.create({
                data: { cliente_id: req.usuario!.cliente_id!, vehiculo_id: vehiculo_id || null, tipo: tipo || 'OTRO', descripcion, importe, periodicidad, fecha_inicio: fechaInicio },
            });
            await tx.ledgerEvento.create({
                data: { tipo_evento: 'GASTO_FIJO_CREADO', source: 'PILOTOS', dedupe_key: `gf-create-${creado.id}`, datos: { gasto_fijo_id: creado.id, descripcion, importe, periodicidad, fecha_inicio: fechaInicio.toISOString().slice(0, 10), usuario_id: req.usuario?.id } },
            });
            return creado;
        });
        res.status(201).json({ status: 'OK', data: gf });
    } catch (err: any) {
        console.error('[GASTOS] Error creando fijo:', err.message);
        res.status(500).json({ status: 'FAIL', error: 'server_error' });
    }
});

// PUT /api/gastos/fijos/:id — Editar gasto fijo (Solo Patrón)
// `activo` ya no se cambia aquí (2026-12-01): para quitar un fijo están «Dar
// de baja» (deja de contar desde un mes) y «Borrar» (era un error). Un
// interruptor activo/inactivo sin fecha borraba también lo ya pagado.
router.put('/fijos/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
        if (!req.usuario?.es_patron && req.usuario?.role !== 'admin') {
            res.status(403).json({ status: 'FAIL', error: 'forbidden', message: 'Solo el patron puede editar gastos fijos' });
            return;
        }

        const { tipo, descripcion, periodicidad } = req.body;
        let importe: number | undefined;
        if (req.body.importe !== undefined) {
            const v = importeValido(req.body.importe);
            if (v === null) { res.status(400).json({ status: 'FAIL', error: 'importe_invalido', message: 'El importe tiene que ser mayor que 0.' }); return; }
            importe = v;
        }
        if (periodicidad !== undefined && !PERIODICIDADES.includes(periodicidad)) {
            res.status(400).json({ status: 'FAIL', error: 'periodicidad_invalida' }); return;
        }

        const updated = await prisma.$transaction(async (tx) => {
            const current = await tx.gastoFijo.findUnique({ where: { id: req.params.id } });
            if (!current) throw new Error('not_found');
            if (!isSameTenant(req, current.cliente_id)) throw new Error('forbidden');

            const gf = await tx.gastoFijo.update({
                where: { id: req.params.id },
                data: {
                    tipo: tipo || undefined,
                    descripcion: typeof descripcion === 'string' && descripcion.trim() ? descripcion.trim() : undefined,
                    importe,
                    periodicidad: periodicidad || undefined,
                }
            });

            await tx.ledgerEvento.create({
                data: {
                    tipo_evento: 'GASTO_FIJO_ACTUALIZADO',
                    source: 'PILOTOS',
                    dedupe_key: `gf-update-${gf.id}-${Date.now()}`,
                    datos: {
                        gasto_fijo_id: gf.id,
                        cambios: req.body,
                        usuario_id: req.usuario?.id
                    }
                }
            });

            return gf;
        });

        res.json({ status: 'OK', data: updated });
    } catch (err: any) {
        if (err.message === 'not_found') return res.status(404).json({ status: 'FAIL', error: 'not_found' });
        if (err.message === 'forbidden') return res.status(403).json({ status: 'FAIL', error: 'forbidden' });
        console.error('[GASTOS] Error actualizando fijo:', err.message);
        res.status(500).json({ status: 'FAIL', error: 'server_error' });
    }
});

/** Carga un gasto fijo del mismo cliente o responde 404. */
async function fijoDelCliente(req: AuthRequest, res: Response) {
    const gf = await prisma.gastoFijo.findUnique({ where: { id: req.params.id } });
    if (!gf || !isSameTenant(req, gf.cliente_id)) {
        res.status(404).json({ status: 'FAIL', error: 'not_found' });
        return null;
    }
    return gf;
}

// POST /api/gastos/fijos/:id/baja — Deja de ser fijo (2026-12-01).
// Cuenta hasta el mes de `fecha` incluido; lo de antes se queda porque se
// pagó de verdad. Por defecto, el mes en curso.
router.post('/fijos/:id/baja', requireAuth, requirePatron, async (req: AuthRequest, res: Response) => {
    try {
        const gf = await fijoDelCliente(req, res);
        if (!gf) return;
        const fechaBaja = fechaDia(req.body?.fecha) ?? new Date();
        if (gf.fecha_inicio && primeroDeMes(fechaBaja) < primeroDeMes(gf.fecha_inicio)) {
            res.status(400).json({ status: 'FAIL', error: 'baja_antes_de_inicio', message: 'La baja no puede ser anterior al mes en que empezó. Si fue un error, bórralo.' });
            return;
        }
        const actualizado = await prisma.$transaction(async (tx) => {
            const r = await tx.gastoFijo.update({ where: { id: gf.id }, data: { activo: false, fecha_baja: fechaBaja } });
            await tx.ledgerEvento.create({
                data: { tipo_evento: 'GASTO_FIJO_BAJA', source: 'PILOTOS', dedupe_key: `gf-baja-${gf.id}-${Date.now()}`, datos: { gasto_fijo_id: gf.id, fecha_baja: fechaBaja.toISOString().slice(0, 10), usuario_id: req.usuario?.id } },
            });
            return r;
        });
        res.json({ status: 'OK', data: actualizado });
    } catch (err: any) {
        console.error('[GASTOS] Error dando de baja fijo:', err.message);
        res.status(500).json({ status: 'FAIL', error: 'server_error' });
    }
});

// DELETE /api/gastos/fijos/:id — Borrar un fijo metido por error (2026-12-01).
// Desaparece de todos los meses, como si no hubiera existido. Queda constancia
// en el registro de eventos con lo que tenía.
router.delete('/fijos/:id', requireAuth, requirePatron, async (req: AuthRequest, res: Response) => {
    try {
        const gf = await fijoDelCliente(req, res);
        if (!gf) return;
        await prisma.$transaction(async (tx) => {
            await tx.gastoFijo.delete({ where: { id: gf.id } });
            await tx.ledgerEvento.create({
                data: { tipo_evento: 'GASTO_FIJO_BORRADO', source: 'PILOTOS', dedupe_key: `gf-delete-${gf.id}`, datos: { gasto_fijo_id: gf.id, descripcion: gf.descripcion, importe: gf.importe.toString(), periodicidad: gf.periodicidad, usuario_id: req.usuario?.id } },
            });
        });
        res.json({ status: 'OK' });
    } catch (err: any) {
        console.error('[GASTOS] Error borrando fijo:', err.message);
        res.status(500).json({ status: 'FAIL', error: 'server_error' });
    }
});

/** Carga un gasto del mismo cliente o responde 404. */
async function gastoDelCliente(req: AuthRequest, res: Response) {
    const g = await prisma.gasto.findUnique({ where: { id: req.params.id } });
    if (!g || !isSameTenant(req, g.cliente_id)) {
        res.status(404).json({ status: 'FAIL', error: 'not_found' });
        return null;
    }
    return g;
}

// PUT /api/gastos/:id — Corregir un gasto (2026-12-01). Solo el patrón.
router.put('/:id', requireAuth, requirePatron, async (req: AuthRequest, res: Response) => {
    try {
        const g = await gastoDelCliente(req, res);
        if (!g) return;
        const data: { importe?: number; descripcion?: string; tipo?: string; fecha?: Date } = {};
        if (req.body.importe !== undefined) {
            const v = importeValido(req.body.importe);
            if (v === null) { res.status(400).json({ status: 'FAIL', error: 'importe_invalido', message: 'El importe tiene que ser mayor que 0.' }); return; }
            data.importe = v;
        }
        if (typeof req.body.descripcion === 'string') {
            if (!req.body.descripcion.trim()) { res.status(400).json({ status: 'FAIL', error: 'descripcion_requerida', message: 'Ponle un nombre al gasto.' }); return; }
            data.descripcion = req.body.descripcion.trim();
        }
        if (typeof req.body.tipo === 'string' && req.body.tipo) data.tipo = req.body.tipo;
        if (req.body.fecha !== undefined) {
            const f = fechaDia(req.body.fecha);
            if (!f) { res.status(400).json({ status: 'FAIL', error: 'fecha_invalida' }); return; }
            data.fecha = f;
        }
        const actualizado = await prisma.$transaction(async (tx) => {
            const r = await tx.gasto.update({ where: { id: g.id }, data });
            await tx.ledgerEvento.create({
                data: {
                    tipo_evento: 'GASTO_ACTUALIZADO', source: 'PILOTOS', dedupe_key: `gasto-update-${g.id}-${Date.now()}`,
                    datos: { gasto_id: g.id, antes: { importe: g.importe.toString(), descripcion: g.descripcion, tipo: g.tipo, fecha: g.fecha.toISOString().slice(0, 10) }, cambios: req.body, usuario_id: req.usuario?.id },
                },
            });
            return r;
        });
        res.json({ status: 'OK', data: actualizado });
    } catch (err: any) {
        console.error('[GASTOS] Error actualizando gasto:', err.message);
        res.status(500).json({ status: 'FAIL', error: 'server_error' });
    }
});

// DELETE /api/gastos/:id — Borrar un gasto (2026-12-01). Solo el patrón.
// Si el gasto salió de una factura, la factura se queda en Documentos (sin
// gasto enlazado). Los mantenimientos que ese gasto puso al día NO se tocan:
// el trabajo se hizo aunque el gasto estuviera mal apuntado.
router.delete('/:id', requireAuth, requirePatron, async (req: AuthRequest, res: Response) => {
    try {
        const g = await gastoDelCliente(req, res);
        if (!g) return;
        await prisma.$transaction(async (tx) => {
            await tx.documento.updateMany({ where: { gasto_id: g.id }, data: { gasto_id: null } });
            await tx.gasto.delete({ where: { id: g.id } });
            await tx.ledgerEvento.create({
                data: { tipo_evento: 'GASTO_BORRADO', source: 'PILOTOS', dedupe_key: `gasto-delete-${g.id}`, datos: { gasto_id: g.id, tipo: g.tipo, descripcion: g.descripcion, importe: g.importe.toString(), fecha: g.fecha.toISOString().slice(0, 10), usuario_id: req.usuario?.id } },
            });
        });
        res.json({ status: 'OK' });
    } catch (err: any) {
        console.error('[GASTOS] Error borrando gasto:', err.message);
        res.status(500).json({ status: 'FAIL', error: 'server_error' });
    }
});

export default router;
