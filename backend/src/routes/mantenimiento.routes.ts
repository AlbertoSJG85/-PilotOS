import { Router, Response } from 'express';
import { prisma } from '../lib/prisma';
import { requireAuth, requirePatron, requireClienteContext, isSameTenant, AuthRequest } from '../middleware/auth.middleware';
import { sumarMeses } from '../lib/fechas';
import { mesesDePeriodicidad } from '../lib/periodicidad';
import { resolverPreferenciasAvisos } from '../services/mantenimientoAlertas.service';

const router = Router();

// Sin auth (usado antes de que exista sesion). Por eso SOLO el catalogo
// global: un endpoint publico no puede devolver el mantenimiento
// personalizado de un cliente (2026-08-13, ver POST .../personalizado).
router.get('/catalogo', async (_req: any, res: Response) => {
    try {
        const catalogo = await prisma.mantenimientoCatalogo.findMany({ where: { activo: true, cliente_id: null }, orderBy: { tipo: 'asc' } });
        res.json({ status: 'OK', data: catalogo });
    } catch (err: any) { res.status(500).json({ status: 'FAIL', error: 'server_error' }); }
});

// GET /api/mantenimientos/preferencias-avisos — Fase 6 M8 (2026-07-24).
// Devuelve las preferencias efectivas (ya con los valores por defecto
// aplicados) del cliente del usuario autenticado.
router.get('/preferencias-avisos', requireAuth, requireClienteContext, async (req: AuthRequest, res: Response) => {
    try {
        const cliente = await prisma.cliente.findUnique({ where: { id: req.usuario!.cliente_id! }, select: { preferencias_avisos: true } });
        res.json({ status: 'OK', data: resolverPreferenciasAvisos(cliente?.preferencias_avisos) });
    } catch (err: any) { res.status(500).json({ status: 'FAIL', error: 'server_error' }); }
});

// PUT /api/mantenimientos/preferencias-avisos — Solo patron.
router.put('/preferencias-avisos', requireAuth, requireClienteContext, requirePatron, async (req: AuthRequest, res: Response) => {
    try {
        const resueltas = resolverPreferenciasAvisos(req.body);
        await prisma.cliente.update({
            where: { id: req.usuario!.cliente_id! },
            data: { preferencias_avisos: resueltas as any },
        });
        res.json({ status: 'OK', data: resueltas });
    } catch (err: any) { res.status(500).json({ status: 'FAIL', error: 'server_error' }); }
});

router.get('/vehiculo/:vehiculoId', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
        const vehiculoCheck = await prisma.vehiculo.findUnique({ where: { id: req.params.vehiculoId }, select: { cliente_id: true, km_actuales: true } });
        if (!vehiculoCheck || !isSameTenant(req, vehiculoCheck.cliente_id)) {
            res.status(404).json({ status: 'FAIL', error: 'not_found' }); return;
        }
        const { soloActivos } = req.query;
        const where: any = { vehiculo_id: req.params.vehiculoId };
        if (soloActivos === 'true') {
            where.OR = [{ ultima_ejecucion_km: { not: null } }, { estado: { in: ['PENDIENTE', 'VENCIDO'] } }];
        }
        const mantenimientos = await prisma.mantenimientoVehiculo.findMany({ where, include: { catalogo: true }, orderBy: { estado: 'asc' } });

        // Fase 6, M5: recalculo en el momento de la lectura (ver comentario
        // equivalente en /vehiculo/:vehiculoId/proximos).
        const ahora = new Date();
        const data = mantenimientos.map((m) => {
            const vencidoPorKm = m.proximo_km != null && m.proximo_km <= vehiculoCheck.km_actuales;
            const vencidoPorFecha = m.proxima_fecha != null && m.proxima_fecha <= ahora;
            return { ...m, vencido_real: vencidoPorKm || vencidoPorFecha };
        });

        res.json({ status: 'OK', data });
    } catch (err: any) { res.status(500).json({ status: 'FAIL', error: 'server_error' }); }
});

