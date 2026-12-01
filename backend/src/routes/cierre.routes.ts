import { Router } from 'express';
import { prisma } from '../lib/prisma';
import { AuthRequest, requireAuth, requirePatron } from '../middleware/auth.middleware';
import { Decimal } from '@prisma/client/runtime/library';
import { prorratearGastosFijos, filtroFijosComputables } from '../services/resumen.service';
import { ESTADOS_COMPUTABLES } from '../services/retencionParte.service';

const router = Router();
router.use(requireAuth);

/**
 * GET /api/cierres
 * Lista los cierres de periodo del cliente.
 */
router.get('/', async (req, res, next) => {
    try {
        const cliente_id = (req as AuthRequest).usuario!.cliente_id;
        if (!cliente_id) return res.status(403).json({ status: 'FAIL', message: 'No tienes cliente asociado' });

        const cierres = await prisma.cierrePeriodo.findMany({
            where: { cliente_id },
            orderBy: { periodo_inicio: 'desc' },
        });

        res.json({
            status: 'SUCCESS',
            data: cierres,
        });
    } catch (error) {
        next(error);
    }
});

/**
 * POST /api/cierres
 * Genera un nuevo cierre de periodo para un rango de fechas.
 *
 * Fase 3 (RBAC, 2026-07-24): antes usaba requireRol('admin', 'patron'), pero
 * el rol de minos.Users para un propietario normal es 'user' (el rol PilotOS
 * "patron" no existe como minos.role, vive en es_patron/Conductor). Eso dejaba
 * al propietario fuera de su propia creacion de cierres. requirePatron
 * comprueba es_patron || role==='admin', que es el criterio correcto.
 */
router.post('/', requirePatron, async (req, res, next) => {
    try {
        const cliente_id = (req as AuthRequest).usuario!.cliente_id;
        if (!cliente_id) return res.status(403).json({ status: 'FAIL', message: 'No tienes cliente asociado' });

        const { desde, hasta } = req.body;

        if (!desde || !hasta) {
            return res.status(400).json({ status: 'FAIL', message: 'Faltan parámetros: desde, hasta' });
        }

        const fechaInicio = new Date(desde);
        const fechaFin = new Date(hasta);

        // 1. Obtener partes diarios
        // R-CI-001 (MVP): se computan partes ENVIADO y FOTO_SUSTITUIDA. BORRADOR queda fuera.
        // El estado VALIDADO no existe en el schema actual; queda reservado para fase posterior.
        const partes = await prisma.parteDiario.findMany({
            where: {
                vehiculo: { cliente_id },
                fecha_trabajada: { gte: fechaInicio, lte: fechaFin },
                estado: { in: [...ESTADOS_COMPUTABLES] }
            },
            include: { calculo: true }
        });

        // 2. Gastos variables
        const gastos = await prisma.gasto.findMany({
            where: {
                cliente_id,
                fecha: { gte: fechaInicio, lte: fechaFin }
            }
        });

        // 3. Gastos fijos vigentes
        const gastosFijos = await prisma.gastoFijo.findMany({
            where: filtroFijosComputables(cliente_id)
        });

        // Calculos
        let totalBruto = new Decimal(0);
        let totalCombustible = new Decimal(0);
        let totalNeto = new Decimal(0);
        let totalConductor = new Decimal(0);
        let totalPatron = new Decimal(0);

        // PilotOS Cuota (se ignora para la suma general de variables si es deduccion nativa, pero se pide registrar en el modelo)
        // El cliente tiene una configuracion economica actual
        const config = await prisma.configuracionEconomica.findFirst({
            where: { cliente_id, activo: true, fecha_fin: null }
        });
        const cuotaPilotos = config ? config.cuota_pilotos : new Decimal(0);

        for (const p of partes) {
            totalBruto = totalBruto.plus(p.ingreso_bruto);
            if (p.combustible) totalCombustible = totalCombustible.plus(p.combustible);

            if (p.calculo) {
                totalNeto = totalNeto.plus(p.calculo.neto_diario);
                totalConductor = totalConductor.plus(p.calculo.parte_conductor);
                totalPatron = totalPatron.plus(p.calculo.parte_patron);
            } else {
                totalNeto = totalNeto.plus(p.ingreso_bruto);
                totalPatron = totalPatron.plus(p.ingreso_bruto);
            }
        }

        let totalGastosVariables = new Decimal(0);
        for (const g of gastos) {
            totalGastosVariables = totalGastosVariables.plus(g.importe);
        }

        // Fase 4 (2026-07-24): antes se sumaba el importe integro de cada
        // gasto fijo sin mirar la duracion del rango del cierre (una semana
        // pagaba lo mismo que un trimestre). Ahora se prorratea por dias
        // reales, igual que en el resumen del dashboard.
        const totalGastosFijos = new Decimal(prorratearGastosFijos(gastosFijos, fechaInicio, fechaFin));

        // 4. Crear el registro en BD
        const cierre = await prisma.cierrePeriodo.create({
            data: {
                cliente_id,
                periodo_inicio: fechaInicio,
                periodo_fin: fechaFin,
                total_bruto: totalBruto,
                total_combustible: totalCombustible,
                total_neto: totalNeto,
                total_gastos_fijos: totalGastosFijos,
                total_gastos_variables: totalGastosVariables,
                total_conductor: totalConductor,
                total_patron: totalPatron,
                cuota_pilotos: cuotaPilotos,
                num_partes: partes.length,
                estado: 'BORRADOR', // Empieza como borrador
            }
        });

        res.json({
            status: 'SUCCESS',
            data: cierre
        });

    } catch (error: any) {
        // Fase 4 (2026-07-24): ya existe un cierre para este cliente y este
        // rango exacto (constraint unica cierres_periodo_cliente_periodo_key).
        if (error?.code === 'P2002') {
            res.status(409).json({
                status: 'FAIL',
                error: 'cierre_duplicado',
                message: 'Ya existe un cierre para este cliente en ese periodo exacto.',
            });
            return;
        }
        next(error);
    }
});

/**
 * GET /api/cierres/:id
 */
router.get('/:id', async (req, res, next) => {
    try {
        const { id } = req.params;
        const cliente_id = (req as AuthRequest).usuario!.cliente_id;
        if (!cliente_id) return res.status(403).json({ status: 'FAIL', message: 'No tienes cliente asociado' });

        const cierre = await prisma.cierrePeriodo.findUnique({
            where: { id, cliente_id }
        });

        if (!cierre) {
            return res.status(404).json({ status: 'FAIL', message: 'Cierre no encontrado' });
        }

        res.json({ status: 'SUCCESS', data: cierre });
    } catch (error) {
        next(error);
    }
});

export default router;
