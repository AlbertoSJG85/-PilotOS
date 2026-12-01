/**
 * Onboarding routes — Registro inicial de clientes PilotOS.
 * DT-005: Crea Cliente separado de minos.Users.
 * DT-006: Crea ConfiguracionEconomica.
 * DT-012: Todo en transaccion.
 * C-023: Identidad basada en email + teléfono. minos.Users es compartida con NexOS.
 *        Gmail obligatorio. 3 casos de identidad: nuevo / NexOS sin PilotOS / ya en PilotOS.
 */
import { Router, Request, Response } from 'express';
import { prisma } from '../lib/prisma';
import { normalizarTelefono, variantesTelefono, esTelefonoValido } from '../lib/telefono';
import { PLACEHOLDER_PASSWORD_HASHES } from '../lib/password';
import { requireAuth, requireRol, AuthRequest } from '../middleware/auth.middleware';
import { resolverPreferenciasAvisos } from '../services/mantenimientoAlertas.service';
import { planPro, provisionarCliente } from '../lib/nexos-pay';
import { limpiarCodigoAsociacion } from '../lib/codigo-asociacion';
import { sincronizarCantidadAsalariados } from '../services/billing-sync.service';
import { enviarBienvenidasOnboarding } from '../services/bienvenida.service';

const router = Router();

/** Alta imposible por el estado del ecosistema (no un fallo del servidor): se devuelve 409 con motivo. */
class ConflictoAlta extends Error {
    constructor(public readonly codigo: string, mensaje: string) {
        super(mensaje);
        this.name = 'ConflictoAlta';
    }
}

function isGmail(email: string): boolean {
    return email.trim().toLowerCase().endsWith('@gmail.com');
}

// POST /api/onboarding — Guardar datos de onboarding (upsert por telefono)
router.post('/', async (req: Request, res: Response) => {
    try {
        const rawData = req.body;
        if (!rawData.telefono) {
            res.status(400).json({ status: 'FAIL', error: 'missing_telefono' });
            return;
        }

        // C-023: Gmail obligatorio desde el primer guardado
        if (!rawData.email_patron) {
            res.status(400).json({ status: 'FAIL', error: 'email_required', message: 'El Gmail es obligatorio.' });
            return;
        }
        if (!isGmail(rawData.email_patron)) {
            res.status(400).json({ status: 'FAIL', error: 'invalid_email', message: 'El email debe ser una cuenta Gmail (@gmail.com).' });
            return;
        }

        // Se guarda en forma canónica (34600123456): es la que luego reconocen el
        // login y GlorIA. Si lo escribió con espacios o sin el 34, se arregla aquí.
        if (!esTelefonoValido(rawData.telefono)) {
            res.status(400).json({
                status: 'FAIL', error: 'invalid_telefono',
                message: 'El teléfono no es válido. Escríbelo con el 34 delante y sin espacios, por ejemplo 34600123456.',
            });
            return;
        }

        const data = {
            telefono: normalizarTelefono(rawData.telefono),
            nombre_patron: rawData.nombre_patron || null,
            email_patron: rawData.email_patron,
            nif_cif: rawData.nif_cif || null,
            nombre_comercial: rawData.nombre_comercial || null,
            tipo_actividad: rawData.tipo_actividad || 'TAXI',
            asalariados: rawData.asalariados || [],
            gastos_fijos: rawData.gastos_fijos || [],
            matricula: rawData.matricula || null,
            marca_modelo: rawData.marca_modelo || null,
            fecha_matriculacion: rawData.fecha_matriculacion ? new Date(rawData.fecha_matriculacion) : null,
            tipo_combustible: rawData.tipo_combustible || null,
            tipo_transmision: rawData.tipo_transmision || null,
            km_actuales: rawData.km_actuales ? Number(rawData.km_actuales) : null,
            seguro_vigencia: rawData.seguro_vigencia ? new Date(rawData.seguro_vigencia) : null,
            preferencias_avisos: rawData.preferencias_avisos || null,
            // Solo se sobrescribe si llega uno válido: guardar el borrador de un paso
            // posterior sin código no puede borrar el que ya se había puesto.
            ...(limpiarCodigoAsociacion(rawData.codigo_asociacion) ? { codigo_asociacion: limpiarCodigoAsociacion(rawData.codigo_asociacion) } : {}),
            completado: false,
        };

        const onboarding = await prisma.onboarding.upsert({
            where: { telefono: data.telefono },
            update: data,
            create: data,
        });

        res.status(201).json({ status: 'OK', data: onboarding });
    } catch (err: any) {
        console.error('[ONBOARDING] Error guardando:', err.message);
        const isDev = process.env.NODE_ENV === 'development';
        res.status(500).json({ status: 'FAIL', error: 'server_error', message: isDev ? err.message : 'Error interno' });
    }
});

