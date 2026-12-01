# PilotOS — Decisiones Tecnicas

Registro de decisiones tecnicas importantes del proyecto.

---

## DT-001 · Prisma con PostgreSQL provider

- Fecha: 2026-03-09
- Area: Stack tecnico
- Decision: Usar Prisma como ORM con PostgreSQL provider
- Alternativa descartada: pg Pool sin ORM (como RentOS)
- Justificacion: Type safety, migraciones declarativas, mejor DX. PilotOS parte de cero sin BD legacy
- Impacto: Diferencia de stack con RentOS aceptable; comunicacion entre productos es via API
- Riesgo: Multi-schema (`pilotos.*`) no tiene soporte nativo completo en Prisma. Se usa `@@schema` con preview feature `multiSchema`

---

## DT-002 · BD compartida nexos con schema pilotos

- Fecha: 2026-03-09
- Area: Base de datos
- Decision: Usar la BD compartida `nexos` con schema propio `pilotos`
- Alternativa descartada: BD separada para PilotOS
- Justificacion: Coherencia con ecosistema NexOS. Permite joins con `minos.Users` si fuera necesario
- Impacto: Requiere configurar Prisma con `multiSchema` preview feature
- Riesgo: Las migraciones de PilotOS no deben afectar a schemas de otros productos

---

## DT-003 · PilotOS no envia WhatsApp directamente

- Fecha: 2026-03-09
- Area: Integraciones
- Decision: Toda mensajeria al usuario pasa por GlorIA + n8n
- Alternativa descartada: WhatsApp service propio en PilotOS (existia en legacy)
- Justificacion: GlorIA es la unica identidad visible. Duplicar envio de WhatsApp crea canal paralelo
- Impacto: `whatsapp.service.ts` se marca como legacy. Las notificaciones se disparan via n8n webhooks
- Archivos legacy: `backend/src/services/whatsapp.service.ts`

---

## DT-004 · LucIA como prompt especializado dentro de GlorIA

- Fecha: 2026-03-09
- Area: Arquitectura de agentes
- Decision: LucIA no es un servicio separado. Es un prompt/contexto especializado que GlorIA carga cuando detecta planeta PILOTOS
- Alternativa descartada: Microservicio LucIA independiente
- Justificacion: Simplicidad. GlorIA ya tiene el router multi-planeta. LucIA se implementa como system prompt + contexto PilotOS
- Impacto: GlorIA necesita un endpoint `/internal/kb/producto` de PilotOS para alimentar el prompt de LucIA

---

## DT-005 · Entidad Cliente separada de Usuario

- Fecha: 2026-03-09
- Area: Modelo de datos
- Decision: Crear entidad `pilotos.clientes` que representa al titular/empresa, separada del usuario en `minos.Users`
- Alternativa descartada: Usar solo `minos.Users` con rol PATRON
- Justificacion: Un cliente puede ser persona fisica o empresa. Puede tener multiples vehiculos y conductores. Es el tenant key de PilotOS
- Impacto: Todas las entidades operativas llevan `cliente_id` como FK

---

## DT-006 · Configuracion economica como entidad propia

- Fecha: 2026-03-09
- Area: Modelo de datos
- Decision: Crear `pilotos.configuracion_economica` como tabla separada vinculada a cliente
- Justificacion: El Master define que "el sistema debe soportar varios modelos economicos". La configuracion puede cambiar en el tiempo y necesita historial
- Campos clave: modelo de reparto, porcentaje conductor, porcentaje patron, cuota PilotOS, gastos fijos mensuales

---

## DT-007 · Calculos de parte separados del parte diario

- Fecha: 2026-03-09
- Area: Modelo de datos
- Decision: Crear `pilotos.calculos_partes` como tabla derivada de `pilotos.partes_diarios`
- Justificacion: Los calculos dependen de la configuracion economica vigente. Separarlos permite recalcular sin modificar el parte (que es inmutable segun R-PD-017)
- Campos clave: bruto_diario, combustible, neto_diario, parte_conductor, parte_patron, varios

---

## DT-008 · Modelo documental evolucionado

- Fecha: 2026-03-09
- Area: Modelo de datos
- Decision: Evolucionar `FotoTicket` a un modelo `Documento` generico con `DocumentoEnlace` para vincular a cualquier entidad
- Justificacion: El Master exige hash, deduplicacion, vinculo a Drive, estado OCR y vinculacion a entidades de negocio
- Impacto: `FotoTicket` y `FotoHistorial` se reemplazan por `Documento`, `DocumentoEnlace` y `DocumentoHistorial`

---

## DT-009 · Router GlorIA y handler conversacional fuera de PilotOS

- Fecha: 2026-03-09
- Area: Arquitectura
- Decision: Marcar como legacy `gloria.router.ts`, `pilotos.handler.ts` y `webhook.routes.ts` del backend PilotOS
- Justificacion: El router multi-planeta ya existe en GlorIA. El handler conversacional es responsabilidad de GlorIA/LucIA. PilotOS expone API, GlorIA la consume
- Archivos legacy: `backend/src/services/gloria.router.ts`, `backend/src/handlers/pilotos.handler.ts`, `backend/src/routes/webhook.routes.ts`

---

## DT-010 · JWT_SECRET sin fallback hardcodeado

- Fecha: 2026-03-09
- Area: Seguridad
- Decision: Eliminar el fallback `'pilotos-secret-change-in-production'` del auth middleware
- Justificacion: Principio P-08 de NexOS. RentOS tuvo el mismo problema (P-08 fix documentado)
- Impacto: Si `JWT_SECRET` no esta definido, el servidor no debe arrancar