router.get('/vehiculo/:vehiculoId/proximos', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
        const vehiculo = await prisma.vehiculo.findUnique({ where: { id: req.params.vehiculoId } });
        if (!vehiculo || !isSameTenant(req, vehiculo.cliente_id)) {
            res.status(404).json({ status: 'FAIL', error: 'not_found' }); return;
        }

        const kmUmbral = vehiculo.km_actuales + 1000;
        const fechaUmbral = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
        const proximos = await prisma.mantenimientoVehiculo.findMany({
            where: { vehiculo_id: req.params.vehiculoId, activo: true, OR: [{ proximo_km: { lte: kmUmbral } }, { proxima_fecha: { lte: fechaUmbral } }], estado: { not: 'RESUELTO' } },
            include: { catalogo: true },
        });

        // Fase 6 (2026-07-24), M5: el estado guardado en BD solo se actualiza
        // a VENCIDO cuando corre el cron diario. Si el cron no ha corrido
        // todavia (o fallo), un mantenimiento realmente vencido podia seguir
        // mostrando PENDIENTE. Se recalcula aqui en el momento de la lectura,
        // sin depender del cron, y se expone junto al estado persistido.
        const ahora = new Date();
        const data = proximos.map((m) => {
            const vencidoPorKm = m.proximo_km != null && m.proximo_km <= vehiculo.km_actuales;
            const vencidoPorFecha = m.proxima_fecha != null && m.proxima_fecha <= ahora;
            return { ...m, vencido_real: vencidoPorKm || vencidoPorFecha };
        });

        res.json({ status: 'OK', data, km_actuales: vehiculo.km_actuales });
    } catch (err: any) { res.status(500).json({ status: 'FAIL', error: 'server_error' }); }
});

// POST /api/mantenimientos/vehiculo/:vehiculoId/personalizado — 2026-08-13.
//
// El catalogo global (seed.ts) es el mismo para todos, pero el papeleo del
// taxi varia por ayuntamiento: lo que a Alberto le exige el suyo no tiene
// por que aplicarle a otro cliente. Esto crea un mantenimiento SOLO para el
// cliente autenticado (`MantenimientoCatalogo.cliente_id`) y lo engancha de
// inmediato al vehiculo indicado — no aparece en el catalogo de nadie mas,
// ni se hereda en el onboarding de otro cliente (ver onboarding.routes.ts).
//
// Para "quitar" uno que no aplica (global o propio) ya existe PUT /:id con
// `activo: false` — desactiva el enganche a ESE vehiculo sin tocar el
// catalogo. Aqui solo hace falta anadir lo que falta.
router.post('/vehiculo/:vehiculoId/personalizado', requireAuth, requireClienteContext, requirePatron, async (req: AuthRequest, res: Response) => {
    try {
        const vehiculo = await prisma.vehiculo.findUnique({ where: { id: req.params.vehiculoId } });
        if (!vehiculo || !isSameTenant(req, vehiculo.cliente_id)) {
            res.status(404).json({ status: 'FAIL', error: 'not_found' }); return;
        }

        const { nombre, tipo, frecuencia_km, frecuencia_meses } = req.body as {
            nombre?: string; tipo?: string; frecuencia_km?: number; frecuencia_meses?: number;
        };
        if (!nombre || !nombre.trim()) {
            res.status(400).json({ status: 'FAIL', error: 'falta_nombre' }); return;
        }
        const tiposValidos = ['POR_KILOMETRAJE', 'POR_FECHA', 'SEGUN_USO'];
        if (!tipo || !tiposValidos.includes(tipo)) {
            res.status(400).json({ status: 'FAIL', error: 'tipo_invalido', tipos_validos: tiposValidos }); return;
        }
        if (tipo === 'POR_KILOMETRAJE' && !frecuencia_km) {
            res.status(400).json({ status: 'FAIL', error: 'falta_frecuencia_km' }); return;
        }
        if (tipo === 'POR_FECHA' && !frecuencia_meses) {
            res.status(400).json({ status: 'FAIL', error: 'falta_frecuencia_meses' }); return;
        }

        const clienteId = req.usuario!.cliente_id!;
        const nombreLimpio = nombre.trim();

        // No dos mantenimientos con el mismo nombre para el mismo cliente
        // (el catalogo global ya no puede chocar: es otro cliente_id).
        const existente = await prisma.mantenimientoCatalogo.findUnique({
            where: { nombre_cliente_id: { nombre: nombreLimpio, cliente_id: clienteId } },
        });
        if (existente) {
            res.status(409).json({ status: 'FAIL', error: 'ya_existe', catalogo_id: existente.id }); return;
        }

        const resultado = await prisma.$transaction(async (tx) => {
            const item = await tx.mantenimientoCatalogo.create({
                data: {
                    nombre: nombreLimpio,
                    tipo,
                    frecuencia_km: tipo === 'POR_KILOMETRAJE' ? frecuencia_km : null,
                    frecuencia_meses: tipo === 'POR_FECHA' ? frecuencia_meses : null,
                    cliente_id: clienteId,
                },
            });

            const mantenimiento = await tx.mantenimientoVehiculo.create({
                data: {
                    vehiculo_id: vehiculo.id,
                    catalogo_id: item.id,
                    // 2026-12-01: sin próximo hasta que se diga cuándo se hizo
                    // (igual que en el alta): crear uno no es haberlo hecho hoy.
                    proximo_km: null,
                    proxima_fecha: null,
                },
                include: { catalogo: true },
            });

            return mantenimiento;
        });

        res.status(201).json({ status: 'OK', data: resultado });
    } catch (err: any) {
        console.error('[MANTENIMIENTOS] Error creando personalizado:', err.message);
        res.status(500).json({ status: 'FAIL', error: 'server_error' });
    }
});

