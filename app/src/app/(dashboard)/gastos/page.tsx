'use client';

import { Suspense, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Plus, Pencil, Trash2, CalendarX2, AlertTriangle } from 'lucide-react';
import { PageHeader } from '@/components/layout';
import { Card, Badge, Skeleton, Button, Input } from '@/components/ui';
import {
  getGastos, getGastosFijos, getResumenDashboard, updateGastoFijo,
  crearGastoFijo, darDeBajaGastoFijo, borrarGastoFijo, actualizarGasto, borrarGasto,
} from '@/lib/api';
import { formatCurrency, formatDate } from '@/lib/utils';
import {
  SUGERENCIAS_FIJOS, PERIODICIDADES_FIJO, etiquetaPeriodicidad, pareceImpuesto, AVISO_IMPUESTO, mesActualIso, nombreMes,
} from '@/lib/utils/gastos-fijos';
import { getSessionUser } from '@/lib/auth';
import type { Gasto, GastoFijo } from '@/types';
import { PeriodFilter, fechasDelPeriodo } from '@/components/features/period-filter';

const TIPO_BADGE: Record<string, 'success' | 'warning' | 'danger' | 'info' | 'default'> = {
  COMBUSTIBLE: 'warning',
  MANTENIMIENTO: 'info',
  SEGURO: 'success',
  IMPUESTO: 'danger',
  AUTONOMO: 'default',
  EMISORA: 'default',
  OTRO: 'default',
};

const TIPO_ETIQUETA: Record<string, string> = {
  COMBUSTIBLE: 'Combustible',
  MANTENIMIENTO: 'Mantenimiento',
  SEGURO: 'Seguro',
  IMPUESTO: 'Impuesto',
  AUTONOMO: 'Autónomo',
  EMISORA: 'Emisora',
  OTRO: 'Otro',
};

const selectCls = 'w-full h-9 rounded-lg border border-zinc-700 bg-zinc-900 px-2 text-sm text-zinc-100 focus:border-pilot-lime focus:outline-none';
const labelCls = 'text-[11px] font-medium text-zinc-500 uppercase tracking-wide';

function mensajeError(err: unknown, porDefecto: string): string {
  return err instanceof Error && err.message && !/^[a-z_]+$/.test(err.message) ? err.message : porDefecto;
}

/** Fijo nuevo vacío, con el mes en curso. */
const FIJO_VACIO = { descripcion: '', importe: '', periodicidad: 'MENSUAL', tipo: 'OTRO', desde: mesActualIso() };

