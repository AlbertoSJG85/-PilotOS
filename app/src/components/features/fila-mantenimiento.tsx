'use client';

/**
 * Un mantenimiento en la lista, con sus DOS formas de ponerlo al día
 * (2026-12-01, DT-044, decisión de Alberto: «o subes la foto, o lo modificas»;
 * la tercera es GlorIA por WhatsApp, que usa el mismo lector):
 *
 *  · Subir foto: se lee con el mismo lector que Documentos y GlorIA, se enseña
 *    lo leído y se confirma aquí mismo. Si es una factura con importe, queda
 *    también el gasto.
 *  · Modificar: solo «cuándo se hizo por última vez» (y los km, si va por km).
 *    La próxima la calcula PilotOS, con la misma regla en todos los caminos
 *    (la ITV de un autotaxi, según la edad del coche). Cada cuánto toca, o que
 *    no aplica a este coche, queda en «Más opciones».
 *
 * Se quitó «Resolver»: era un tercer botón para lo mismo y perdía el importe.
 */

import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Camera, Pencil, ChevronDown } from 'lucide-react';
import { Card, Badge, Button, Input } from '@/components/ui';
import { uploadFoto, updateMantenimientoVehiculo } from '@/lib/api';
import {
  registrarDocumentoVehiculo, confirmarDocumento, borrarDocumentoVehiculo, type PropuestaDocumento,
} from '@/lib/api/documentos-vehiculo';
import { etiquetaTipoMantenimiento, nombreMantenimiento } from '@/lib/utils/estados';
import { formatKm, formatDate, formatCurrency } from '@/lib/utils';
import type { MantenimientoVehiculo } from '@/types';

function etiquetaDe(m: MantenimientoVehiculo): { texto: string; variant: 'success' | 'warning' | 'danger' } {
  if (m.vencido_real || m.estado === 'VENCIDO') return { texto: 'TOCA YA', variant: 'danger' };
  if (m.estado === 'RESUELTO') return { texto: 'HECHO', variant: 'success' };
  if (m.ultima_ejecucion_fecha) return { texto: 'AL DÍA', variant: 'success' };
  return { texto: 'SIN HACER', variant: 'warning' };
}

/** Los que van por fecha no necesitan km. */
function vaPorKm(m: MantenimientoVehiculo): boolean {
  return ['POR_KILOMETRAJE', 'POR_KM', 'SEGUN_USO'].includes(m.catalogo.tipo);
}

function mensajeError(err: unknown, porDefecto: string): string {
  return err instanceof Error && err.message && !/^[a-z_]+$/.test(err.message) ? err.message : porDefecto;
}

const hoyIso = () => new Date().toISOString().slice(0, 10);