// POST /api/mantenimientos/:id/resolver — Resolver mantenimiento (DT-012: transaccion)
// Fase 3 RBAC: solo el patron resuelve mantenimientos (decision conservadora;
// pendiente de confirmar con Alberto si un asalariado deberia poder marcarlo
// resuelto sin poder editar frecuencia/config).
router.post('/:id/resolver', requireAuth, requirePatron, async (req: AuthRequest, res: Response) => {
    try {
        const { km_ejecucion, fecha_factura, url_factura, importe } = req.body;
        const mant = await prisma.mantenimientoVehiculo.findUnique({ where: { id: req.params.id }, include: { catalogo: true, vehiculo: true } });
        if (!mant || !isSameTenant(req, mant.vehiculo.cliente_id)) {
            res.status(404).json({ status: 'FAIL', error: 'not_found' }); return;
        }

        const km = km_ejecucion || mant.vehiculo.km_actuales;
        const frecKm = mant.frecuencia_km_personalizada || mant.frecuencia_aprendida || mant.catalogo.frecuencia_km;
        const fechaEjecucion = fecha_factura ? new Date(fecha_factura) : new Date();
        const frecMeses = mesesDePeriodicidad({
            nombreCatalogo: mant.catalogo.nombre,
            frecuenciaCatalogo: mant.catalogo.frecuencia_meses,
            frecuenciaPersonalizada: mant.frecuencia_meses_personalizada,
            fechaMatriculacion: mant.vehiculo.fecha_matriculacion,
            fechaRealizacion: fechaEjecucion,
        });

        const proximoKm = frecKm ? km + frecKm : null;
        const proximaFecha = frecMeses ? sumarMeses(fechaEjecucion, frecMeses) : null;

        // Fase 6 (2026-07-24): si el mantenimiento es recurrente (tiene
        // frecuencia por km o por meses), vuelve a PENDIENTE con el siguiente
        // umbral en vez de quedar en RESUELTO para siempre. Antes, el
        // scheduler solo consultaba PENDIENTE/VENCIDO y el endpoint de
        // "proximos" excluia expresamente RESUELTO, asi que tras el primer
        // cambio de aceite/ITV el siguiente vencimiento nunca volvia a
        // aparecer. Si NO hay frecuencia (catalogo "SEGUN USO" sin km/meses),
        // no hay nada que recurrir y queda RESUELTO (comportamiento anterior).
        const tieneRecurrencia = proximoKm !== null || proximaFecha !== null;

        const result = await prisma.$transaction(async (tx) => {
            const updated = await tx.mantenimientoVehiculo.update({
                where: { id: req.params.id },
                data: {
                    ultima_ejecucion_km: km,
                    ultima_ejecucion_fecha: fechaEjecucion,
                    proximo_km: proximoKm,
                    proxima_fecha: proximaFecha,
                    estado: tieneRecurrencia ? 'PENDIENTE' : 'RESUELTO',
                    // Nuevo ciclo: se resetea el dedupe de avisos para que el
                    // proximo umbral (1000km, 30 dias, etc.) pueda notificar.
                    ultimo_nivel_aviso_km: null,
                    ultimo_nivel_aviso_dias: null,
                },
            });

            // Seguimiento
            await tx.seguimientoMantenimiento.create({
                data: { mantenimiento_vehiculo_id: mant.id, accion: 'RESUELTO', detalle: mant.catalogo.nombre, km_en_momento: km },
            });

            // Gasto si hay factura
            if (url_factura && req.usuario?.cliente_id) {
                await tx.gasto.create({
                    data: { cliente_id: req.usuario.cliente_id, vehiculo_id: mant.vehiculo_id, tipo: 'MANTENIMIENTO', descripcion: mant.catalogo.nombre, importe: importe || 0, fecha: new Date(), url_factura },
                });
            }

            return updated;
        });

        res.json({ status: 'OK', data: result, evento: 'E-MT-003' });
    } catch (err: any) {
        console.error('[MANTENIMIENTO] Error resolviendo:', err.message);
        res.status(500).json({ status: 'FAIL', error: 'server_error' });
    }
});

