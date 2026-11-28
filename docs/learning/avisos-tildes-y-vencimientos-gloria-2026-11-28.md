# Avisos sin tildes y GlorIA sin las fechas de los vencimientos

**Fecha:** 2026-11-28 · **Área:** avisos de mantenimiento e integración con GlorIA

| Problema | Causa | Solución | Prevención |
|---|---|---|---|
| Los avisos decían «proximo», «Vehiculo», «dias», «ITV del vehiculo» | Texto sin acentuar, y el nombre del catálogo (que es clave del lector de documentos) se enseñaba tal cual | Textos corregidos y `lib/nombreMantenimiento.ts` para lo que lee la persona; el catálogo no cambia | El nombre del catálogo no se enseña sin pasar por esa función |
| GlorIA no sabía cuándo toca la ITV | Al identificar el teléfono, PilotOS solo decía quién es | `/internal/usuario-por-telefono` añade `context.vencimientos` (dueño: sus coches; conductor: los suyos) | Probar las preguntas típicas del cliente con el modelo real |

La app (pantallas de mantenimientos) sigue enseñando el nombre del catálogo sin tildes.
