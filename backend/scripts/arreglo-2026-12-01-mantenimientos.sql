-- Arreglo de datos 2026-12-01 (decidido por Alberto el 2026-12-01).
--
-- 1. Mantenimientos que NADIE ha configurado vuelven a «sin configurar».
--    El alta daba por hecho que todo se había hecho el día del alta (aceite a
--    km_actuales + 12.000, ITV a un año…), así que el panel enseñaba «al día»
--    cosas que nadie había tocado. Se limpia el próximo km/fecha SOLO de los
--    que cumplen TODO esto:
--      · nunca hechos (sin última fecha ni últimos km),
--      · sin seguimiento (nadie los ha resuelto),
--      · sin documento enganchado,
--      · nadie los ha editado a mano (ningún MANTENIMIENTO_ACTUALIZADO en el
--        registro de eventos): si alguien puso la fecha de su ITV, se respeta.
--
-- 2. Se quita «Cambio de aceite (test)»: lo creó una prueba automática en el
--    catálogo GLOBAL y lo veían todos los clientes. Se borran sus enganches
--    que no tengan historia y el catálogo se desactiva (no se borra si algún
--    enganche tiene historia, para no perderla).
--
-- Uso: psql -v ON_ERROR_STOP=1 -f este_fichero  (todo en una transacción).
-- Antes, en producción: copia de seguridad de la base de datos.

BEGIN;

CREATE TEMP TABLE _sin_configurar ON COMMIT DROP AS
SELECT m.id
FROM pilotos.mantenimientos_vehiculos m
WHERE m.ultima_ejecucion_fecha IS NULL
  AND m.ultima_ejecucion_km IS NULL
  AND (m.proximo_km IS NOT NULL OR m.proxima_fecha IS NOT NULL)
  AND NOT EXISTS (SELECT 1 FROM pilotos.seguimiento_mantenimiento s WHERE s.mantenimiento_vehiculo_id = m.id)
  AND NOT EXISTS (SELECT 1 FROM pilotos.documentos d WHERE d.mantenimiento_vehiculo_id = m.id)
  AND NOT EXISTS (
      SELECT 1 FROM ledger."Eventos" e
      WHERE e.tipo_evento = 'MANTENIMIENTO_ACTUALIZADO'
        AND e.datos->>'mantenimiento_id' = m.id
  );

SELECT count(*) AS mantenimientos_a_sin_configurar FROM _sin_configurar;

UPDATE pilotos.mantenimientos_vehiculos m
SET proximo_km = NULL,
    proxima_fecha = NULL,
    estado = 'PENDIENTE',
    ultimo_nivel_aviso_km = NULL,
    ultimo_nivel_aviso_dias = NULL,
    updated_at = now()
WHERE m.id IN (SELECT id FROM _sin_configurar);

-- 2. El mantenimiento de prueba.
CREATE TEMP TABLE _test_sin_historia ON COMMIT DROP AS
SELECT m.id
FROM pilotos.mantenimientos_vehiculos m
JOIN pilotos.mantenimiento_catalogo c ON c.id = m.catalogo_id
WHERE c.nombre = 'Cambio de aceite (test)'
  AND NOT EXISTS (SELECT 1 FROM pilotos.seguimiento_mantenimiento s WHERE s.mantenimiento_vehiculo_id = m.id)
  AND NOT EXISTS (SELECT 1 FROM pilotos.documentos d WHERE d.mantenimiento_vehiculo_id = m.id);

SELECT count(*) AS enganches_de_prueba_a_borrar FROM _test_sin_historia;

DELETE FROM pilotos.mantenimientos_vehiculos WHERE id IN (SELECT id FROM _test_sin_historia);

-- Los que tuvieran historia (no debería haber) se desactivan en vez de borrarse.
UPDATE pilotos.mantenimientos_vehiculos m
SET activo = false, updated_at = now()
FROM pilotos.mantenimiento_catalogo c
WHERE c.id = m.catalogo_id AND c.nombre = 'Cambio de aceite (test)';

UPDATE pilotos.mantenimiento_catalogo SET activo = false WHERE nombre = 'Cambio de aceite (test)';

COMMIT;