// Fase 3 RBAC: solo el patron ajusta la frecuencia aprendida de un mantenimiento.
router.post('/:id/aprender', requireAuth, requirePatron, async (req: AuthRequest, res: Response) => {
    try {
        const { frecuencia_aprendida } = req.body;
        const mantCheck = await prisma.mantenimientoVehiculo.findUnique({ where: { id: req.params.id }, include: { vehiculo: { select: { cliente_id: true } } } });
        if (!mantCheck || !isSameTenant(req, mantCheck.vehiculo.cliente_id)) {
            res.status(404).json({ status: 'FAIL', error: 'not_found' }); return;
        }
        const updated = await prisma.$transaction(async (tx) => {
            const m = await tx.mantenimientoVehiculo.update({ where: { id: req.params.id }, data: { frecuencia_aprendida } });
            await tx.seguimientoMantenimiento.create({
                data: { mantenimiento_vehiculo_id: req.params.id, accion: 'FRECUENCIA_ACTUALIZADA', detalle: `Nueva frecuencia: ${frecuencia_aprendida} km` },
            });
            return m;
        });
        res.json({ status: 'OK', data: updated, evento: 'E-MT-004' });
    } catch (err: any) { res.status(500).json({ status: 'FAIL', error: 'server_error' }); }
});

