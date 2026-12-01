'use client';

import { esMantenimientoImpuesto } from '@/lib/utils/estados';
import { Fragment, useEffect, useState } from 'react';
import { PageHeader } from '@/components/layout';
import { Card, Skeleton, Button, Input } from '@/components/ui';
import { getVehiculos, getMantenimientosVehiculo, crearMantenimientoPersonalizado } from '@/lib/api';
import { FilaMantenimiento } from '@/components/features/fila-mantenimiento';
import { getSessionUser } from '@/lib/auth';
import type { Vehiculo, MantenimientoVehiculo } from '@/types';

const esImpuesto = esMantenimientoImpuesto;

export default function MantenimientosPage() {
  const [vehiculos, setVehiculos] = useState<Vehiculo[]>([]);
  const [mantenimientos, setMantenimientos] = useState<Record<string, MantenimientoVehiculo[]>>({});
  const [loading, setLoading] = useState(true);
  const [selectedVehiculo, setSelectedVehiculo] = useState<string | null>(null);
  const [user, setUser] = useState<ReturnType<typeof getSessionUser>>(null);
  const [tab, setTab] = useState<'caducado' | 'al_dia' | 'sin_configurar'>('caducado');
  const [aviso, setAviso] = useState<string | null>(null);


  // Estado para añadir un mantenimiento propio (2026-08-13): lo que exige un
  // ayuntamiento no tiene por qué aplicarle a otro cliente, así que esto no
  // toca el catálogo global — crea uno visible solo para este cliente.
  const [addingCustom, setAddingCustom] = useState(false);
  const [customForm, setCustomForm] = useState({ nombre: '', tipo: 'POR_FECHA' as 'POR_KILOMETRAJE' | 'POR_FECHA' | 'SEGUN_USO', frecuencia_km: '', frecuencia_meses: '' });
  const [customLoading, setCustomLoading] = useState(false);
  const [customError, setCustomError] = useState<string | null>(null);

  async function fetchData() {
    setLoading(true);
    setUser(getSessionUser());
    try {
      const r = await getVehiculos();
      if (!r.data || r.data.length === 0) return;
      setVehiculos(r.data);
      if (!selectedVehiculo) setSelectedVehiculo(r.data[0].id);

      const entries = await Promise.all(
        r.data.map(async (v) => {
          try {
            const mRes = await getMantenimientosVehiculo(v.id);
            return [v.id, mRes.data || []] as const;
          } catch {
            return [v.id, []] as const;
          }
        }),
      );
      setMantenimientos(Object.fromEntries(entries));
    } catch {
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchData();
  }, []);

  // Al abrir (o cambiar de taxi), la primera pestaña con algo dentro. Si no
  // hay nada configurado todavía, se abre «Sin configurar» en vez de una
  // pestaña «Caducado» vacía que parecía decir que todo estaba al día.
  const [pestañaElegidaPara, setPestañaElegidaPara] = useState<string | null>(null);
  useEffect(() => {
    if (!selectedVehiculo || pestañaElegidaPara === selectedVehiculo) return;
    const lista = mantenimientos[selectedVehiculo];
    if (!lista) return;
    const vencido = lista.some((m) => m.vencido_real === true || m.estado === 'VENCIDO');
    const configurado = lista.some((m) => m.ultima_ejecucion_fecha || m.proximo_km != null || m.proxima_fecha);
    setTab(vencido ? 'caducado' : configurado ? 'al_dia' : 'sin_configurar');
    setPestañaElegidaPara(selectedVehiculo);
  }, [selectedVehiculo, mantenimientos, pestañaElegidaPara]);

  async function handleCrearCustom(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedVehiculo) return;
    setCustomError(null);
    if (!customForm.nombre.trim()) { setCustomError('Falta el nombre.'); return; }
    if (customForm.tipo === 'POR_KILOMETRAJE' && !customForm.frecuencia_km) {
      setCustomError('Indica cada cuántos km.'); return;
    }
    if (customForm.tipo === 'POR_FECHA' && !customForm.frecuencia_meses) {
      setCustomError('Indica cada cuántos meses.'); return;
    }
    setCustomLoading(true);
    try {
      const r = await crearMantenimientoPersonalizado(selectedVehiculo, {
        nombre: customForm.nombre.trim(),
        tipo: customForm.tipo,
        frecuencia_km: customForm.frecuencia_km ? parseInt(customForm.frecuencia_km, 10) : undefined,
        frecuencia_meses: customForm.frecuencia_meses ? parseInt(customForm.frecuencia_meses, 10) : undefined,
      });
      if (r.status !== 'OK') {
        setCustomError(r.error === 'ya_existe' ? 'Ya tienes un mantenimiento con ese nombre.' : 'No se pudo crear.');
        return;
      }
      setAddingCustom(false);
      setCustomForm({ nombre: '', tipo: 'POR_FECHA', frecuencia_km: '', frecuencia_meses: '' });
      await fetchData();
    } catch {
      setCustomError('No se pudo crear.');
    } finally {
      setCustomLoading(false);
    }
  }

  if (loading) {
    return (
      <>
        <PageHeader title="Mantenimientos" description="Seguimiento de revisiones, vencimientos y obligaciones" />
        <div className="space-y-3">
          {[1, 2, 3].map((i) => <Skeleton key={i} className="h-20 w-full" />)}
        </div>
      </>
    );
  }

  const currentMants = selectedVehiculo ? (mantenimientos[selectedVehiculo] || []) : [];
  // Tres estados, no dos (2026-08-13, C-072: Alberto lo pidió por pestañas).
  // "Pendiente" en la base de datos no es ninguno de los tres tal cual (ver
  // etiquetaDe) — lo que separa las listas es si hay algo que hacer y por
  // qué, no el estado crudo:
  //   CADUCADO      → venció, hay que resolverlo ya.
  //   SIN CONFIGURAR → nunca se ha hecho Y no hay ninguna fecha/km calculado
  //                    (ni km ni meses de periodicidad) — no hay nada que
  //                    vigilar todavía porque no se sabe cada cuánto toca.
  //   AL DÍA        → todo lo demás: tiene una fecha/km futuro vigilado, o
  //                    ya se resolvió alguna vez y no toca de nuevo aún.
  const caducados = currentMants.filter((m) => m.vencido_real === true || m.estado === 'VENCIDO');
  const sinConfigurar = currentMants.filter(
    (m) => !caducados.includes(m) && !m.ultima_ejecucion_fecha && m.proximo_km == null && !m.proxima_fecha,
  );
  const alDia = currentMants.filter((m) => !caducados.includes(m) && !sinConfigurar.includes(m));

  const PESTAÑAS = [
    { id: 'caducado' as const, etiqueta: 'Caducado', lista: caducados },
    { id: 'al_dia' as const, etiqueta: 'Al día', lista: alDia },
    { id: 'sin_configurar' as const, etiqueta: 'Sin configurar', lista: sinConfigurar },
  ];
  const pestañaActual = PESTAÑAS.find((p) => p.id === tab) ?? PESTAÑAS[0];
  // Los impuestos van en la misma lista (se quiere ver si están al día o
  // caducados), pero al final y separados por una línea: no son del coche
  // (2026-12-01, decisión de Alberto).
  const listaOrdenada = [
    ...pestañaActual.lista.filter((m) => !esImpuesto(m.catalogo.nombre)),
    ...pestañaActual.lista.filter((m) => esImpuesto(m.catalogo.nombre)),
  ];
  const primerImpuesto = listaOrdenada.findIndex((m) => esImpuesto(m.catalogo.nombre));

  const isPatron = user?.es_patron || user?.role === 'admin';

  return (
    <>
      <PageHeader title="Mantenimientos" description="Sube la foto del papel o dinos cuándo se hizo: la próxima la calcula PilotOS" />

      {aviso && (
        <div role="status" className="mb-4 rounded-lg border border-emerald-500/30 bg-emerald-500/5 px-4 py-3 text-sm text-emerald-300">
          {aviso}
        </div>
      )}

      {vehiculos.length === 0 ? (
        <Card className="py-8 text-center text-zinc-500">Sin vehiculos registrados</Card>
      ) : (
        <>
          {/* Vehicle selector + añadir mantenimiento propio */}
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            {vehiculos.length > 1 ? (
              <select
                className="h-10 rounded-lg border border-zinc-700 bg-zinc-900 px-3 text-sm text-zinc-100 focus:border-pilot-lime focus:outline-none"
                value={selectedVehiculo || ''}
                onChange={(e) => setSelectedVehiculo(e.target.value)}
              >
                {vehiculos.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.matricula} — {v.marca} {v.modelo}
                  </option>
                ))}
              </select>
            ) : <div />}

            {isPatron && selectedVehiculo && !addingCustom && (
              <Button size="sm" variant="outline" onClick={() => setAddingCustom(true)}>
                + Añadir mantenimiento
              </Button>
            )}
          </div>

          {/* Alta de un mantenimiento propio del cliente (2026-08-13): lo que
              exige un ayuntamiento no tiene por qué exigirlo otro. No toca el
              catálogo global, solo el de este cliente. */}
          {addingCustom && (
            <Card className="mb-6 flex flex-col gap-3">
              <p className="text-sm font-semibold text-pilot-lime">Nuevo mantenimiento (solo para ti)</p>
              <form onSubmit={handleCrearCustom} className="flex flex-col gap-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="space-y-1 sm:col-span-2">
                    <label className="text-[10px] uppercase text-zinc-500">Nombre</label>
                    <Input
                      className="h-9 text-sm"
                      placeholder="p. ej. Inspección técnica autotaxi"
                      value={customForm.nombre}
                      onChange={(e) => setCustomForm({ ...customForm, nombre: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] uppercase text-zinc-500">Tipo</label>
                    <select
                      className="h-9 w-full rounded border border-zinc-700 bg-zinc-900 px-2 text-sm text-zinc-100"
                      value={customForm.tipo}
                      onChange={(e) => setCustomForm({ ...customForm, tipo: e.target.value as typeof customForm.tipo })}
                    >
                      <option value="POR_FECHA">Por fecha</option>
                      <option value="POR_KILOMETRAJE">Por kilometraje</option>
                      <option value="SEGUN_USO">Según uso</option>
                    </select>
                  </div>
                </div>

                {customForm.tipo === 'POR_FECHA' && (
                  <div className="w-40 space-y-1">
                    <label className="text-[10px] uppercase text-zinc-500">Cada cuántos meses</label>
                    <Input
                      type="number" className="h-9 text-sm" placeholder="12"
                      value={customForm.frecuencia_meses}
                      onChange={(e) => setCustomForm({ ...customForm, frecuencia_meses: e.target.value })}
                    />
                  </div>
                )}
                {customForm.tipo === 'POR_KILOMETRAJE' && (
                  <div className="w-40 space-y-1">
                    <label className="text-[10px] uppercase text-zinc-500">Cada cuántos km</label>
                    <Input
                      type="number" className="h-9 text-sm" placeholder="15000"
                      value={customForm.frecuencia_km}
                      onChange={(e) => setCustomForm({ ...customForm, frecuencia_km: e.target.value })}
                    />
                  </div>
                )}

                {customError && <p className="text-xs text-red-400">{customError}</p>}

                <div className="flex justify-end gap-2">
                  <Button size="sm" variant="ghost" type="button" disabled={customLoading} onClick={() => { setAddingCustom(false); setCustomError(null); }}>
                    Cancelar
                  </Button>
                  <Button size="sm" type="submit" disabled={customLoading} className="bg-pilot-lime text-black hover:bg-pilot-lime/90">
                    Guardar
                  </Button>
                </div>
              </form>
            </Card>
          )}

          {/* Pestañas: caducado / al día / sin configurar (2026-08-13, C-072) */}
          <div className="mb-4 flex gap-1 border-b border-zinc-800">
            {PESTAÑAS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setTab(p.id)}
                className={`px-3 py-2 text-sm font-medium border-b-2 transition-colors ${
                  tab === p.id
                    ? 'border-pilot-lime text-pilot-lime'
                    : 'border-transparent text-zinc-500 hover:text-zinc-300'
                }`}
              >
                {p.etiqueta} ({p.lista.length})
              </button>
            ))}
          </div>

          {pestañaActual.lista.length > 0 && (
            <div className="mb-6">
              <div className="space-y-2">
                {listaOrdenada.map((m, i) => (
                  <Fragment key={m.id}>
                  {i === primerImpuesto && (
                    <div className="flex items-center gap-3 pt-4 pb-1" role="separator" aria-label="Impuestos">
                      <span className="text-[11px] font-bold uppercase tracking-widest text-zinc-500">Impuestos</span>
                      <span className="h-px flex-1 bg-zinc-800" />
                    </div>
                  )}
                  {selectedVehiculo && (
                    <FilaMantenimiento
                      m={m}
                      vehiculoId={selectedVehiculo}
                      esPatron={Boolean(isPatron)}
                      onCambio={(mensaje) => { setAviso(mensaje); fetchData(); }}
                    />
                  )}
                  </Fragment>
                ))}
              </div>
            </div>
          )}

          {currentMants.length === 0 ? (
            <Card className="py-8 text-center text-zinc-500">Sin mantenimientos registrados para este vehiculo</Card>
          ) : pestañaActual.lista.length === 0 && (
            <Card className="py-8 text-center text-zinc-500">
              {tab === 'caducado' && 'Nada caducado.'}
              {tab === 'al_dia' && 'Nada al día todavía.'}
              {tab === 'sin_configurar' && 'Todo tiene una periodicidad configurada.'}
            </Card>
          )}
        </>
      )}
    </>
  );
}