function GastosPageContent() {
  const searchParams = useSearchParams();
  const { desde, hasta } = fechasDelPeriodo(searchParams);

  const [gastos, setGastos] = useState<Gasto[]>([]);
  const [gastosFuera, setGastosFuera] = useState<Gasto[]>([]);
  const [gastosFijos, setGastosFijos] = useState<GastoFijo[]>([]);
  const [variablesPeriodo, setVariablesPeriodo] = useState(0);
  const [fijosPeriodo, setFijosPeriodo] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<'variables' | 'fijos'>('variables');
  const [user, setUser] = useState<ReturnType<typeof getSessionUser>>(null);

  // Una sola acción abierta a la vez en toda la pantalla: editar, dar de baja
  // o confirmar un borrado. Así no se abren tres formularios a la vez.
  const [accion, setAccion] = useState<{ tipo: 'editar-fijo' | 'baja-fijo' | 'borrar-fijo' | 'editar-gasto' | 'borrar-gasto'; id: string } | null>(null);
  const [trabajando, setTrabajando] = useState(false);
  const [errorAccion, setErrorAccion] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const [editFijo, setEditFijo] = useState<{ descripcion: string; importe: string; periodicidad: string; tipo: string }>({ descripcion: '', importe: '', periodicidad: 'MENSUAL', tipo: 'OTRO' });
  const [mesBaja, setMesBaja] = useState(mesActualIso());
  const [editGasto, setEditGasto] = useState<{ descripcion: string; importe: string; fecha: string; tipo: string }>({ descripcion: '', importe: '', fecha: '', tipo: 'OTRO' });

  const [nuevoAbierto, setNuevoAbierto] = useState(false);
  const [nuevoFijo, setNuevoFijo] = useState(FIJO_VACIO);

  const fetchData = () => {
    setLoading(true);
    setUser(getSessionUser());
    Promise.all([
      getGastos({ desde, hasta }).then((r) => { if (r.data) setGastos(r.data); }),
      // Todos los gastos, sin filtro de fecha: sirve para avisar de los que
      // el periodo seleccionado está tapando (ver más abajo).
      getGastos().then((r) => { if (r.data) setGastosFuera(r.data); }),
      getGastosFijos().then((r) => { if (r.data) setGastosFijos(r.data); }),
      // El total sale del MISMO cálculo que el panel (`/dashboard/resumen`).
      getResumenDashboard({ desde, hasta }).then((r) => {
        setVariablesPeriodo(r.data?.gastos_variables ?? 0);
        setFijosPeriodo(r.data?.gastos_fijos_prorrateados ?? 0);
      }),
    ])
      .then(() => setError(null))
      .catch((err) => setError(err.message || 'Error al cargar gastos.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchData();
  }, [desde, hasta]);

  function abrir(tipo: NonNullable<typeof accion>['tipo'], id: string) {
    setErrorAccion(null);
    setAviso(null);
    setAccion({ tipo, id });
  }

  function cerrar() {
    setAccion(null);
    setErrorAccion(null);
  }

  /** Ejecuta una acción, recarga y deja un aviso de lo que ha pasado. */
  async function ejecutar(fn: () => Promise<unknown>, hecho: string, fallo: string) {
    setTrabajando(true);
    setErrorAccion(null);
    try {
      await fn();
      setAccion(null);
      setAviso(hecho);
      fetchData();
    } catch (err) {
      setErrorAccion(mensajeError(err, fallo));
    } finally {
      setTrabajando(false);
    }
  }

  async function handleCrearFijo(e: FormEvent) {
    e.preventDefault();
    const importe = Number(String(nuevoFijo.importe).replace(',', '.'));
    if (!nuevoFijo.descripcion.trim()) { setErrorAccion('Ponle un nombre al gasto.'); return; }
    if (!(importe > 0)) { setErrorAccion('El importe tiene que ser mayor que 0.'); return; }
    setTrabajando(true);
    setErrorAccion(null);
    try {
      await crearGastoFijo({
        descripcion: nuevoFijo.descripcion.trim(),
        importe,
        periodicidad: nuevoFijo.periodicidad,
        tipo: nuevoFijo.tipo,
        fecha_inicio: `${nuevoFijo.desde}-01`,
      });
      setAviso(`«${nuevoFijo.descripcion.trim()}» añadido. Cuenta desde ${nombreMes(`${nuevoFijo.desde}-01`)}.`);
      setNuevoFijo(FIJO_VACIO);
      setNuevoAbierto(false);
      fetchData();
    } catch (err) {
      setErrorAccion(mensajeError(err, 'No se pudo añadir el gasto fijo.'));
    } finally {
      setTrabajando(false);
    }
  }

  const isPatron = user?.es_patron || user?.role === 'admin';
  const totalPeriodo = variablesPeriodo + fijosPeriodo;
  const fijosVigentes = gastosFijos.filter((g) => g.activo);
  const fijosDeBaja = gastosFijos.filter((g) => !g.activo && g.fecha_baja);

  /**
   * Gastos que existen pero que el periodo seleccionado deja fuera.
   *
   * Esto no es cosmético (2026-08-12). Una factura de taller del 13/05 que se
   * sube en agosto se registra con LA FECHA DE LA FACTURA, que es lo correcto
   * contablemente. Pero el filtro por defecto es el mes en curso, así que el
   * gasto no aparecía por ningún lado en esta pantalla y sí en un "total
   * acumulado" que ignoraba el filtro: parecía que el dinero se había perdido.
   */
  const idsDelPeriodo = new Set(gastos.map((g) => g.id));
  const ocultosPorElFiltro = gastosFuera.filter((g) => !idsDelPeriodo.has(g.id));
  const importeOculto = ocultosPorElFiltro.reduce((acc, g) => acc + Number(g.importe), 0);

  const cabecera = (
    <PageHeader title="Gastos" description="Gastos fijos y variables del negocio">
      <div className="flex items-center gap-4">
        <PeriodFilter />
        <Link href="/gastos/nuevo"><Button>Nuevo Gasto</Button></Link>
      </div>
    </PageHeader>
  );

  if (loading && gastos.length === 0 && gastosFijos.length === 0) {
    return (
      <>
        {cabecera}
        <div className="space-y-3">
          {[1, 2, 3].map((i) => <Skeleton key={i} className="h-20 w-full" />)}
        </div>
      </>
    );
  }

  const errorEn = (tipo: string, id: string) =>
    accion?.tipo === tipo && accion.id === id && errorAccion ? (
      <p className="text-xs text-red-400">{errorAccion}</p>
    ) : null;

  return (
    <>
      {cabecera}

      {error && (
        <Card className="mb-6 py-6 text-center border-red-500/20 bg-red-500/5">
          <p className="text-red-400 font-medium">{error}</p>
        </Card>
      )}

      {aviso && (
        <div role="status" className="mb-4 rounded-lg border border-emerald-500/30 bg-emerald-500/5 px-4 py-3 text-sm text-emerald-300">
          {aviso}
        </div>
      )}

      {/* Total del periodo — variables + fijos devengados, igual que el panel. */}
      <Card className="mb-6 p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="text-sm text-zinc-400">Gastos del periodo</span>
          <span className="text-2xl font-bold text-zinc-100">{formatCurrency(totalPeriodo)}</span>
        </div>
        <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 border-t border-zinc-800 pt-3 text-xs">
          <span className="text-zinc-500">
            Variables <span className="ml-1 font-medium text-zinc-300">{formatCurrency(variablesPeriodo)}</span>
          </span>
          <span className="text-zinc-500">
            Fijos <span className="ml-1 font-medium text-zinc-300">{formatCurrency(fijosPeriodo)}</span>
          </span>
        </div>
      </Card>

      {/* Tabs */}
      <div className="mb-4 flex gap-2">
        <Button variant={tab === 'variables' ? 'default' : 'outline'} size="sm" onClick={() => { setTab('variables'); cerrar(); }}>
          Variables ({gastos.length})
        </Button>
        <Button variant={tab === 'fijos' ? 'default' : 'outline'} size="sm" onClick={() => { setTab('fijos'); cerrar(); }}>
          Fijos ({fijosVigentes.length})
        </Button>
      </div>

      {/* ── Gastos variables ─────────────────────────────────────────── */}
      {tab === 'variables' && (
        <>
          {ocultosPorElFiltro.length > 0 && (
            <Card className="mb-3 border-amber-500/40 bg-amber-950/10 p-4">
              <p className="text-sm text-amber-200">
                Hay {ocultosPorElFiltro.length} gasto{ocultosPorElFiltro.length > 1 ? 's' : ''} fuera
                del periodo seleccionado, por {formatCurrency(importeOculto)} en total.
              </p>
              <p className="mt-1 text-xs text-amber-200/70">
                Un gasto se guarda con la fecha del documento, no con la del día que lo subiste.
                {ocultosPorElFiltro[0] && (
                  <> El más antiguo es del {formatDate(ocultosPorElFiltro[ocultosPorElFiltro.length - 1].fecha)}.</>
                )}{' '}
                Cambia el periodo de arriba para verlos.
              </p>
            </Card>
          )}

          {gastos.length === 0 ? (
            <Card className="py-8 text-center text-zinc-500">
              Sin gastos variables en este periodo
            </Card>
          ) : (
            <div className="space-y-2">
              {gastos.map((g) => {
                const editando = accion?.tipo === 'editar-gasto' && accion.id === g.id;
                const borrando = accion?.tipo === 'borrar-gasto' && accion.id === g.id;
                return (
                  <Card key={g.id} className="flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <Badge variant={TIPO_BADGE[g.tipo] || 'default'}>{TIPO_ETIQUETA[g.tipo] ?? g.tipo}</Badge>
                          <span className="text-sm text-zinc-200 truncate">{g.descripcion}</span>
                        </div>
                        <p className="mt-1 text-xs text-zinc-500">
                          {formatDate(g.fecha)}
                          {g.created_at && formatDate(g.created_at) !== formatDate(g.fecha) && (
                            <span className="text-zinc-600"> · registrado el {formatDate(g.created_at)}</span>
                          )}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="text-lg font-bold text-zinc-100">{formatCurrency(g.importe)}</span>
                        {isPatron && !editando && !borrando && (
                          <>
                            <Button size="sm" variant="ghost" aria-label={`Corregir ${g.descripcion}`} onClick={() => {
                              setEditGasto({ descripcion: g.descripcion, importe: String(Number(g.importe)), fecha: String(g.fecha).slice(0, 10), tipo: g.tipo });
                              abrir('editar-gasto', g.id);
                            }}>
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Button size="sm" variant="ghost" aria-label={`Borrar ${g.descripcion}`} className="hover:text-red-400" onClick={() => abrir('borrar-gasto', g.id)}>
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </>
                        )}
                      </div>
                    </div>

                    {borrando && (
                      <div className="flex flex-col gap-3 rounded-lg border border-red-500/30 bg-red-500/5 p-3 sm:flex-row sm:items-center sm:justify-between">
                        <p className="text-sm text-red-200">
                          ¿Borrar este gasto de {formatCurrency(g.importe)}? Deja de contar en tus gastos.
                          {g.url_factura ? ' La factura se queda en Documentos.' : ''}
                        </p>
                        <div className="flex shrink-0 gap-2">
                          <Button size="sm" variant="ghost" onClick={cerrar} disabled={trabajando}>Cancelar</Button>
                          <Button size="sm" variant="destructive" disabled={trabajando}
                            onClick={() => ejecutar(() => borrarGasto(g.id), `Gasto «${g.descripcion}» borrado.`, 'No se pudo borrar el gasto.')}>
                            {trabajando ? 'Borrando…' : 'Sí, borrar'}
                          </Button>
                        </div>
                        {errorEn('borrar-gasto', g.id)}
                      </div>
                    )}

                    {editando && (
                      <form
                        className="flex flex-col gap-3 rounded-lg border border-zinc-800 bg-zinc-950 p-3"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const importe = Number(editGasto.importe.replace(',', '.'));
                          if (!editGasto.descripcion.trim()) { setErrorAccion('Ponle un nombre al gasto.'); return; }
                          if (!(importe > 0)) { setErrorAccion('El importe tiene que ser mayor que 0.'); return; }
                          ejecutar(
                            () => actualizarGasto(g.id, { descripcion: editGasto.descripcion.trim(), importe, fecha: editGasto.fecha, tipo: editGasto.tipo }),
                            'Gasto corregido.',
                            'No se pudo guardar el gasto.',
                          );
                        }}
                      >
                        <p className="text-xs font-semibold text-pilot-lime">Corregir gasto</p>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <label className="space-y-1">
                            <span className={labelCls}>Concepto</span>
                            <Input className="h-9 text-sm" value={editGasto.descripcion} onChange={(e) => setEditGasto({ ...editGasto, descripcion: e.target.value })} />
                          </label>
                          <label className="space-y-1">
                            <span className={labelCls}>Importe (€)</span>
                            <Input type="number" inputMode="decimal" step="0.01" min="0.01" className="h-9 text-sm" value={editGasto.importe} onChange={(e) => setEditGasto({ ...editGasto, importe: e.target.value })} />
                          </label>
                          <label className="space-y-1">
                            <span className={labelCls}>Fecha</span>
                            <Input type="date" className="h-9 text-sm" value={editGasto.fecha} onChange={(e) => setEditGasto({ ...editGasto, fecha: e.target.value })} />
                          </label>
                          <label className="space-y-1">
                            <span className={labelCls}>Tipo</span>
                            <select className={selectCls} value={editGasto.tipo} onChange={(e) => setEditGasto({ ...editGasto, tipo: e.target.value })}>
                              {Object.entries(TIPO_ETIQUETA).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                            </select>
                          </label>
                        </div>
                        {errorEn('editar-gasto', g.id)}
                        <div className="flex justify-end gap-2">
                          <Button size="sm" type="button" variant="ghost" onClick={cerrar} disabled={trabajando}>Cancelar</Button>
                          <Button size="sm" type="submit" disabled={trabajando}>{trabajando ? 'Guardando…' : 'Guardar'}</Button>
                        </div>
                      </form>
                    )}
                  </Card>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* ── Gastos fijos ─────────────────────────────────────────────── */}
      {tab === 'fijos' && (
        <div className="space-y-6">
          <p className="text-sm text-zinc-500">
            Lo que pagas aunque no trabajes: tu cuota de autónomo, el seguro, la gestoría, la cuota del coche…
          </p>

          {/* Añadir — en cualquier momento, no solo en el alta. */}
          {isPatron && (
            nuevoAbierto ? (
              <Card className="p-4">
                <form onSubmit={handleCrearFijo} className="flex flex-col gap-4">
                  <p className="text-sm font-semibold text-pilot-lime">Nuevo gasto fijo</p>

                  <div className="flex flex-wrap gap-2">
                    {SUGERENCIAS_FIJOS.map((s) => (
                      <button
                        key={s.descripcion}
                        type="button"
                        onClick={() => setNuevoFijo({ ...nuevoFijo, descripcion: s.descripcion, tipo: s.tipo, periodicidad: s.periodicidad })}
                        className={`rounded-full border px-3 py-1.5 text-xs transition-colors ${
                          nuevoFijo.descripcion === s.descripcion
                            ? 'border-pilot-lime bg-pilot-lime/10 text-pilot-lime'
                            : 'border-zinc-700 text-zinc-400 hover:border-zinc-500 hover:text-zinc-200'
                        }`}
                      >
                        {s.descripcion}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                    <label className="space-y-1 sm:col-span-2">
                      <span className={labelCls}>Nombre</span>
                      <Input
                        className="h-9 text-sm"
                        placeholder="O escribe el tuyo"
                        value={nuevoFijo.descripcion}
                        onChange={(e) => setNuevoFijo({ ...nuevoFijo, descripcion: e.target.value })}
                      />
                    </label>
                    <label className="space-y-1">
                      <span className={labelCls}>Importe (€)</span>
                      <Input
                        type="number" inputMode="decimal" step="0.01" min="0.01" className="h-9 text-sm"
                        value={nuevoFijo.importe}
                        onChange={(e) => setNuevoFijo({ ...nuevoFijo, importe: e.target.value })}
                      />
                    </label>
                    <label className="space-y-1">
                      <span className={labelCls}>Cada cuánto</span>
                      <select className={selectCls} value={nuevoFijo.periodicidad} onChange={(e) => setNuevoFijo({ ...nuevoFijo, periodicidad: e.target.value })}>
                        {PERIODICIDADES_FIJO.map((p) => <option key={p.valor} value={p.valor}>{p.etiqueta}</option>)}
                      </select>
                    </label>
                    <label className="space-y-1 sm:col-span-2">
                      <span className={labelCls}>Cuenta desde</span>
                      <Input type="month" className="h-9 text-sm" value={nuevoFijo.desde} onChange={(e) => setNuevoFijo({ ...nuevoFijo, desde: e.target.value || mesActualIso() })} />
                    </label>
                  </div>

                  {pareceImpuesto(nuevoFijo.descripcion) && (
                    <p className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs text-amber-200">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {AVISO_IMPUESTO}
                    </p>
                  )}
                  {errorAccion && !accion && <p className="text-xs text-red-400">{errorAccion}</p>}

                  <div className="flex justify-end gap-2">
                    <Button type="button" size="sm" variant="ghost" onClick={() => { setNuevoAbierto(false); setNuevoFijo(FIJO_VACIO); setErrorAccion(null); }} disabled={trabajando}>Cancelar</Button>
                    <Button type="submit" size="sm" disabled={trabajando}>{trabajando ? 'Añadiendo…' : 'Añadir gasto fijo'}</Button>
                  </div>
                </form>
              </Card>
            ) : (
              <Button variant="outline" className="gap-2" onClick={() => { cerrar(); setAviso(null); setNuevoAbierto(true); }}>
                <Plus className="h-4 w-4" /> Añadir gasto fijo
              </Button>
            )
          )}

          {fijosVigentes.length === 0 ? (
            <Card className="py-8 text-center text-zinc-500">
              Sin gastos fijos. {isPatron ? 'Añade los que pagas cada mes para ver tu beneficio real.' : ''}
            </Card>
          ) : (
            <div className="space-y-2">
              {fijosVigentes.map((g) => {
                const editando = accion?.tipo === 'editar-fijo' && accion.id === g.id;
                const dandoBaja = accion?.tipo === 'baja-fijo' && accion.id === g.id;
                const borrando = accion?.tipo === 'borrar-fijo' && accion.id === g.id;
                const ocupado = editando || dandoBaja || borrando;
                return (
                  <Card key={g.id} className="flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-sm font-medium text-zinc-100">{g.descripcion}</span>
                          {Number(g.importe) === 0 && <Badge variant="warning">Sin importe</Badge>}
                        </div>
                        <p className="mt-1 text-xs text-zinc-500">
                          {etiquetaPeriodicidad(g.periodicidad)}
                          {g.fecha_inicio && <> · desde {nombreMes(g.fecha_inicio)}</>}
                          {g.vehiculo ? ` · ${g.vehiculo.matricula}` : ''}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <span className="mr-2 text-lg font-bold text-zinc-100">{formatCurrency(g.importe)}</span>
                        {isPatron && !ocupado && (
                          <>
                            <Button size="sm" variant="ghost" aria-label={`Editar ${g.descripcion}`} onClick={() => {
                              setEditFijo({ descripcion: g.descripcion, importe: String(Number(g.importe)), periodicidad: g.periodicidad, tipo: g.tipo });
                              abrir('editar-fijo', g.id);
                            }}>
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Button size="sm" variant="ghost" aria-label={`Dar de baja ${g.descripcion}`} onClick={() => { setMesBaja(mesActualIso()); abrir('baja-fijo', g.id); }}>
                              <CalendarX2 className="h-4 w-4" />
                            </Button>
                            <Button size="sm" variant="ghost" aria-label={`Borrar ${g.descripcion}`} className="hover:text-red-400" onClick={() => abrir('borrar-fijo', g.id)}>
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </>
                        )}
                      </div>
                    </div>

                    {dandoBaja && (
                      <div className="flex flex-col gap-3 rounded-lg border border-zinc-800 bg-zinc-950 p-3">
                        <p className="text-xs font-semibold text-pilot-lime">Ya no es fijo</p>
                        <p className="text-sm text-zinc-400">
                          Elige el último mes que lo pagaste. Hasta ese mes sigue contando; a partir del siguiente, deja de restar.
                        </p>
                        <label className="space-y-1 sm:max-w-xs">
                          <span className={labelCls}>Último mes que cuenta</span>
                          <Input type="month" className="h-9 text-sm" value={mesBaja} onChange={(e) => setMesBaja(e.target.value || mesActualIso())} />
                        </label>
                        {errorEn('baja-fijo', g.id)}
                        <div className="flex justify-end gap-2">
                          <Button size="sm" variant="ghost" onClick={cerrar} disabled={trabajando}>Cancelar</Button>
                          <Button size="sm" disabled={trabajando}
                            onClick={() => ejecutar(
                              () => darDeBajaGastoFijo(g.id, `${mesBaja}-01`),
                              `«${g.descripcion}» dado de baja. Cuenta hasta ${nombreMes(`${mesBaja}-01`)}.`,
                              'No se pudo dar de baja.',
                            )}>
                            {trabajando ? 'Guardando…' : 'Dar de baja'}
                          </Button>
                        </div>
                      </div>
                    )}

                    {borrando && (
                      <div className="flex flex-col gap-3 rounded-lg border border-red-500/30 bg-red-500/5 p-3">
                        <p className="text-sm text-red-200">
                          ¿Borrar «{g.descripcion}»? Desaparece de todos los meses, como si nunca lo hubieras puesto. Úsalo si lo metiste por error.
                        </p>
                        <p className="text-xs text-zinc-500">Si lo pagabas de verdad y ya no, mejor «Dar de baja»: así no se pierde lo que pagaste.</p>
                        {errorEn('borrar-fijo', g.id)}
                        <div className="flex justify-end gap-2">
                          <Button size="sm" variant="ghost" onClick={cerrar} disabled={trabajando}>Cancelar</Button>
                          <Button size="sm" variant="destructive" disabled={trabajando}
                            onClick={() => ejecutar(() => borrarGastoFijo(g.id), `«${g.descripcion}» borrado.`, 'No se pudo borrar.')}>
                            {trabajando ? 'Borrando…' : 'Sí, borrar'}
                          </Button>
                        </div>
                      </div>
                    )}

                    {editando && (
                      <form
                        className="flex flex-col gap-3 rounded-lg border border-zinc-800 bg-zinc-950 p-3"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const importe = Number(editFijo.importe.replace(',', '.'));
                          if (!editFijo.descripcion.trim()) { setErrorAccion('Ponle un nombre al gasto.'); return; }
                          if (!(importe > 0)) { setErrorAccion('El importe tiene que ser mayor que 0.'); return; }
                          ejecutar(
                            () => updateGastoFijo(g.id, { descripcion: editFijo.descripcion.trim(), importe, periodicidad: editFijo.periodicidad, tipo: editFijo.tipo }),
                            'Gasto fijo actualizado.',
                            'No se pudo guardar.',
                          );
                        }}
                      >
                        <p className="text-xs font-semibold text-pilot-lime">Editar gasto fijo</p>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                          <label className="space-y-1">
                            <span className={labelCls}>Nombre</span>
                            <Input className="h-9 text-sm" value={editFijo.descripcion} onChange={(e) => setEditFijo({ ...editFijo, descripcion: e.target.value })} />
                          </label>
                          <label className="space-y-1">
                            <span className={labelCls}>Importe (€)</span>
                            <Input type="number" inputMode="decimal" step="0.01" min="0.01" className="h-9 text-sm" value={editFijo.importe} onChange={(e) => setEditFijo({ ...editFijo, importe: e.target.value })} />
                          </label>
                          <label className="space-y-1">
                            <span className={labelCls}>Cada cuánto</span>
                            <select className={selectCls} value={editFijo.periodicidad} onChange={(e) => setEditFijo({ ...editFijo, periodicidad: e.target.value })}>
                              {PERIODICIDADES_FIJO.map((p) => <option key={p.valor} value={p.valor}>{p.etiqueta}</option>)}
                            </select>
                          </label>
                        </div>
                        {pareceImpuesto(editFijo.descripcion) && (
                          <p className="flex items-start gap-2 text-xs text-amber-200"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {AVISO_IMPUESTO}</p>
                        )}
                        {errorEn('editar-fijo', g.id)}
                        <div className="flex justify-end gap-2">
                          <Button size="sm" type="button" variant="ghost" onClick={cerrar} disabled={trabajando}>Cancelar</Button>
                          <Button size="sm" type="submit" disabled={trabajando}>{trabajando ? 'Guardando…' : 'Guardar'}</Button>
                        </div>
                      </form>
                    )}
                  </Card>
                );
              })}
            </div>
          )}

          {/* Dados de baja: siguen contando en los meses anteriores a su baja,
              así que se enseñan, pero aparte y sin protagonismo. */}
          {fijosDeBaja.length > 0 && (
            <section>
              <h2 className="mb-2 text-xs font-bold uppercase tracking-widest text-zinc-500">Dados de baja</h2>
              <div className="space-y-2">
                {fijosDeBaja.map((g) => {
                  const borrando = accion?.tipo === 'borrar-fijo' && accion.id === g.id;
                  return (
                    <Card key={g.id} className="flex flex-col gap-3 opacity-70">
                      <div className="flex items-center justify-between gap-4">
                        <div className="min-w-0">
                          <span className="truncate text-sm text-zinc-300">{g.descripcion}</span>
                          <p className="mt-1 text-xs text-zinc-500">
                            {etiquetaPeriodicidad(g.periodicidad)} · contó hasta {nombreMes(g.fecha_baja!)}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <span className="mr-2 text-sm font-semibold text-zinc-400">{formatCurrency(g.importe)}</span>
                          {isPatron && !borrando && (
                            <Button size="sm" variant="ghost" aria-label={`Borrar ${g.descripcion}`} className="hover:text-red-400" onClick={() => abrir('borrar-fijo', g.id)}>
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          )}
                        </div>
                      </div>
                      {borrando && (
                        <div className="flex flex-col gap-3 rounded-lg border border-red-500/30 bg-red-500/5 p-3">
                          <p className="text-sm text-red-200">¿Borrar «{g.descripcion}» del todo? Dejará de contar también en los meses en que lo pagaste.</p>
                          {errorEn('borrar-fijo', g.id)}
                          <div className="flex justify-end gap-2">
                            <Button size="sm" variant="ghost" onClick={cerrar} disabled={trabajando}>Cancelar</Button>
                            <Button size="sm" variant="destructive" disabled={trabajando}
                              onClick={() => ejecutar(() => borrarGastoFijo(g.id), `«${g.descripcion}» borrado.`, 'No se pudo borrar.')}>
                              {trabajando ? 'Borrando…' : 'Sí, borrar'}
                            </Button>
                          </div>
                        </div>
                      )}
                    </Card>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}
    </>
  );
}

export default function GastosPage() {
  return (
    <Suspense fallback={<div className="p-8 text-zinc-500">Cargando gastos...</div>}>
      <GastosPageContent />
    </Suspense>
  );
}