---

## DT-011 · PrismaClient singleton

- Fecha: 2026-03-09
- Area: Codigo
- Decision: Usar un unico PrismaClient exportado desde `lib/prisma.ts` en lugar de instanciar uno nuevo en cada archivo de rutas
- Justificacion: Cada `new PrismaClient()` abre un pool de conexiones separado. Con 12 archivos de rutas, esto genera 12 pools simultaneos
- Impacto: Todos los archivos de rutas importan desde `lib/prisma.ts`

---

## DT-012 · Transacciones obligatorias en operaciones multi-paso

- Fecha: 2026-03-09
- Area: Codigo
- Decision: Usar `prisma.$transaction()` en todas las operaciones que escriben en multiples tablas
- Justificacion: Principio P-07 de NexOS. El onboarding `completar` hace ~10 writes sin transaccion — un fallo parcial deja la BD inconsistente
- Operaciones afectadas: onboarding completar, resolver mantenimiento, reemplazar foto, crear parte con fotos

---

## DT-013 · Eliminación efectiva de archivos legacy

- Fecha: 2026-03-09
- Area: Limpieza de repositorio
- Decision: Borrado físico de `whatsapp.service.ts`, `gloria.router.ts`, `pilotos.handler.ts` y `webhook.routes.ts`.
- Justificacion: Aunque estaban marcados como legacy, seguían existiendo en el código y creando confusión.
- Impacto: Las referencias a `whatsapp.service` en `scheduler.service.ts` se han cambiado por TODOs para integrar con n8n/GlorIA.

---

## DT-014 · Consolidación del rol de LucIA

- Fecha: 2026-03-09
- Area: Arquitectura de Agentes
- Decision: Reafirmar que LucIA solo existe como un **prompt de sistema inyectado en GlorIA** cuando procesa un intent de PilotOS.
- Justificacion: Evitar la creación de un nuevo microservicio.
- Impacto: Todo el desarrollo conversacional debe hacerse en el repositorio de GlorIA (`handlePilotOS`), consumiendo los endpoints `/internal/` de PilotOS.

---

## DT-015 · Frontend actual considerado prototipo descartable

- Fecha: 2026-03-09
- Area: Frontend
- Decision: El código actual en `app/src/app` se marca como *legacy prototipo*. No debe usarse como base para escalar.
- Justificacion: Las páginas son enormes monolitos (20+ KB) que mezclan lógica, queries a API y UI sin componentes reutilizables.
---

## DT-017 · Implementacion frontend v2 sobre scaffold existente

- Fecha: 2026-03-09
- Area: Frontend
- Decision: Construir la base v2 directamente sobre el scaffold Next.js 16 existente, sin ejecutar `create-next-app` de nuevo ni mover a `app-legacy`
- Justificacion: El codigo legacy ya habia sido retirado previamente. Solo quedaba el scaffold limpio de Next.js con config correcta (TW4, TS5, React 19). Recrear desde cero habria desperdiciado la configuracion valida
- Impacto: Se preservaron `package.json`, `tsconfig.json`, `postcss.config.mjs` y `eslint.config.mjs` intactos. Se agregaron 4 dependencias UI (clsx, tailwind-merge, cva, lucide-react)
- Stack final: Next.js 16.1.6 + React 19 + Tailwind 4 + CVA (patron shadcn manual)

---

## DT-018 · Separacion de rutas por rol via route groups

- Fecha: 2026-03-09
- Area: Frontend / Navegacion
- Decision: Usar route groups de Next.js App Router: `(auth)` para login/onboarding y `(dashboard)` para todas las vistas autenticadas
- Justificacion: Permite layouts diferentes sin afectar la URL. El dashboard comparte Sidebar + AuthGuard; las paginas de auth no tienen sidebar
- Impacto: AuthGuard valida sesion client-side. El patron ve nav completa (Panel, Partes, Flota, Gastos, Mantenimientos, Documentos); el conductor ve nav reducida (Mi Panel, Nuevo Parte)

---

## DT-019 · Verificacion backend-first antes de implementar frontend

- Fecha: 2026-03-09
- Area: Frontend / Proceso
- Decision: Antes de implementar cualquier pantalla frontend, leer la ruta backend correspondiente para verificar: metodo HTTP, parametros, campos del body, y estructura de la respuesta
- Justificacion: Se encontraron 5+ discrepancias (C-010 a C-013) entre lo asumido y lo real. Sin esta verificacion, el frontend habria fallado en runtime
- Impacto: Todo tipo en `types/api.ts` y `types/models.ts` refleja exactamente el contrato real del backend
- Riesgo: Si el backend cambia sin actualizar los tipos frontend, se rompe silenciosamente

---

## DT-020 · FormularioParte como wizard de 5 pasos

- Fecha: 2026-03-09
- Area: Frontend / UX
- Decision: El formulario de parte diario es un wizard de 5 pasos: Vehiculo/Fecha, Kilometraje, Ingresos, Tickets/Fotos, Confirmacion
- Justificacion: En movil, un formulario de 10+ campos es inmanejable. El wizard descompone la complejidad y permite validacion progresiva
- Impacto: Las validaciones del PilotOS_Master (km_fin > km_inicio, bruto >= datafono, concepto obligatorio si varios > 0, ticket gasoil solo si combustible > 0) se aplican por paso
- Flujo: crearParte() → uploadFoto() × N → vincularFoto() × N

---

## DT-021 · Onboarding como wizard de 6 pasos con draft persistente