export function FilaMantenimiento({
  m,
  vehiculoId,
  esPatron,
  onCambio,
}: {
  m: MantenimientoVehiculo;
  vehiculoId: string;
  esPatron: boolean;
  /** Recarga la lista y enseña el mensaje de lo que ha pasado. */
  onCambio: (mensaje: string) => void;
}) {
  const nombre = nombreMantenimiento(m.catalogo.nombre);
  const [panel, setPanel] = useState<'foto' | 'modificar' | null>(null);
  const [trabajando, setTrabajando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // ── Foto ──────────────────────────────────────────────────────────
  const [doc, setDoc] = useState<{ id: string; propuesta: PropuestaDocumento } | null>(null);
  const [foto, setFoto] = useState({ fecha: '', km: '', importe: '' });

  async function handleFoto(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setPanel('foto');
    setDoc(null);
    setTrabajando(true);
    try {
      const subida = await uploadFoto(file);
      const r = await registrarDocumentoVehiculo(subida.url, vehiculoId);
      if (!r.data?.id || !r.propuesta) throw new Error('No se pudo leer la foto. Prueba con otra más nítida.');
      setDoc({ id: r.data.id, propuesta: r.propuesta });
      setFoto({
        fecha: r.propuesta.fecha ?? '',
        km: r.propuesta.km_documento !== undefined ? String(r.propuesta.km_documento) : '',
        importe: r.propuesta.importe !== undefined ? String(r.propuesta.importe) : '',
      });
    } catch (err) {
      setError(mensajeError(err, 'No se pudo leer la foto. Prueba con otra más nítida.'));
    } finally {
      setTrabajando(false);
    }
  }

  async function cancelarFoto() {
    // La foto ya está subida como documento pendiente: si se cancela, se borra
    // para que no se quede en Documentos esperando. Si no se puede (no es el
    // dueño), se queda ahí y el dueño decide.
    if (doc && esPatron) await borrarDocumentoVehiculo(doc.id).catch(() => undefined);
    setDoc(null);
    setPanel(null);
    setError(null);
  }

  async function guardarFoto(e: FormEvent) {
    e.preventDefault();
    if (!doc) return;
    if (!/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(foto.fecha.trim())) {
      setError('Escribe la fecha del papel así: 15/03/2026.');
      return;
    }
    if (['POR_KILOMETRAJE', 'POR_KM'].includes(m.catalogo.tipo) && !(Number(foto.km) > 0)) {
      setError('Escribe los km que tenía el coche ese día.');
      return;
    }
    const p = doc.propuesta;
    const importe = foto.importe ? Number(foto.importe.replace(',', '.')) : undefined;
    const km = foto.km ? Number(foto.km) : undefined;
    // Si todo coincide con lo leído y el lector ya lo reconoció como este
    // mantenimiento, se acepta tal cual. Si no, se guarda lo que dice la
    // persona, enganchado a ESTE mantenimiento.
    const acepta = p.fecha === foto.fecha.trim()
      && p.importe === importe
      && p.km_documento === km
      && p.mantenimientos_detectados.includes(m.catalogo.nombre);
    setTrabajando(true);
    setError(null);
    try {
      const r = acepta
        ? await confirmarDocumento(doc.id, true)
        : await confirmarDocumento(doc.id, false, {
          fecha: foto.fecha.trim(),
          importe,
          km_documento: km,
          valida_hasta: p.valida_hasta,
          mantenimientos: Array.from(new Set([...p.mantenimientos_detectados, m.catalogo.nombre])),
        });
      if (r.pendiente_revision) {
        onCambio(`${nombre}: enviado al dueño para que lo revise.`);
      } else {
        const puestos = (r.mantenimientos_actualizados ?? []).join(', ') || nombre;
        onCambio(`Al día: ${puestos}${r.gasto_id ? ' · gasto registrado' : ''}.`);
      }
      setDoc(null);
      setPanel(null);
    } catch (err) {
      setError(mensajeError(err, 'No se pudo guardar. Inténtalo de nuevo.'));
    } finally {
      setTrabajando(false);
    }
  }

  // ── Modificar ─────────────────────────────────────────────────────
  const [mod, setMod] = useState({ fecha: '', km: '', frecuencia: '', noAplica: false, masOpciones: false });

  function abrirModificar() {
    setError(null);
    setMod({
      fecha: m.ultima_ejecucion_fecha ? m.ultima_ejecucion_fecha.slice(0, 10) : hoyIso(),
      km: m.ultima_ejecucion_km != null ? String(m.ultima_ejecucion_km) : '',
      frecuencia: String((vaPorKm(m) ? m.frecuencia_km_personalizada : m.frecuencia_meses_personalizada) ?? ''),
      noAplica: !m.activo,
      masOpciones: false,
    });
    setPanel('modificar');
  }

  async function guardarModificar(e: FormEvent) {
    e.preventDefault();
    if (!mod.noAplica) {
      if (!mod.fecha) { setError('Escribe la fecha.'); return; }
      if (mod.fecha > hoyIso()) { setError('La fecha no puede ser posterior a hoy.'); return; }
      if (['POR_KILOMETRAJE', 'POR_KM'].includes(m.catalogo.tipo) && !(Number(mod.km) > 0)) {
        setError('Escribe los km que tenía el coche ese día.'); return;
      }
    }
    const frecuencia = mod.frecuencia ? Number(mod.frecuencia) : null;
    setTrabajando(true);
    setError(null);
    try {
      await updateMantenimientoVehiculo(m.id, {
        activo: !mod.noAplica,
        ...(mod.noAplica ? {} : {
          ultima_ejecucion_fecha: mod.fecha,
          ...(mod.km ? { ultima_ejecucion_km: Number(mod.km) } : {}),
        }),
        ...(vaPorKm(m)
          ? { frecuencia_km_personalizada: frecuencia }
          : { frecuencia_meses_personalizada: frecuencia }),
      });
      onCambio(mod.noAplica ? `${nombre}: marcado como que no aplica a este coche.` : `${nombre}: guardado. La próxima la calcula PilotOS.`);
      setPanel(null);
    } catch (err) {
      setError(mensajeError(err, 'No se pudo guardar. Inténtalo de nuevo.'));
    } finally {
      setTrabajando(false);
    }
  }

  const etiqueta = etiquetaDe(m);
  const idBase = `mant-${m.id}`;

  return (
    <Card className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-medium text-zinc-100">{nombre}</span>
            <Badge variant={etiqueta.variant}>{etiqueta.texto}</Badge>
            {!m.activo && <Badge variant="default">NO APLICA</Badge>}
          </div>
          <div className="mt-1 flex flex-wrap gap-x-4 text-xs text-zinc-500">
            <span>{etiquetaTipoMantenimiento(m.catalogo.tipo)}</span>
            {m.proximo_km != null && <span>Próximo: {formatKm(m.proximo_km)}</span>}
            {m.proxima_fecha && <span>Próxima: {formatDate(m.proxima_fecha)}</span>}
            {m.ultima_ejecucion_fecha && (
              <span className="text-emerald-400/80">
                Hecho el {formatDate(m.ultima_ejecucion_fecha)}
                {m.ultima_ejecucion_km != null && ` · ${formatKm(m.ultima_ejecucion_km)}`}
              </span>
            )}
          </div>
        </div>
        {panel === null && (
          <div className="flex shrink-0 gap-2">
            <label
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-pilot-lime px-3 text-xs font-medium text-pilot-lime transition-colors hover:bg-pilot-lime/10 focus-within:ring-2 focus-within:ring-pilot-lime"
              title="Sube la foto del papel (ITV, seguro, factura del taller…)"
            >
              <Camera className="h-3.5 w-3.5" /> Subir foto
              <input type="file" accept="image/*" className="sr-only" onChange={handleFoto} aria-label={`Subir foto de ${nombre}`} />
            </label>
            {esPatron && (
              <Button size="sm" variant="outline" onClick={abrirModificar} aria-label={`Modificar ${nombre}`}>
                <Pencil className="h-3.5 w-3.5" /> Modificar
              </Button>
            )}
          </div>
        )}
      </div>

      {/* ── Panel de la foto ── */}
      {panel === 'foto' && (
        <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-3">
          {trabajando && !doc && <p className="text-sm text-zinc-400">Leyendo la foto…</p>}
          {!trabajando && !doc && error && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-red-300">{error}</p>
              <Button size="sm" variant="ghost" onClick={cancelarFoto}>Cerrar</Button>
            </div>
          )}
          {doc && (
            <form onSubmit={guardarFoto} className="flex flex-col gap-3">
              <p className="text-xs font-semibold text-pilot-lime">Esto es lo que he leído. Corrígelo si hace falta.</p>
              {doc.propuesta.concepto && <p className="text-sm text-zinc-300">{doc.propuesta.concepto}</p>}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Input
                  id={`${idBase}-foto-fecha`}
                  label="Fecha del papel"
                  placeholder="15/03/2026"
                  value={foto.fecha}
                  onChange={(e) => setFoto({ ...foto, fecha: e.target.value })}
                />
                {vaPorKm(m) && (
                  <Input
                    id={`${idBase}-foto-km`}
                    label="Km ese día"
                    type="number"
                    inputMode="numeric"
                    value={foto.km}
                    onChange={(e) => setFoto({ ...foto, km: e.target.value })}
                  />
                )}
                <Input
                  id={`${idBase}-foto-importe`}
                  label="Importe (si lo pagaste)"
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  value={foto.importe}
                  onChange={(e) => setFoto({ ...foto, importe: e.target.value })}
                />
              </div>
              <p className="text-xs text-zinc-500">
                Pondrá al día: <span className="text-zinc-300">
                  {Array.from(new Set([...doc.propuesta.mantenimientos_detectados, m.catalogo.nombre])).map(nombreMantenimiento).join(', ')}
                </span>
                {foto.importe && Number(foto.importe) > 0 && <> · y registrará un gasto de {formatCurrency(Number(foto.importe))}</>}.
                La próxima fecha la calcula PilotOS.
              </p>
              {error && <p className="text-xs text-red-400">{error}</p>}
              <div className="flex justify-end gap-2">
                <Button type="button" size="sm" variant="ghost" onClick={cancelarFoto} disabled={trabajando}>Cancelar</Button>
                <Button type="submit" size="sm" disabled={trabajando}>{trabajando ? 'Guardando…' : 'Es correcto, guardar'}</Button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* ── Panel de modificar ── */}
      {panel === 'modificar' && (
        <form onSubmit={guardarModificar} className="flex flex-col gap-3 rounded-lg border border-zinc-800 bg-zinc-950 p-3">
          <p className="text-xs font-semibold text-pilot-lime">¿Cuándo se hizo por última vez?</p>
          {!mod.noAplica && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Input
                id={`${idBase}-mod-fecha`}
                label="Fecha"
                type="date"
                max={hoyIso()}
                value={mod.fecha}
                onChange={(e) => setMod({ ...mod, fecha: e.target.value })}
              />
              {vaPorKm(m) && (
                <Input
                  id={`${idBase}-mod-km`}
                  label={m.catalogo.tipo === 'SEGUN_USO' ? 'Km ese día (si lo sabes)' : 'Km ese día'}
                  type="number"
                  inputMode="numeric"
                  value={mod.km}
                  onChange={(e) => setMod({ ...mod, km: e.target.value })}
                />
              )}
            </div>
          )}
          <p className="text-xs text-zinc-500">La próxima la calcula PilotOS.</p>

          <button
            type="button"
            onClick={() => setMod({ ...mod, masOpciones: !mod.masOpciones })}
            className="inline-flex w-fit items-center gap-1 text-xs text-zinc-400 hover:text-zinc-200"
            aria-expanded={mod.masOpciones}
          >
            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${mod.masOpciones ? 'rotate-180' : ''}`} /> Más opciones
          </button>
          {mod.masOpciones && (
            <div className="grid grid-cols-1 gap-3 rounded-lg border border-zinc-800 p-3 sm:grid-cols-2">
              {m.catalogo.tipo !== 'SEGUN_USO' && (
                <Input
                  id={`${idBase}-mod-frec`}
                  label={vaPorKm(m) ? 'Cada cuántos km (vacío = el normal)' : 'Cada cuántos meses (vacío = el normal)'}
                  type="number"
                  inputMode="numeric"
                  placeholder={String((vaPorKm(m) ? m.catalogo.frecuencia_km : m.catalogo.frecuencia_meses) ?? '')}
                  value={mod.frecuencia}
                  onChange={(e) => setMod({ ...mod, frecuencia: e.target.value })}
                />
              )}
              <label className="flex items-center gap-2 text-sm text-zinc-300">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-pilot-lime"
                  checked={mod.noAplica}
                  onChange={(e) => setMod({ ...mod, noAplica: e.target.checked })}
                />
                No aplica a este coche
              </label>
            </div>
          )}

          {error && <p className="text-xs text-red-400">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={() => { setPanel(null); setError(null); }} disabled={trabajando}>Cancelar</Button>
            <Button type="submit" size="sm" disabled={trabajando}>{trabajando ? 'Guardando…' : 'Guardar'}</Button>
          </div>
        </form>
      )}
    </Card>
  );
}