// PUT /api/mantenimientos/:id — Editar configuración de mantenimiento (Solo Patrón)
router.put('/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
        if (!req.usuario?.es_patron && req.usuario?.role !== 'admin') {
            res.status(403).json({ status: 'FAIL', error: 'forbidden', message: 'Solo el patron puede editar mantenimientos' });
            return;
        }

        const mantCheck = await prisma.mantenimientoVehiculo.findUnique({ where: { id: req.params.id }, include: { vehiculo: { select: { cliente_id: true } } } });
        if (!mantCheck || !isSameTenant(req, mantCheck.vehiculo.cliente_id)) {
            res.status(404).json({ status: 'FAIL', error: 'not_found' }); return;
        }

        const {
            activo,
            frecuencia_km_personalizada,
            frecuencia_meses_personalizada,
            proximo_km,
            proxima_fecha,
            ultima_ejecucion_km,
            ultima_ejecucion_fecha
        } = req.body;

        const updated = await prisma.$transaction(async (tx) => {
            const current = await tx.mantenimientoVehiculo.findUnique({
                where: { id: req.params.id },
                include: { catalogo: true, vehiculo: { select: { fecha_matriculacion: true } } },
            });
            if (!current) throw new Error('not_found');

            let newProximoKm = proximo_km !== undefined ? proximo_km : undefined;
            let newProximaFecha = proxima_fecha !== undefined ? (proxima_fecha ? new Date(proxima_fecha) : null) : undefined;

            // Recalcular Km si cambia frecuencia o última ejecución y NO se manda próximo km explícito
            if (proximo_km === undefined && (frecuencia_km_personalizada !== undefined || ultima_ejecucion_km !== undefined)) {
                const uKm = ultima_ejecucion_km !== undefined ? ultima_ejecucion_km : current.ultima_ejecucion_km;
                const fKm = frecuencia_km_personalizada !== undefined ? frecuencia_km_personalizada : 
                           (current.frecuencia_km_personalizada || current.frecuencia_aprendida || current.catalogo.frecuencia_km);
                
                if (uKm != null && fKm != null) {
                    newProximoKm = uKm + fKm;
                }
            }

            // Recalcular Fecha si cambia frecuencia o última ejecución y NO se manda próxima fecha explícita
            if (proxima_fecha === undefined && (frecuencia_meses_personalizada !== undefined || ultima_ejecucion_fecha !== undefined)) {
                const uFecha = ultima_ejecucion_fecha !== undefined ? (ultima_ejecucion_fecha ? new Date(ultima_ejecucion_fecha) : null) : current.ultima_ejecucion_fecha;
                // DT-044: la misma cuenta que la foto y GlorIA (ITV de autotaxi según edad).
                const fMeses = uFecha ? mesesDePeriodicidad({
                    nombreCatalogo: current.catalogo.nombre,
                    frecuenciaCatalogo: current.catalogo.frecuencia_meses,
                    frecuenciaPersonalizada: frecuencia_meses_personalizada !== undefined ? frecuencia_meses_personalizada : current.frecuencia_meses_personalizada,
                    fechaMatriculacion: current.vehiculo.fecha_matriculacion,
                    fechaRealizacion: uFecha,
                }) : null;
                
                if (uFecha != null && fMeses != null) {
                    newProximaFecha = sumarMeses(uFecha, fMeses);
                }
            }

            const m = await tx.mantenimientoVehiculo.update({
                where: { id: req.params.id },
                data: {
                    activo: activo !== undefined ? activo : undefined,
                    frecuencia_km_personalizada: frecuencia_km_personalizada !== undefined ? frecuencia_km_personalizada : undefined,
                    frecuencia_meses_personalizada: frecuencia_meses_personalizada !== undefined ? frecuencia_meses_personalizada : undefined,
                    proximo_km: newProximoKm,
                    proxima_fecha: newProximaFecha,
                    ultima_ejecucion_km: ultima_ejecucion_km !== undefined ? ultima_ejecucion_km : undefined,
                    ultima_ejecucion_fecha: ultima_ejecucion_fecha ? new Date(ultima_ejecucion_fecha) : undefined,
                }
            });

            await tx.ledgerEvento.create({
                data: {
                    tipo_evento: 'MANTENIMIENTO_ACTUALIZADO',
                    source: 'PILOTOS',
                    dedupe_key: `mant-update-${m.id}-${Date.now()}`,
                    datos: {
                        mantenimiento_id: m.id,
                        cambios: req.body,
                        usuario_id: req.usuario?.id
                    }
                }
            });

            return m;
        });

        res.json({ status: 'OK', data: updated });
    } catch (err: any) {
        if (err.message === 'not_found') return res.status(404).json({ status: 'FAIL', error: 'not_found' });
        console.error('[MANTENIMIENTO] Error actualizando:', err.message);
        res.status(500).json({ status: 'FAIL', error: 'server_error' });
    }
});

export default router;