- Fecha: 2026-03-09
- Area: Frontend / UX
- Decision: El onboarding es un wizard de 6 pasos que guarda draft en backend (upsert por telefono) al avanzar cada paso
- Justificacion: Si el usuario cierra el navegador a mitad del onboarding, puede retomar. El backend soporta upsert por telefono
- Pasos: Datos titular → Vehiculo → Asalariado → Modelo economico → Gastos fijos → Confirmacion
- Impacto: `POST /api/onboarding` se llama en cada "Siguiente". `POST /api/onboarding/:telefono/completar` solo al final

---

## DT-022 · Middleware Server-Side con cookies

- Fecha: 2026-03-09
- Area: Frontend / Auth
- Decision: Implementar `src/middleware.ts` en Next.js gestionando redirecciones nativas y protección de rutas en base a cookies HTTP.
- Justificacion: El Next.js App Router requiere Edge Middleware para proteger layouts de forma segura antes del renderizado. El `AuthGuard` client-side era insuficiente a nivel de arquitectura.
- Impacto: `session.ts` ahora persiste `pilotos_token` y `pilotos_es_patron` también en cookies usando `document.cookie` (en base al login client-side).
- Riesgo Bajo: Transición fluida compatible con la persistencia JWT actual.

---

## DT-023 · Filtro de Periodos via SSR SearchParams

- Fecha: 2026-03-09
- Area: Frontend / UX
- Decision: Implementar un `PeriodFilter` en Next.js usando parameters en URL (`?desde...&hasta...`) en lugar de estados locales de React (`useState`).
- Justificacion: Mantiene la URL compartible, permite navegación "atrás" en el navegador y es el patrón óptimo de data-fetching en Server Components / Next.js.
- Impacto: Dashboards y listas re-hacen peticiones automaticamente al cambiar los searchParams, apoyados en `Suspense`. El endpoint `GET /api/gastos/resumen` carece de soporte `desde/hasta` y se respeta la DT-019 (no alterar backend sin permiso), por lo que total de gastos siempre evalúa el histórico.

---

## DT-016 · Integración dinámica de contexto IA en GlorIA

- Fecha: 2026-03-09
- Area: Ecosistema AI (GlorIA)
- Decision: GlorIA inyecta dinámicamente los datos vivos (`/internal/resumen`) y el playbook de operaciones (`/internal/kb/producto`) de PilotOS antes de pasarlos al LLM a través de n8n.
- Justificacion: Mantiene un único orquestador conversacional, separando los datos técnicos en sus respectivos repositorios. Esto honra el patrón "Un cerebro, muchos planetas, una sola voz".
- Impacto: PilotOS ahora funciona nativamente bajo el alias de LucIA sin requerir cambios de prompt en n8n ni un pipeline NLP separado.

---

## DT-024 · Acciones In-line via Estado Componente (Mantenimientos)

- Fecha: 2026-03-09
- Area: Frontend / UX
- Decision: El flujo de "Resolver" mantenimiento despliega un mini-formulario *in-line* dentro de la tarjeta del vehículo en lugar de navegar a una nueva URL o levantar un modal invasivo.
- Justificacion: Mantiene contexto visual y agiliza iteraciones múltiples del usuario, evitando saltos cognitivos en operaciones administrativas de bajo impacto en UI (pero alto valor de datos).

---

## DT-025 · Escalado Táctil en Inputs Globales Base

- Fecha: 2026-03-09
- Area: Frontend / Mobile UX
- Decision: Unificar los componentes base `Input` genéricos a formato `h-12` (mín. ~48px) y fuente `text-base` (16px).
- Justificacion: Se elimina el efecto 'auto-zoom' problemático propio del comportamiento en Safari (iOS) cuando se pulsa un text input < 16px. Aumenta fiabilidad de impacto del dedo ("Fat-finger syndrome").
- Impacto: Componentes adaptativos globales, mejora del UX sin sacrificar densidad de información crucial.

---

## DT-026 · Cierre de Periodo MVP en Backend

- Fecha: 2026-03-09
- Area: Backend / Reportes
- Decision: Implementar `POST /api/cierres` procesando agregación real desde la BD (`ParteDiario`, `Gasto`, `GastoFijo` vigentes) y persistiendo en `CierrePeriodo`.
- Justificacion: El Master dictamina cierres persistidos. Un reporte al vuelo en Frontend sirve visualmente pero no deja un "Cierre Contable" inmutable para emitir facturas/liquidaciones consolidadas al final de mes.
- Impacto: La agregación asume partes 'VALIDADO', sumando importe bruto, combustible y aplicando la cuota de PilotOS vigente desde las tablas base. Simplifica los gastos fijos como inserciones completas (sin pro-rateo por fechas) para el MVP.

---

## DT-027 · Generación PDF Frontend (Base Operativa)

- Fecha: 2026-03-09
- Area: Informes / Exportación PDF
- Decision: Utilizar la capacidad nativa del explorador (`window.print()` + utilidades `@media print` de Tailwind) para generar el PDF de Resumen / Cierre desde el Dashboard `informes`.
- Justificacion: Se descartó anexar dependencias como `puppeteer` interrumpiendo el bundle nativo MVP y requiriendo un backend mas pesado (binarios Chrome embebidos). La exportación web-based satisface la trazabilidad visual solicitada en FASE 3 proporcionando una "base operativa realista".
- Impacto: La opción de Imprimir genera una hoja de estilo optimizada, oculta menús/barras y presenta los informes de flujo de caja y balance limpio para que el Patrón guarde la facturación con un click.

---

## DT-028 · Separación de experiencias: Conductor (PWA) vs Patrón (Dashboard)