// POST /api/onboarding/:telefono/completar — Crear todas las entidades
router.post('/:telefono/completar', async (req: Request, res: Response) => {
    try {
        const onboarding = await prisma.onboarding.findFirst({
            where: { telefono: { in: variantesTelefono(req.params.telefono) } },
        });
        if (!onboarding) {
            res.status(404).json({ status: 'FAIL', error: 'onboarding_not_found' });
            return;
        }
        if (onboarding.completado) {
            res.status(400).json({ status: 'FAIL', error: 'already_completed', message: 'Este onboarding ya fue completado. Inicia sesión con tu teléfono.' });
            return;
        }

        // C-023: Gmail obligatorio para completar (nunca se debe llegar aquí sin él,
        // pero validamos de nuevo como capa de seguridad)
        if (!onboarding.email_patron) {
            res.status(400).json({ status: 'FAIL', error: 'email_required', message: 'El Gmail es obligatorio para completar el registro.' });
            return;
        }
        if (!isGmail(onboarding.email_patron)) {
            res.status(400).json({ status: 'FAIL', error: 'invalid_email', message: 'El email registrado no es un Gmail válido (@gmail.com).' });
            return;
        }

        const email = onboarding.email_patron.trim().toLowerCase();
        const telefono = onboarding.telefono;

        // ── C-023: Identidad por email (anchor principal en NexOS) ───────────────────
        // Email es @unique en minos.Users → única clave fiable de identidad.
        // El teléfono NO se usa para detectar conflictos: puede estar en formatos distintos
        // (+34615... vs 615...) y puede coincidir con usuarios distintos en otros productos.
        console.log(`[ONBOARDING] completar → email="${email}" telefono="${telefono}"`);

        const existingUser = await prisma.minosUser.findUnique({ where: { email } });

        console.log(`[ONBOARDING] minosUser por email: ${existingUser ? `id=${existingUser.id}` : 'NO ENCONTRADO'}`);

        // ── C-023: ¿Ya tiene presencia en PilotOS? ──────────────────────────────────
        // "Tiene PilotOS" = es patrón (tiene Cliente) O es conductor asalariado activo.
        if (existingUser) {
            const yaEsPatron = await prisma.cliente.findFirst({ where: { patron_id: existingUser.id } });
            const yaEsConductor = await prisma.conductor.findFirst({ where: { usuario_id: existingUser.id } });

            console.log(`[ONBOARDING] yaEsPatron=${!!yaEsPatron} yaEsConductor=${!!yaEsConductor}`);

            if (yaEsPatron || yaEsConductor) {
                res.status(409).json({
                    status: 'FAIL',
                    error: 'pilotos_account_exists',
                    message: 'Ya tienes una cuenta en PilotOS. Inicia sesión con tu número de teléfono.',
                });
                return;
            }
            console.log(`[ONBOARDING] Caso B: usuario NexOS existente sin PilotOS → reutilizando id=${existingUser.id}`);
        } else {
            console.log(`[ONBOARDING] Caso A: usuario nuevo total → se creará en minos.Users`);
        }

        // DT-012: Toda la creación en una sola transacción
        const result = await prisma.$transaction(async (tx) => {

            // 1. Crear o reutilizar usuario patrón en minos.Users
            // Caso A: no existe → crear. Caso B: existe en NexOS → usar sin modificar.
            let patronUser;
            if (existingUser) {
                // Caso B: reutilizar usuario NexOS existente. NO modificar sus datos
                // (podría tener nombre/email configurados por otro producto como RentOS)
                patronUser = existingUser;
            } else {
                // Caso A: usuario nuevo total en NexOS
                patronUser = await tx.minosUser.create({
                    data: {
                        email,
                        nombre: onboarding.nombre_patron || 'Propietario',
                        telefono,
                        password_hash: PLACEHOLDER_PASSWORD_HASHES[1], // 'ONBOARDING_INITIAL_STEP'
                        role: 'user',
                        estado_pago: 'AL DIA',
                    },
                });
            }

            // 2. Crear Cliente (DT-005: tenant key de PilotOS)
            // M8 (2026-07-24): preferencias_avisos se valida con
            // resolverPreferenciasAvisos antes de guardar, para que lo que
            // quede en BD siempre tenga la forma esperada por el scheduler
            // (nunca el JSON crudo sin validar que mande el cliente).
            const cliente = await tx.cliente.create({
                data: {
                    patron_id: patronUser.id,
                    nombre_comercial: onboarding.nombre_comercial,
                    tipo_actividad: onboarding.tipo_actividad || 'TAXI',
                    ...(onboarding.preferencias_avisos
                        ? { preferencias_avisos: resolverPreferenciasAvisos(onboarding.preferencias_avisos) as any }
                        : {}),
                },
            });

            // 3. Crear Conductor para el propietario (es_patron: true)
            const conductorPatron = await tx.conductor.create({
                data: {
                    cliente_id: cliente.id,
                    usuario_id: patronUser.id,
                    es_patron: true,
                },
            });

            // 4. Crear asalariados desde JSON (Fase 3)
            //
            // El email del asalariado es SUYO desde el 2026-08-12. Antes se le
            // inventaba uno sintético `telefono@pilotos.app` porque "no
            // necesita Google Drive propio" — cierto, pero el buzón tampoco
            // existía, así que el día que perdía la contraseña no había forma
            // de recuperarla sin editar el hash en la base de datos. Ahora que
            // el código de recuperación va por correo, ese email es la única
            // puerta de vuelta que tiene.
            //
            // Si un alta antigua no trae email, se conserva el sintético para
            // no romperla: se detecta en /recuperar y queda en el log.
            const asalariados = (onboarding.asalariados as any[]) || [];
            const conductoresAsalariados = [];
            const usuariosAsalariados: typeof existingUser[] = [];

            for (const asala of asalariados) {
                const telefonoAsalariado = normalizarTelefono(asala.telefono);
                if (!telefonoAsalariado) continue;

                const emailDado = typeof asala.email === 'string' ? asala.email.trim().toLowerCase() : '';
                const asalaEmail = emailDado || `${telefonoAsalariado}@pilotos.app`;

                // PIL-02: minos.Users es identidad COMPARTIDA del ecosistema. Un
                // upsert aquí sobrescribía nombre y teléfono de quien ya existiera
                // con ese email. Solo se crea gente nueva; a quien ya existe se le
                // engancha sin tocar su fila, y solo si no conduce ya para nadie.
                const existente = await tx.minosUser.findUnique({ where: { email: asalaEmail } });
                if (existente) {
                    const yaEsConductor = await tx.conductor.findFirst({
                        where: { usuario_id: existente.id, activo: true },
                    });
                    if (yaEsConductor) {
                        throw new ConflictoAlta(
                            'conductor_ya_asignado',
                            `El email ${asalaEmail} ya pertenece a un conductor de PilotOS. Usa otro email o revisa los datos con esa persona.`,
                        );
                    }
                    if (existente.telefono && normalizarTelefono(existente.telefono) !== telefonoAsalariado) {
                        throw new ConflictoAlta(
                            'telefono_no_coincide',
                            `El email ${asalaEmail} ya pertenece a una cuenta con otro teléfono. Comprueba los datos con la persona antes de darla de alta.`,
                        );
                    }
                }

                const asalariadoUser = existente ?? await tx.minosUser.create({
                    data: {
                        nombre: asala.nombre || 'Conductor',
                        telefono: telefonoAsalariado,
                        email: asalaEmail,
                        password_hash: PLACEHOLDER_PASSWORD_HASHES[2], // 'ONBOARDING_ASALARIADO_INITIAL'
                        role: 'user',
                        estado_pago: 'AL DIA',
                    },
                });

                usuariosAsalariados.push(asalariadoUser);
                const cond = await tx.conductor.create({
                    data: {
                        cliente_id: cliente.id,
                        usuario_id: asalariadoUser.id,
                        es_patron: false,
                    },
                });
                conductoresAsalariados.push(cond);

                // 4.1 Configuración Económica específica para este conductor
                await tx.configuracionEconomica.create({
                    data: {
                        cliente_id: cliente.id,
                        conductor_id: cond.id,
                        modelo_reparto: asala.modelo_reparto || 'PORCENTAJE',
                        porcentaje_conductor: asala.porcentaje_conductor ?? 50,
                        porcentaje_patron: 100 - (asala.porcentaje_conductor ?? 50),
                        cuota_pilotos: 0,
                        incluye_combustible_en_reparto: true,
                    },
                });
            }

            // 5. Crear vehículo
            const vehiculo = await tx.vehiculo.create({
                data: {
                    cliente_id: cliente.id,
                    matricula: onboarding.matricula || '',
                    marca: onboarding.marca_modelo?.split(' ')[0] || '',
                    modelo: onboarding.marca_modelo?.split(' ').slice(1).join(' ') || '',
                    fecha_matriculacion: onboarding.fecha_matriculacion || new Date(),
                    tipo_combustible: onboarding.tipo_combustible || 'DIESEL',
                    tipo_transmision: onboarding.tipo_transmision || 'MANUAL',
                    km_actuales: onboarding.km_actuales || 0,
                },
            });

            // 6. Asignar conductores al vehículo
            await tx.vehiculoConductor.create({
                data: { vehiculo_id: vehiculo.id, conductor_id: conductorPatron.id },
            });
            for (const cond of conductoresAsalariados) {
                await tx.vehiculoConductor.create({
                    data: { vehiculo_id: vehiculo.id, conductor_id: cond.id },
                });
            }

            // 7. ConfiguracionEconomica base para el Propietario
            await tx.configuracionEconomica.create({
                data: {
                    cliente_id: cliente.id,
                    conductor_id: conductorPatron.id,
                    modelo_reparto: 'PORCENTAJE',
                    porcentaje_conductor: 0,
                    porcentaje_patron: 100,
                    cuota_pilotos: 0,
                    incluye_combustible_en_reparto: true,
                },
            });

            // 8. Gastos fijos dinámicos (Fase 5)
            // 2026-12-01: solo los que tienen nombre e importe. Antes se
            // guardaban también las filas vacías («Gasto onboarding», 0 €) y
            // se quedaban en su panel para siempre sin poder quitarlas.
            const gastosFijos = ((onboarding.gastos_fijos as any[]) || []).filter(
                (gf) => typeof gf?.descripcion === 'string' && gf.descripcion.trim() && Number(gf.importe) > 0,
            );
            const inicioMes = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1));
            for (const gf of gastosFijos) {
                await tx.gastoFijo.create({
                    data: {
                        cliente_id: cliente.id,
                        vehiculo_id: vehiculo.id,
                        tipo: gf.tipo || 'OTRO',
                        descripcion: gf.descripcion.trim(),
                        importe: Math.round(Number(gf.importe) * 100) / 100,
                        periodicidad: ['MENSUAL', 'TRIMESTRAL', 'SEMESTRAL', 'ANUAL'].includes(gf.periodicidad) ? gf.periodicidad : 'MENSUAL',
                        fecha_inicio: inicioMes,
                    },
                });
            }

            // 9. Inicializar mantenimientos del vehículo
            // Fase 6 (2026-07-24), M9: calendario real (sumarMeses) en vez de
            // meses*30 dias. M10 (pendiente, ver informe): esto sigue
            // calculando desde "ahora" y los km actuales del alta, no desde
            // la fecha real de la ultima ITV/revision/seguro — requeriria
            // pedir esos datos en el formulario de onboarding.
            //
            // Solo el catalogo GLOBAL (cliente_id null) — 2026-08-13. Antes
            // este findMany() traia TODO el catalogo sin filtrar; en cuanto
            // exista un mantenimiento personalizado de otro cliente (ver
            // POST /vehiculo/:id/personalizado), un alta nueva se lo habria
            // heredado sin ser suyo.
            const catalogo = await tx.mantenimientoCatalogo.findMany({ where: { cliente_id: null, activo: true } });
            for (const item of catalogo) {
                await tx.mantenimientoVehiculo.create({
                    data: {
                        vehiculo_id: vehiculo.id,
                        catalogo_id: item.id,
                        // 2026-12-01: SIN próximo km ni fecha. Antes se daba
                        // por hecho que todo se había hecho el día del alta
                        // (aceite a km_actuales + 12.000, ITV a un año…) y el
                        // panel enseñaba «al día» cosas que nadie había
                        // configurado. Sin saber cuándo se hizo por última
                        // vez, lo honrado es «sin configurar».
                        proximo_km: null,
                        proxima_fecha: null,
                    },
                });
            }

            // 10. Marcar onboarding completado
            await tx.onboarding.update({
                where: { telefono: onboarding.telefono },
                data: { completado: true },
            });

            // 11. Registrar evento en ledger
            await tx.ledgerEvento.create({
                data: {
                    tipo_evento: 'ONBOARDING_COMPLETADO',
                    source: 'PILOTOS',
                    dedupe_key: `onboarding-${cliente.id}`,
                    datos: { cliente_id: cliente.id, patron_id: patronUser.id },
                },
            });

            return { patronUser, cliente, conductorPatron, conductoresAsalariados, usuariosAsalariados, vehiculo };
        });

        // Bienvenida por correo — fuera de la transacción y sin await, igual que
        // NexOS Pay: un correo que no sale no puede deshacer ni retrasar el alta.
        enviarBienvenidasOnboarding(result.patronUser, result.usuariosAsalariados as any[])
            .catch((err) => console.warn('[BIENVENIDA] fallida (no bloquea):', err?.message));

        // Alta en NexOS Pay — deliberadamente fuera de la transacción y SIN await.
        // Si NexOS Pay está caído, el patrón termina su alta igual: un problema
        // de facturación no puede impedir que empiece a usar PilotOS. La llamada
        // es idempotente, así que reintentarla es seguro.
        (async () => {
            const alta = await provisionarCliente({
                externalId: result.patronUser.id,
                email: result.patronUser.email ?? '',
                nombre: result.patronUser.nombre ?? '',
                telefono: result.patronUser.telefono,
                rolExterno: 'patron',
                ...(result.conductoresAsalariados.length > 0 ? { plan: planPro() } : {}),
                codigoPartner: onboarding.codigo_asociacion,
            });
            if (alta.ok) {
                await sincronizarCantidadAsalariados(result.cliente.id, `onboarding-asalariados-${result.cliente.id}`);
            }
        })().catch((err) => console.warn('[nexos-pay] alta/sync fallida (no bloquea):', err?.message));

        res.json({
            status: 'OK',
            data: {
                cliente_id: result.cliente.id,
                patron_id: result.patronUser.id,
                vehiculo_id: result.vehiculo.id,
                conductores_asalariados_count: result.conductoresAsalariados.length,
            },
        });

    } catch (err: any) {
        if (err instanceof ConflictoAlta) {
            res.status(409).json({ status: 'FAIL', error: err.codigo, message: err.message });
            return;
        }
        console.error('[ONBOARDING] Error completando:', err.message);

        // C-023: Unique constraint — dar mensaje legible (última línea de defensa)
        if (err.code === 'P2002') {
            const field = err.meta?.target?.join(', ') || 'campo desconocido';
            res.status(409).json({
                status: 'FAIL',
                error: 'duplicate_data',
                message: `Ya existe un registro con ese valor (${field}). Puede que ya tengas una cuenta. Inicia sesión con tu teléfono.`,
            });
            return;
        }

        const isDev = process.env.NODE_ENV === 'development';
        res.status(500).json({
            status: 'FAIL',
            error: 'server_error',
            message: isDev ? err.message : 'Error al completar el onboarding. Inténtalo de nuevo.',
        });
    }
});

/**
 * GET /api/onboarding/:telefono
 *
 * Fase 2 (seguridad, 2026-07-24): este endpoint era publico y devolvia email,
 * NIF/CIF, nombre y matricula de CUALQUIER telefono sin autenticacion
 * (enumeracion de PII). El frontend no lo consume en ningun flujo activo
 * (import muerto en onboarding/page.tsx), asi que se restringe a admin.
 */
router.get('/:telefono', requireAuth, requireRol('admin'), async (req: AuthRequest, res: Response) => {
    try {
        const onboarding = await prisma.onboarding.findUnique({ where: { telefono: req.params.telefono } });
        if (!onboarding) { res.status(404).json({ status: 'FAIL', error: 'not_found' }); return; }
        res.json({ status: 'OK', data: onboarding });
    } catch (err: any) {
        console.error('[ONBOARDING] Error:', err.message);
        res.status(500).json({ status: 'FAIL', error: 'server_error' });
    }
});

export default router;