- Fecha: 2026-04-07
- Area: Frontend / Arquitectura de producto
- Decision: Dividir el frontend en dos experiencias dentro del mismo proyecto Next.js usando grupos de rutas:
  - `(conductor)` → /conductor/* — mobile-first, sin sidebar, instalable como PWA
  - `(dashboard)` → /admin, /partes, /gastos, /flota... — desktop, con sidebar, solo patrón
- Justificacion: La experiencia unificada con sidebar no es apta para uso real en móvil como conductor de taxi. El conductor necesita una app simple, de pantalla completa y acceso inmediato al parte diario. El patrón necesita control completo del negocio.
- Alternativas descartadas: dos proyectos separados (duplicación innecesaria), subdominios (complejidad operacional sin ventaja en esta fase).
- Impacto: El middleware redirige automáticamente según rol. FormularioParte se reutiliza con parámetro returnPath. La ruta /driver queda como legado funcional sin enlace activo.

## DT-029 · PWA con Service Worker propio (sin next-pwa)

- Fecha: 2026-04-07
- Area: Frontend / PWA
- Decision: Implementar PWA con manifest.json y service worker propio en /public/sw.js en lugar de usar la librería next-pwa.
- Justificacion: next-pwa añade complejidad de configuración, genera service workers opacos y tiene problemas con el App Router de Next.js 16. Un SW manual de 50 líneas es más controlable y suficiente para la estrategia network-first que necesitamos en esta fase.
- Iconos: servidos por rutas de API Next.js (/icon-192, /icon-512) como SVG temporales. En producción real, sustituir por PNG estáticos (192x192 y 512x512).
- Impacto: La app es instalable en iOS (via "Añadir a pantalla de inicio") y Android (banner automático de Chrome).

---

## DT-030 · OCR estructurado para taxímetro español

- Fecha: 2026-05-05
- Area: Backend / OCR
- Decision: Reescribir validarTicketTaximetro en ocr.service.ts para extraer campos específicos del ticket: acumulados (Num.Servicios, Carreras, Suplementos, Total, Dist.Total, Borrados, tiempos) y parciales del turno (P Total, P Dist.Total, etc.).
- Justificacion: El OCR genérico no extraía los campos que permiten cotejo real (P Total vs ingreso_bruto, P Dist.Total vs km del parte, Borrados para detección de manipulación).
- Estructura de datos: interfaz DatosTaximetro con prefijos acum_* para acumulados y parc_* para parciales. Campo importe mantenido para backward compat.
- Normalización de distancias: si valor > 2000, asumir metros y convertir a km.
- valido: true solo si se detecta P Total Y fecha.

---

## DT-031 · Cotejo OCR completo con trazabilidad

- Fecha: 2026-05-05
- Area: Backend / Cotejo
- Decision: Extender ocrComparacion.service.ts con cuatro comprobaciones:
  1. P Total vs ingreso_bruto (tolerancia ±3 €) — Anomalia NORMAL
  2. P Dist.Total vs km_fin-km_inicio (tolerancia ±6 km) — Anomalia NORMAL
  3. acum_borrados actual vs ticket anterior del mismo vehiculo — Anomalia CRITICA si diff > 1 o decrece
  4. Suma OCR combustible vs combustible declarado (tolerancia ±0.50 €) — Anomalia NORMAL
- Anomalias incluyen parte_diario_id y documento_id para trazabilidad.
- Si OCR no extrae P Total (resultado no concluyente): sin anomalia, sin penalización al conductor.

---

## DT-032 · Seguridad: tenancy y trust proxy

- Fecha: 2026-05-05
- Area: Backend / Seguridad
- Decision:
  1. app.set('trust proxy', true) en index.ts para que req.protocol sea https detrás del proxy de Coolify.
  2. PUBLIC_BASE_URL como variable de entorno para construir URLs absolutas de /uploads con protocolo correcto.
  3. Validación de tenencia (cliente_id) en todos los endpoints de /api/fotos/* y /api/partes/:id (GET y DELETE).
- Justificacion: Sin trust proxy, URLs en BD eran http:// en producción HTTPS. Sin tenancy en GET /:id, cualquier usuario autenticado podía leer partes de otro cliente.
- Admin (role=admin) bypasea las restricciones de tenancy para soporte.
- Impacto: La app es instalable en iOS (via "Añadir a pantalla de inicio") y Android (banner automático de Chrome). start_url apunta a /conductor para que el icono abra directamente en la experiencia del conductor.

---

## DT-033 · Estado PENDIENTE_REVISION para OCR parcial en imagen procesable

- Fecha: 2026-05-19
- Area: Backend / OCR / modelo documental
- Decision: Los documentos (`pilotos.documentos.estado`) pueden tomar tres estados de procesado, no dos:
  1. `VALIDO` — imagen procesable, OCR útil (texto no vacío, sin error) y validación estructurada correcta (todos los campos clave detectados).
  2. `PENDIENTE_REVISION` — imagen procesable, pero OCR parcial o roto. La foto se ve bien para un humano; el sistema simplemente no la entiende del todo. NO bloquea. NO genera `TareaPendiente`. La UI muestra aviso ámbar informativo.
  3. `ILEGIBLE` — imagen no procesable. **Solo** lo declara `analizarImagen()` (Sharp metadata + stdev de luminancia, umbrales `MIN_LADO_PX=200`, `MIN_STDEV_LUMINANCIA=8`). Genera `TareaPendiente FOTO_ILEGIBLE`.
- Justificacion:
  - Tickets térmicos reales generan confianzas Tesseract bajas (~35–55) aunque sean perfectamente legibles. Anclar `ILEGIBLE` a la confianza castigaba fotos correctas (ver [C-029](../learning/correcciones.md#c-029--fotos-legibles-se-marcaban-como-ilegible-punto-1)).
  - Distinguir "imagen ilegible" de "OCR insuficiente" desbloquea la UX: el usuario solo es interpelado a re-subir cuando la foto está realmente rota, no cuando el OCR fue mediocre.
- Implicación operativa: si la dedupe por hash encuentra un documento legacy en `ILEGIBLE` (creado antes de esta decisión), se reprocesa con la pipeline nueva antes de reutilizarlo. Sin migración manual.
- Tests: `backend/scripts/smoke-analizar-imagen.ts` (6 casos sintéticos).

---

## DT-034 · Flag tiene_asalariados en context de login para UI condicional

- Fecha: 2026-05-19
- Area: Backend `/auth/login` + Frontend (SessionUser)
- Decision: `POST /api/auth/login` calcula `context.tiene_asalariados: boolean = COUNT(conductor WHERE cliente_id=X AND es_patron=false AND activo=true) > 0` y lo devuelve junto al resto del context. El frontend lo persiste en `SessionUser` (localStorage) y lo lee desde cualquier pantalla vía `getSessionUser()?.tiene_asalariados`. Pantallas con copy/tarjetas específicas de asalariados (StatCard "A Conductor", reparto en detalle del parte, CTA admin) se condicionan al flag.
- Justificacion: Un patrón que trabaja solo veía referencias a asalariados/conductor/liquidación sin tener empleados. Confunde y sugiere que falta un dato. Resolver vía lectura de la estructura de la sesión es 10 LOC de backend y evita inferencias frágiles en frontend (vacío != ausencia).
- Limitación conocida (V1): el flag se calcula al login y se cachea hasta logout/login. Si el patrón añade un asalariado desde `/flota` durante una sesión activa, la UI sigue mostrando modo "solo propietario" hasta cerrar y volver a abrir sesión. Aceptable para V1. Para V2: extender `/auth/me` para refrescar.
- Cálculo económico (`calculo.service.ts`, `resumen.service.ts`, `compararDocumentosConParte`) **no** depende de este flag: solo controla copy y visibilidad de tarjetas. La lógica de reparto sigue calculada por configuración económica del cliente.

---

## DT-035 · Catálogo de mantenimientos: global por defecto, personalizable por cliente

- Fecha: 2026-08-13
- Area: Backend / modelo de mantenimientos (`mantenimiento_catalogo`, `mantenimientos_vehiculos`)
- Decision: `MantenimientoCatalogo.cliente_id` (nullable). `null` = catálogo global compartido por todo el ecosistema (el seed de siempre). Con valor = mantenimiento **privado de ese cliente**, invisible para el resto. Unicidad pasa de `nombre` (único global) a `(nombre, cliente_id)`, para que dos clientes puedan llamar igual a su propia obligación sin chocar entre sí ni con el catálogo global.
- Justificacion: el papeleo del taxi varía por ayuntamiento — lo que le exige uno a un cliente no tiene por qué exigírselo a otro. Antes de esto no había forma de añadir una obligación propia sin metérsela a toda la flota (o de quitarla sin desactivarla para todos). Endpoint: `POST /api/mantenimientos/vehiculo/:id/personalizado`.
- Efecto secundario que hubo que cerrar aparte: el catálogo global puede seguir creciendo (como pasó el mismo día: se añadió "Tarjeta de transporte"), y un vehículo dado de alta ANTES de ese crecimiento no recibe el enganche automáticamente — solo lo hace el onboarding, una vez, al alta. Sin un mecanismo que lo repare, cada ampliación del catálogo global deja atrás a la flota existente en silencio. Mitigado con auto-sanado en `aplicarDocumentoConfirmado` (si falta el enganche al confirmar un documento, se crea en el momento) — ver C-071 en `correcciones.md`. Sigue sin existir un backfill automático programado; el de hoy fue manual.
- Riesgo aceptado: el `UNIQUE(nombre, cliente_id)` con `cliente_id` nullable no impide a nivel de base de datos dos filas globales con el mismo nombre (Postgres trata `NULL` como distinto de sí mismo en índices únicos). La protección contra ese caso vive en la capa de aplicación (`seed.ts` para el global, comprobación explícita en el endpoint de alta para el propio de cada cliente), no en el esquema.

---

## DT-036 · Un mantenimiento nunca se supone "al día": sin fecha real, está "sin configurar"

- Fecha: 2026-08-13
- Area: Backend + Frontend / modelo de mantenimientos
- Decision: `mantenimientos_vehiculos.proximo_km` / `proxima_fecha` (el vencimiento) solo se calculan a partir de una `ultima_ejecucion_fecha` / `ultima_ejecucion_km` **real** — un dato que vino de un documento confirmado o de una corrección explícita de la persona. Nunca se fabrica una fecha de partida asumiendo "como si se hubiera hecho hoy". Sin una ejecución real detrás, el mantenimiento se enseña como **Sin configurar**, no como "Al día".
- Justificacion: tanto el alta de un vehículo nuevo (onboarding) como el backfill de huecos del catálogo (DT-035) calculaban el vencimiento asumiendo el día del alta/backfill como fecha de la última ejecución. Alberto lo señaló sin matices al ver la pantalla de pestañas nueva: *"yo no te he dicho cuándo se ha hecho anteriormente cada uno, tú has supuesto y eso está mal"*. Un vencimiento calculado sobre un dato inventado no es una alerta útil — es peor que no tener la alerta, porque parece confiable y no lo es.
- Estados de la pantalla `/mantenimientos` (tres pestañas, no dos): **Caducado** (vencido de verdad), **Al día** (tiene una ejecución real y no está vencido), **Sin configurar** (nunca se ha registrado cuándo se hizo, y por tanto no hay vencimiento que calcular). Las tres pestañas comparten la misma tarjeta con "Editar"/"Resolver" — antes "Al día" era de solo lectura.
- Pendiente de revisar con el mismo criterio: el propio flujo de onboarding (`onboarding.routes.ts`) sigue fabricando `proximo_km`/`proxima_fecha` para cada vehículo nuevo asumiendo el día del alta. No se tocó en esta pasada (fuera del incidente concreto que la motivó); si vuelve a dar el mismo síntoma, aplicar aquí el mismo criterio.

---

## DT-037 · Intro del hero con logo grande → cabecera (patrón compartido con RentOS)

- Fecha: 2026-08-18
- Area: Frontend / landing (`app/src/app/page.tsx`, `app/src/components/marketing/hero-intro.tsx`, `app/src/app/globals.css`)
- Decision: Al cargar la landing, un logo grande se muestra centrado sobre el hero, se queda quieto un momento y se encoge con la Web Animations API hasta ocupar exactamente el hueco del logo de la cabecera (posición y tamaño medidos en tiempo real con `getBoundingClientRect`, no valores fijos). Solo cuando esa animación termina se revela el resto del hero: la foto entra deslizándose desde la izquierda y el texto + las tarjetas aparecen en cascada. Un `<script>` inline añade la clase `pilotos-intro` al `<html>` antes del primer pintado, para que el CSS pueda ocultar el estado final (logo de cabecera, foto, texto, tarjetas) sin parpadeo mientras la intro corre.
- Alternativa descartada: mantener las animaciones de entrada disparándose todas a la vez al montar (lo que había antes) — se veía bien pero no comunicaba "esto es PilotOS" con la fuerza de un logo protagonista, y no daba pie a que la foto entrara con sensación de movimiento.
- Justificacion: **este patrón ya existía en RentOS** (`RentOS/nexos-api/frontend/index.html`, función `heroIntro()`) y funcionaba bien. Se replicó tal cual en vez de inventar uno nuevo — la regla de arquitectura NexOS de reutilizar antes que duplicar aplica también a un patrón de UI/animación, no solo a lógica de negocio. Si otro producto OS quiere el mismo efecto de intro en su landing, la referencia es este componente (`hero-intro.tsx`) o el de RentOS, no reinventarlo por tercera vez.
- Impacto: Respeta `prefers-reduced-motion` (salta directo al estado final, sin logo grande) y tiene una red de seguridad por `setTimeout` de 6s por si `getBoundingClientRect` no encuentra medidas válidas (imagen que no llega a cargar, etc.) — nunca se queda la landing sin logo de cabecera ni contenido visible.
- Riesgo aceptado: sin JavaScript, el hero se queda oculto (mismo trade-off que RentOS) — es una landing moderna que ya asume JS para el resto de interacciones, no una degradación aceptable para un sitio que necesite funcionar sin JS.

---

## DT-038 · Tarifa única y PilotOS Partners: PilotOS solo comunica hechos a NexOS Pay

- Fecha: 2026-11-24
- Area: Backend + Frontend / facturación (`lib/nexos-pay.ts`, `services/billing-sync.service.ts`, `routes/vehiculo.routes.ts`, `routes/onboarding.routes.ts`, onboarding de la app)
- Decision: la tarifa (5,99 € el autónomo con un taxi, +2 € por asalariado, +3 € por vehículo adicional) y las comisiones de las asociaciones **viven en NexOS Pay** (ADR-0018 de Pay). PilotOS no calcula precios ni comisiones: solo comunica (a) el **código de asociación** del alta, (b) el número ABSOLUTO de asalariados activos y (c) el de vehículos adicionales (activos menos el primero, que va incluido).
- Claves de componentes por plan (`clavesComponentes`): la tarifa única (`pilotos_taxi`) factura con `asalariados_adicionales` y `vehiculos_adicionales`; los planes antiguos (Control/Pro) conservan `asalariados_facturables` a 7,90 €. Las claves son distintas a propósito: Pay reescribe el precio unitario desde el catálogo en cada cambio de cantidad, y cambiar el precio de la clave antigua repreciaría a quien ya la tiene.
- El plan lo decide Pay (`consultarEntitlement`). Si no responde, se usa la clave de siempre y Pay valida (un plan que no corresponde devuelve 409, sin cobrar nada). Los vehículos solo se sincronizan con la tarifa única.
- Código de asociación: campo opcional en el onboarding (también con el parámetro `ref` en la URL), columna nula `onboarding.codigo_asociacion`. Solo letras, números, guion y guion bajo (máx. 64); lo demás se descarta. No cambia el precio ni la exención. Un código inválido **no bloquea el alta**: Pay avisa.
- Activación: el cambio de tarifa para altas nuevas es de **configuración**, no de código: `NEXOS_PAY_PLAN_DEFECTO=pilotos_taxi` y `NEXOS_PAY_PLAN_PRO=pilotos_taxi`. Sin ello, el comportamiento actual no cambia.
- Pendiente: PilotOS crea hoy a sus clientes en `fase_prueba` (sin cobro); cobrar con tarjeta tras la prueba requiere integrar la contratación de Pay (ADR-0013) y no forma parte de esta decisión.

## DT-039 · Contratación con tarjeta: PilotOS pide el enlace a NexOS Pay y no construye pantalla propia

- Fecha: 2026-11-24
- Area: Backend + Frontend / facturación (`lib/nexos-pay.ts`, `routes/suscripcion.routes.ts`, `components/features/tu-plan.tsx`, panel del patrón)
- Decision: el paso de prueba a pago lo hace la contratación de NexOS Pay (ADR-0013 + ADR-0019 de Pay). PilotOS **no enseña precios, no pide datos fiscales y no toca la tarjeta**. El patrón pulsa «Contratar» en la tarjeta «Tu plan» del Panel. El backend pide a Pay el enlace (`POST /internal/billing/contrataciones/enlace` con la cuenta del patrón y la vuelta `APP_URL/admin?contratacion=vuelta`) y la app redirige. Pay enseña el precio real (tarifa + asalariados + vehículos), pide los datos de facturación, recoge el «acepto» y registra la tarjeta en Stripe. Pay **convierte la suscripción de prueba que ya existe**: no se crea otra, y se conservan los extras y la asociación.
- Estado: `GET /api/suscripcion` lee `/contrataciones/consulta`. La tarjeta enseña «Activa tu plan» (con el fin de la prueba si lo hay), «Te falta añadir la tarjeta», «Estamos confirmando tu tarjeta» (al volver), «Todo listo» (primer cobro al terminar la prueba) o «Plan activo». Si Pay no responde o está apagado, no se enseña nada.
- `/api/suscripcion` va montado **antes** del guardia de Pay: un patrón con el acceso suspendido tiene que poder ver su plan y contratar. Lleva su propio `requireAuth` + `requirePatron`; un conductor recibe 403.
- Fin de la prueba sin tarjeta: Pay solo avisa, no corta (regla de Pay). Los patrones que ya están en prueba siguen igual: no se les cobra nada sin su «acepto» y su tarjeta.
- Supera el «Pendiente» de DT-038.

## DT-040 · Fin de la prueba: cuenta atrás de 5 días y corte sin margen (Pay ADR-0020)

- Fecha: 2026-11-25
- Area: Backend + Frontend / acceso (`routes/suscripcion.routes.ts`, `middleware/billing-access.middleware.ts`, `components/features/acceso-pilotos.tsx`, layouts del panel y del conductor)
- Decision (Alberto, 2026-11-25): el paso a pago no está en el panel; ocurre al **terminar la prueba**.
  - Los **últimos 5 días**, si no ha contratado, se ve en toda la app (panel y vista del conductor, también en el móvil) «Te quedan N días de prueba gratuita» con «Activar PilotOS». El aviso del conductor no tiene botón: solo el patrón contrata.
  - Terminada la prueba sin contratar, **se corta sin margen**. Se entra, pero todo está bloqueado: pantalla «Tu prueba gratuita ha terminado» con «Reactivar PilotOS» (o «PilotOS está en pausa» para el conductor). Los datos se conservan.
  - Se contrata **lo que hay activo en ese momento**. Antes de pedir el enlace a Pay, `POST /api/suscripcion/contratar` reenvía la foto actual de asalariados y vehículos. Pay calcula el primer cobro con los componentes del día en que se activa.
- Quién decide: Pay (`acceso.allowed=false`, `reason: trial_ended_contract_required`). PilotOS solo lo aplica, con el guardia de siempre (402) y `GET /api/suscripcion/acceso`, que pregunta a Pay sin caché para que quien acaba de pagar entre al momento.
- Activación: Pay `CONTRATACION_OBLIGATORIA_PRODUCTOS=pilotos` + PilotOS `NEXOS_PAY_ENFORCE_ACCESS=true`. Antes, revisar los patrones con la prueba ya vencida (runbook de Pay).
- Si Pay no responde: ni aviso ni bloqueo.
- Se retira la tarjeta «Tu plan» del Panel (DT-039).
- Altas y bajas de extras (Alberto, 2026-11-25): **se cobra lo que haya el día del cobro** (el día en que acabó la prueba, cada mes), sin prorrateo. Los días entre un alta y el siguiente cobro no se cobran, y una baja antes del cobro ya no se cobra. Pay ya funcionaba así (renovación con `importeMensual` del día). La app lo dice al dar de alta o de baja a un asalariado o un vehículo adicional («Su suplemento irá en tu próxima factura. Los días hasta entonces no se cobran», o en prueba «…se sumará a tu cuota cuando empieces a pagar»). El primer vehículo va incluido y no lleva aviso. Sin importes en PilotOS: los precios son de Pay.
- Cortesía con fecha (Pay ADR-0021, 2026-11-25): si en ONE se da cortesía por un periodo o hasta una fecha, PilotOS usa la misma cuenta atrás y el mismo bloqueo, con el texto «periodo gratuito» (`gratisPor: 'cortesia'`). La cortesía para siempre no tiene aviso ni corte.

## DT-041 · PilotOS Partners: panel de las asociaciones (2026-11-25)

- Decisión (Alberto): al dar de alta una asociación en ONE, PilotOS le manda un correo de bienvenida con su código y un enlace para crear usuario y contraseña. **Una cuenta por asociación.** El panel está en PilotOS: botón «Partners · acceso para asociaciones» en `/login` → `/partners`.
- El código NO abre el panel (lo tienen todos los socios); entra con usuario (o el correo) y contraseña.
- Tabla `pilotos.partner_cuentas` (migración `20261125200000_partner_cuentas`, aditiva). Solo cómo entra la asociación; el partner y sus números son de Pay (ADR-0022).
- Sincronización `sincronizarPartners` (scheduler cada 10 min con candado, y 30 s tras arrancar): lee de Pay las asociaciones con acuerdo de PilotOS; a la nueva con correo le crea la cuenta y le manda la bienvenida; reintenta si el correo no salió; reenvía si cambia el correo antes de crear el acceso; desactiva la que deja de ser partner. Si Pay no responde, no toca nada.
- Enlaces de un solo uso: bienvenida 14 días, recuperación 60 min; en la base solo la huella SHA-256. «He olvidado mi contraseña» reenvía la bienvenida si aún no hay acceso.
- Sesión propia: cookie `pilotos_partner` (HttpOnly, 12 h) firmada con una clave derivada de `JWT_SECRET`, así que no abre ninguna ruta de taxistas. Cambiar la contraseña cierra las sesiones anteriores. Límite de intentos y comprobación de `Origin` en lo que escribe.
- Panel `/partners/panel`: comisión estimada del mes, progreso hacia el siguiente tramo, socios dados de alta, cuántos pagan, pendiente de liquidar, historial de 12 meses, liquidaciones, código y enlace para compartir (copiar / WhatsApp). Solo números: ningún dato de socios.
- Correo: sale con el SMTP de PilotOS (`SMTP_URL`, info@), el mismo de las bienvenidas.
- Pruebas: `tests/smoke.partners.test.ts` (21).

## DT-042 · Límite de intentos por IP y cuenta (2026-11-25)

- Medido en producción: la app llama al backend saliendo por `api.pilotos…` y Traefik pone la IP del propio servidor, así que **todas** las peticiones por la app compartían un único contador (10 intentos / 15 min para todos los taxistas juntos). La suplantación de IP que avisaba `ERR_ERL_PERMISSIVE_TRUST_PROXY` no era explotable (Traefik descarta el `X-Forwarded-For` del cliente).
- Arreglo: `lib/limite-intentos.ts`. Contador por IP + cuenta (teléfono normalizado, usuario de partner o huella del enlace) en `/api/auth/*` y `/api/partners/*`; `trust proxy` = solo redes internas (`loopback, linklocal, uniquelocal`) en vez de `true`.
- Pruebas: `tests/limite-intentos.test.ts`.

## DT-043 · Gastos fijos con vigencia, gastos corregibles y mantenimientos sin fechas supuestas (2026-12-01)

Salió de la reunión de Alberto con una clienta real. Decisiones de Alberto:

- **Panel:** tarjeta «Tu reparto» (lo que le toca al dueño del neto) entre Neto y Gastos. El beneficio ya era tu reparto − gastos; faltaba enseñar el paso.
- **Gastos fijos:** se añaden en cualquier momento (no solo en el alta), con nombre e importe > 0 obligatorios y el mes desde el que cuentan (`fecha_inicio`). Para quitarlos, dos casos: **dar de baja** (`fecha_baja`: cuenta hasta ese mes incluido, lo anterior se queda) y **borrar** (era un error: desaparece de todos los meses). Ya no hay interruptor activo/inactivo sin fecha. Pocas sugerencias (autónomo, seguro, gestoría, emisora, cuota del coche) y aviso, sin bloquear, si el nombre parece un impuesto (131, IGIC, IRPF, renta…).
- **Gastos variables:** el dueño puede corregirlos y borrarlos. Al apuntar uno de mantenimiento a mano, elige qué mantenimientos deja al día (antes solo lo hacía el gasto que salía de una factura).
- **Documentos:** el dueño puede borrar uno que todavía no se ha aplicado (la foto que no se va a leer bien nunca). Uno aplicado no: ya creó su gasto y puso al día sus mantenimientos.
- **Mantenimientos:** el alta y los personalizados nacen **sin** próximo km ni fecha. Antes se daba por hecho que todo se había hecho el día del alta y el panel enseñaba «al día» lo que nadie había configurado. Los impuestos siguen en la lista, al final y tras una línea. Fuera «Cambio de aceite (test)», que una prueba automática dejó en el catálogo global.
- **Datos existentes:** `backend/scripts/arreglo-2026-12-01-mantenimientos.sql` (nunca hechos, sin seguimiento, sin documento y sin edición manual → sin configurar; quita el de prueba). Se aplica en producción con copia previa, en el mismo despliegue.
- Migración aditiva `20261201100000_gastos_fijos_vigencia`. Pruebas: `tests/smoke.economia.test.ts`.

## DT-044 · ITV de autotaxi según la edad, y mantenimientos solo por foto o «Modificar» (2026-12-01)

Decisiones de Alberto:

- **ITV de un autotaxi:** hasta 5 años, cada año; con 5 años o más, cada 6 meses. La edad se mira el día en que se pasa la ITV. Solo afecta a «ITV del vehículo»; taxímetro e inspección municipal siguen con su periodicidad. Una sola función, `backend/src/lib/periodicidad.ts`, la usan todos los caminos: foto en la app y por GlorIA (`aplicarDocumentoConfirmado`), «Modificar», el gasto que pone al día y la vista previa del lector. Si el dueño fijó su propia periodicidad, manda la suya.
- **Año de matriculación:** obligatorio en el alta (antes no se pedía y se guardaba la fecha del alta) y editable en Flota. No se enseña en otro sitio. Al cambiarlo, se recalcula la próxima ITV ya hecha. Los dos taxis de 2018 se corrigieron a mano en producción (registro `VEHICULO_ANIO_CORREGIDO`).
- **Mantenimientos:** cada uno tiene dos acciones, **Subir foto** (el mismo lector de Documentos y GlorIA, se confirma ahí mismo, y si hay importe registra el gasto) y **Modificar** (solo cuándo se hizo y los km; la periodicidad propia y «no aplica a este coche» van en «Más opciones»). Se quitan «Resolver», que perdía el importe, y el formulario de seis campos. Se mantienen la subida en Documentos y en Nuevo gasto: van al mismo lector.
