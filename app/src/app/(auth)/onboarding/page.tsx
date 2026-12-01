'use client';

import { useState, type FormEvent, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import { Button, Input, Card, CardTitle, CardDescription } from '@/components/ui';
import { guardarOnboarding, completarOnboarding, getOnboarding } from '@/lib/api';
import { ChevronLeft, ChevronRight, Check, Loader2, Plus, Trash2, Wallet, Users, Car, HardDrive, AlertTriangle } from 'lucide-react';
import { SUGERENCIAS_FIJOS, PERIODICIDADES_FIJO, etiquetaPeriodicidad, pareceImpuesto, AVISO_IMPUESTO } from '@/lib/utils/gastos-fijos';

const STEPS = [
  'Datos del propietario',
  'Vehiculo',
  'Asalariados',
  'Gastos fijos',
  'Confirmacion',
] as const;

type Asalariado = {
  nombre: string;
  telefono: string;
  /** Suyo de verdad: es por donde recupera la contraseña (2026-08-12). */
  email: string;
  modelo_reparto: string;
  porcentaje_conductor: number;
};

type GastoFijo = {
  descripcion: string;
  importe: number;
  periodicidad: string;
  tipo: string;
};

type OnboardingData = {
  telefono: string;
  nombre_patron: string;
  email_patron: string;
  nif_cif: string;
  nombre_comercial: string;
  /** Código de la asociación que te recomendó PilotOS. Opcional; no es un descuento. */
  codigo_asociacion: string;
  tipo_actividad: string;
  matricula: string;
  marca_modelo: string;
  km_actuales: string;
  /** Año de matriculación. No se enseña en ningún sitio: la ITV de un autotaxi depende de la edad (DT-044). */
  anio_matriculacion: string;
  tipo_combustible: string;
  tipo_transmision: string;
  asalariados: Asalariado[];
  gastos_fijos: GastoFijo[];
};

const INITIAL: OnboardingData = {
  telefono: '',
  nombre_patron: '',
  email_patron: '',
  nif_cif: '',
  nombre_comercial: '',
  codigo_asociacion: '',
  tipo_actividad: 'TAXI',
  matricula: '',
  marca_modelo: '',
  km_actuales: '',
  anio_matriculacion: '',
  tipo_combustible: 'DIESEL',
  tipo_transmision: 'AUTOMATICA',
  asalariados: [],
  gastos_fijos: [],
};

const selectCls = 'flex h-12 w-full rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-base text-zinc-100 focus:border-pilot-lime focus:outline-none focus:ring-1 focus:ring-pilot-lime transition-colors';

export default function OnboardingPage() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [data, setData] = useState<OnboardingData>(INITIAL);
  const [saving, setSaving] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [error, setError] = useState('');

  // Enlace de una asociación (`/onboarding?ref=CODIGO`): rellena el código. Solo
  // acepta letras, números, guion y guion bajo; lo demás se ignora.
  useEffect(() => {
    const ref = new URLSearchParams(window.location.search).get('ref')?.trim().toUpperCase() ?? '';
    if (/^[A-Z0-9_-]{1,64}$/.test(ref)) setData((prev) => (prev.codigo_asociacion ? prev : { ...prev, codigo_asociacion: ref }));
  }, []);

  useEffect(() => {
    if (data.telefono.length >= 9 && step === 0) {
      // Podríamos recuperar borrador aquí si hiciera falta
    }
  }, [data.telefono, step]);

  function set<K extends keyof OnboardingData>(key: K, value: OnboardingData[K]) {
    setData((prev) => ({ ...prev, [key]: value }));
  }

  const addAsalariado = () => {
    set('asalariados', [
      ...data.asalariados,
      { nombre: '', telefono: '', email: '', modelo_reparto: 'PORCENTAJE', porcentaje_conductor: 50 }
    ]);
  };

  const removeAsalariado = (index: number) => {
    set('asalariados', data.asalariados.filter((_, i) => i !== index));
  };

  const updateAsalariado = (index: number, fields: Partial<Asalariado>) => {
    const newAsalariados = [...data.asalariados];
    newAsalariados[index] = { ...newAsalariados[index], ...fields };
    set('asalariados', newAsalariados);
  };

  const addGasto = (sugerencia?: { descripcion: string; periodicidad: string; tipo: string }) => {
    set('gastos_fijos', [
      ...data.gastos_fijos,
      { descripcion: sugerencia?.descripcion ?? '', importe: 0, periodicidad: sugerencia?.periodicidad ?? 'MENSUAL', tipo: sugerencia?.tipo ?? 'OTRO' }
    ]);
  };

  const removeGasto = (index: number) => {
    set('gastos_fijos', data.gastos_fijos.filter((_, i) => i !== index));
  };

  const updateGasto = (index: number, fields: Partial<GastoFijo>) => {
    const newGastos = [...data.gastos_fijos];
    newGastos[index] = { ...newGastos[index], ...fields };
    set('gastos_fijos', newGastos);
  };

  function validateStep(): string | null {
    switch (step) {
      case 0:
        if (!data.telefono.trim()) return 'Escribe tu número de móvil';
        if (!/^\d{9,15}$/.test(limpiarTelefono(data.telefono))) return 'El teléfono no parece correcto. Escríbelo con el 34 delante y sin espacios, por ejemplo 34600123456.';
        if (!data.nombre_patron.trim()) return 'El nombre del Propietario es obligatorio';
        if (!data.email_patron.trim()) return 'El Gmail es obligatorio (se usará para Google Drive)';
        if (!data.email_patron.trim().toLowerCase().endsWith('@gmail.com')) return 'Tiene que ser una cuenta de Gmail (acaba en @gmail.com). Si no tienes, puedes crear una gratis en gmail.com y volver aquí.';
        return null;
      case 1:
        if (!data.matricula.trim()) return 'La matrícula es obligatoria';
        if (!data.marca_modelo.trim()) return 'Marca y modelo son obligatorios';
        if (!data.km_actuales || Number(data.km_actuales) < 0) return 'Los km actuales son obligatorios';
        {
          const anio = Number(data.anio_matriculacion);
          if (!/^\d{4}$/.test(data.anio_matriculacion) || anio < 1980 || anio > new Date().getFullYear()) {
            return 'Escribe el año de matriculación del coche (por ejemplo 2018). Lo pone en el permiso de circulación.';
          }
        }
        return null;
      case 2:
        for (const [i, a] of data.asalariados.entries()) {
          if (!a.nombre.trim()) return `El nombre del asalariado ${i + 1} es obligatorio`;
          if (!a.telefono.trim()) return `El teléfono del asalariado ${i + 1} es obligatorio`;
          // Sin email no puede recuperar su contraseña solo: el código va por correo.
          if (!a.email.trim()) return `El email del asalariado ${i + 1} es obligatorio`;
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a.email.trim())) return `El email del asalariado ${i + 1} no es válido`;
        }
        return null;
      case 3:
        // 2026-12-01: un fijo sin nombre o a 0 € no es un fijo. Antes se
        // guardaban así y se quedaban en el panel sin poder quitarlos.
        for (const [i, g] of data.gastos_fijos.entries()) {
          if (!g.descripcion.trim()) return `Ponle un nombre al gasto fijo ${i + 1}, o quítalo con la papelera.`;
          if (!(Number(g.importe) > 0)) return `Pon el importe de «${g.descripcion.trim()}» (mayor que 0), o quítalo con la papelera.`;
        }
        return null;
      default:
        return null;
    }
  }

  async function handleNext() {
    const err = validateStep();
    if (err) { setError(err); return; }
    setError('');

    setSaving(true);
    try {
      await guardarOnboarding({
        telefono: data.telefono,
        nombre_patron: data.nombre_patron || undefined,
        email_patron: data.email_patron || undefined,
        nif_cif: data.nif_cif || undefined,
        nombre_comercial: data.nombre_comercial || undefined,
        codigo_asociacion: data.codigo_asociacion || undefined,
        tipo_actividad: data.tipo_actividad,
        matricula: data.matricula || undefined,
        marca_modelo: data.marca_modelo || undefined,
        km_actuales: data.km_actuales ? Number(data.km_actuales) : undefined,
        fecha_matriculacion: data.anio_matriculacion ? `${data.anio_matriculacion}-01-01` : undefined,
        tipo_combustible: data.tipo_combustible || undefined,
        tipo_transmision: data.tipo_transmision || undefined,
        asalariados: data.asalariados,
        gastos_fijos: data.gastos_fijos,
      });
    } catch {
      // Draft fail non-blocking
    } finally {
      setSaving(false);
    }
    setStep((s) => s + 1);
  }

  async function handleComplete(e: FormEvent) {
    e.preventDefault();
    setError('');
    setCompleting(true);

    try {
      await completarOnboarding(data.telefono);
      router.replace('/login?alta=ok');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al completar el onboarding';
      setError(msg);
    } finally {
      setCompleting(false);
    }
  }

  const progressPct = ((step + 1) / STEPS.length) * 100;

  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-950 px-4 py-8">
      <div className="w-full max-w-lg">
        {/* Logo */}
        <div className="mb-8 flex flex-col items-center gap-3">
          <Image
            src="/branding/pilotos/logo-compact.png"
            alt="PilotOS"
            width={180}
            height={48}
            className="h-12 w-auto object-contain"
            priority
          />
          <p className="text-xs tracking-widest text-zinc-600 uppercase font-medium">
            Configuración inicial
          </p>
        </div>

        {/* Progress */}
        <div className="mb-6">
          <div className="flex justify-between text-xs text-zinc-500 mb-2">
            <span>Paso {step + 1} de {STEPS.length}</span>
            <span className="text-pilot-lime font-semibold">{STEPS[step]}</span>
          </div>
          <div className="h-1 rounded-full bg-zinc-800">
            <div
              className="h-1 rounded-full bg-pilot-lime transition-all duration-300 shadow-[0_0_8px_rgba(141,198,63,0.4)]"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        <Card className="border-zinc-800 bg-zinc-900">
          <form onSubmit={(e) => { e.preventDefault(); step === STEPS.length - 1 ? handleComplete(e) : handleNext(); }}>

            {/* Step 0: Datos del propietario */}
            {step === 0 && (
              <div className="space-y-4">
                <CardTitle>Datos del Propietario</CardTitle>
                <CardDescription>Información del titular de la licencia y empresa.</CardDescription>
                <div>
                  <Input
                    label="Teléfono Móvil *"
                    type="tel"
                    placeholder="34600123456"
                    value={data.telefono}
                    onChange={(e) => set('telefono', e.target.value)}
                    onBlur={() => set('telefono', limpiarTelefono(data.telefono))}
                    required
                  />
                  <p className="mt-1 text-xs text-zinc-500">Tu móvil, con el 34 delante y sin espacios. Por ejemplo: 34600123456. Con este número entrarás siempre en PilotOS.</p>
                </div>
                <Input
                  label="Nombre completo del Propietario *"
                  placeholder="Juan García López"
                  value={data.nombre_patron}
                  onChange={(e) => set('nombre_patron', e.target.value)}
                  required
                />
                <div>
                  <Input
                    label="Gmail *"
                    type="email"
                    placeholder="tu@gmail.com"
                    value={data.email_patron}
                    onChange={(e) => set('email_patron', e.target.value)}
                    required
                  />
                  <p className="mt-1 text-xs text-zinc-500">
                    Tiene que ser de Gmail (acaba en @gmail.com). Aquí te llegará el código para entrar la primera vez y se
                    usará para guardar tus facturas y documentos en Google Drive. Si no tienes, puedes crear una gratis en gmail.com.
                  </p>
                </div>
                <Input
                  label="NIF / CIF (opcional)"
                  placeholder="12345678A"
                  value={data.nif_cif}
                  onChange={(e) => set('nif_cif', e.target.value)}
                />
                <p className="mt-1 text-xs text-zinc-500">Tu DNI con la letra, o el CIF si tienes empresa. Puedes dejarlo vacío.</p>
                <Input
                  label="Nombre comercial (Opcional)"
                  placeholder="Taxi García"
                  value={data.nombre_comercial}
                  onChange={(e) => set('nombre_comercial', e.target.value)}
                />
                <p className="mt-1 text-xs text-zinc-500">Solo si tu taxi tiene un nombre de empresa. Si no, déjalo vacío.</p>
                <Input
                  label="Código de tu asociación (opcional)"
                  placeholder="ASOC-TAXI"
                  value={data.codigo_asociacion}
                  onChange={(e) => set('codigo_asociacion', e.target.value.toUpperCase())}
                />
                <p className="mt-1 text-xs text-zinc-500">Si tu asociación o gremial te recomendó PilotOS, escribe su código. No cambia lo que pagas. Si no tienes, déjalo vacío.</p>
                <div className="space-y-1.5">
                  <label className="block text-sm font-medium text-zinc-300">Tipo de actividad</label>
                  <select
                    className={selectCls}
                    value={data.tipo_actividad}
                    onChange={(e) => set('tipo_actividad', e.target.value)}
                  >
                    <option value="TAXI">Taxi</option>
                    <option value="VTC">VTC</option>
                  </select>
                </div>
              </div>
            )}

            {/* Step 1: Vehículo */}
            {step === 1 && (
              <div className="space-y-4">
                <CardTitle>Vehículo Principal</CardTitle>
                <CardDescription>Configura los datos base de tu herramienta de trabajo.</CardDescription>
                <div className="grid grid-cols-2 gap-4">
                  <Input
                    label="Matrícula *"
                    placeholder="1234 ABC"
                    value={data.matricula}
                    onChange={(e) => set('matricula', e.target.value.toUpperCase())}
                    required
                  />
                  <Input
                    label="Km actuales *"
                    type="number"
                    placeholder="120000"
                    value={data.km_actuales}
                    onChange={(e) => set('km_actuales', e.target.value)}
                    required
                    min={0}
                  />
                </div>
                <p className="mt-1 text-xs text-zinc-500">Matrícula: la que va en el coche. Km actuales: los kilómetros que marca ahora el cuentakilómetros.</p>
                <div className="grid grid-cols-3 gap-4">
                  <div className="col-span-2">
                    <Input
                      label="Marca y modelo del coche *"
                      placeholder="Toyota Corolla"
                      value={data.marca_modelo}
                      onChange={(e) => set('marca_modelo', e.target.value)}
                      required
                    />
                  </div>
                  <Input
                    label="Año matriculación *"
                    type="number"
                    inputMode="numeric"
                    placeholder="2018"
                    value={data.anio_matriculacion}
                    onChange={(e) => set('anio_matriculacion', e.target.value.slice(0, 4))}
                    required
                    min={1980}
                    max={new Date().getFullYear()}
                  />
                </div>
                <p className="-mt-2 text-xs text-zinc-500">El año lo pone en el permiso de circulación. Sirve para calcular cada cuánto te toca la ITV.</p>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="block text-sm font-medium text-zinc-300">Tipo Combustible</label>
                    <select className={selectCls} value={data.tipo_combustible} onChange={(e) => set('tipo_combustible', e.target.value)}>
                      <option value="DIESEL">Diesel</option>
                      <option value="GASOLINA">Gasolina</option>
                      <option value="HIBRIDO">Hibrido</option>
                      <option value="ELECTRICO">Electrico</option>
                      <option value="GLP">GLP</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-sm font-medium text-zinc-300">Transmisión</label>
                    <select className={selectCls} value={data.tipo_transmision} onChange={(e) => set('tipo_transmision', e.target.value)}>
                      <option value="AUTOMATICA">Automático</option>
                      <option value="MANUAL">Manual</option>
                    </select>
                  </div>
                </div>
              </div>
            )}

            {/* Step 2: Asalariados */}
            {step === 2 && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle>Asalariados</CardTitle>
                    <CardDescription>Añade conductores y define su reparto.</CardDescription>
                  </div>
                  <Button type="button" size="sm" variant="outline" onClick={addAsalariado} className="gap-1 border-pilot-lime/30 text-pilot-lime hover:bg-pilot-lime/10">
                    <Plus className="h-4 w-4" /> Añadir
                  </Button>
                </div>

                <div className="space-y-3 max-h-[400px] overflow-y-auto pr-1">
                  {data.asalariados.length === 0 ? (
                    <div className="rounded-xl border border-zinc-800 bg-zinc-800/40 p-10 text-center">
                      <Users className="mx-auto h-10 w-10 text-zinc-700 mb-3" />
                      <p className="text-sm text-zinc-400">¿Eres conductor único?</p>
                      <p className="text-xs text-zinc-600 mt-1">Si no tienes asalariados, pulsa siguiente.</p>
                    </div>
                  ) : (
                    data.asalariados.map((a, i) => (
                      <div key={i} className="relative rounded-xl border border-zinc-800 bg-zinc-800/60 p-4 space-y-4">
                        <button
                          type="button"
                          onClick={() => removeAsalariado(i)}
                          className="absolute top-3 right-3 p-1.5 text-zinc-600 hover:text-red-400 hover:bg-red-500/10 rounded-full transition-all"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>

                        <div className="flex items-center gap-2 text-zinc-500">
                          <Users className="h-4 w-4" />
                          <span className="text-xs font-bold uppercase tracking-wider">Conductor #{i + 1}</span>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                          <Input
                            label="Nombre"
                            placeholder="Nombre completo"
                            value={a.nombre}
                            onChange={(e) => updateAsalariado(i, { nombre: e.target.value })}
                            className="h-10"
                          />
                          <Input
                            label="Teléfono"
                            placeholder="34..."
                            value={a.telefono}
                            onChange={(e) => updateAsalariado(i, { telefono: e.target.value })}
                            className="h-10"
                          />
                        </div>

                        {/* Su email, no uno inventado: es por donde recibirá el
                            código si pierde la contraseña (2026-08-12). */}
                        <Input
                          label="Email del conductor"
                          type="email"
                          placeholder="conductor@email.com"
                          value={a.email}
                          onChange={(e) => updateAsalariado(i, { email: e.target.value })}
                          className="h-10"
                        />
                        <p className="text-[10px] text-zinc-500 -mt-2">
                          Aquí recibirá el código si olvida la contraseña.
                        </p>

                        <div className="grid grid-cols-2 gap-4 items-end bg-black/20 p-3 rounded-lg border border-zinc-800/50">
                          <div className="space-y-1.5">
                            <label className="text-[10px] uppercase tracking-widest text-zinc-500 font-black">Condición Económica</label>
                            <select
                              className="h-9 w-full rounded-md border border-zinc-700 bg-zinc-900 px-2 text-xs text-zinc-100 focus:border-pilot-lime focus:outline-none"
                              value={a.modelo_reparto}
                              onChange={(e) => updateAsalariado(i, { modelo_reparto: e.target.value })}
                            >
                              <option value="PORCENTAJE">Reparto (%)</option>
                              <option value="FIJO_DIARIO">Fijo Diario (€)</option>
                            </select>
                          </div>
                          <div className="space-y-1.5">
                            <label className="text-[10px] uppercase tracking-widest text-zinc-500 font-black text-right block">
                              {a.modelo_reparto === 'PORCENTAJE' ? '% CONDUCTOR' : 'EUROS / DÍA'}
                            </label>
                            <Input
                              type="number"
                              value={a.porcentaje_conductor}
                              onChange={(e) => updateAsalariado(i, { porcentaje_conductor: Number(e.target.value) })}
                              className="h-9 text-right font-mono"
                              min={0}
                            />
                          </div>
                        </div>
                        <p className="text-[10px] text-zinc-500">
                          Reparto (%): el conductor se queda con ese porcentaje de lo que recauda (por ejemplo 40).
                          Fijo diario (€): cobra esa cantidad cada día que trabaja (por ejemplo 60).
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* Step 3: Gastos fijos */}
            {step === 3 && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle>Gastos Fijos</CardTitle>
                    <CardDescription>Lo que pagas aunque no trabajes (autónomo, seguro, gestoría…)</CardDescription>
                    <p className="mt-1 text-xs text-zinc-500">Es opcional: puedes pulsar Siguiente sin añadir nada. Después podrás añadir, quitar o dar de baja los que quieras desde Gastos.</p>
                  </div>
                  <Button type="button" size="sm" variant="outline" onClick={() => addGasto()} className="gap-1 border-zinc-700 text-zinc-400 hover:bg-zinc-800">
                    <Plus className="h-4 w-4" /> Otro
                  </Button>
                </div>

                {/* Atajos: pocos a propósito. Cualquier otro, con «Otro». */}
                <div className="flex flex-wrap gap-2">
                  {SUGERENCIAS_FIJOS.filter((s) => !data.gastos_fijos.some((g) => g.descripcion === s.descripcion)).map((s) => (
                    <button
                      key={s.descripcion}
                      type="button"
                      onClick={() => addGasto(s)}
                      className="inline-flex items-center gap-1 rounded-full border border-zinc-700 px-3 py-1.5 text-xs text-zinc-300 transition-colors hover:border-pilot-lime hover:text-pilot-lime"
                    >
                      <Plus className="h-3 w-3" /> {s.descripcion}
                    </button>
                  ))}
                </div>

                <div className="space-y-3 max-h-[400px] overflow-y-auto pr-1 font-mono">
                  {data.gastos_fijos.length === 0 ? (
                    <div className="rounded-xl border border-zinc-800 bg-zinc-800/40 p-10 text-center font-sans">
                      <Wallet className="mx-auto h-10 w-10 text-zinc-700 mb-3" />
                      <p className="text-sm text-zinc-400">Sin gastos configurados.</p>
                      <p className="text-xs text-zinc-600 mt-1">Añadir gastos ayuda a calcular el NETO real.</p>
                    </div>
                  ) : (
                    data.gastos_fijos.map((g, i) => (
                      <div key={i} className="relative rounded-xl border border-zinc-800 bg-zinc-800/60 p-4">
                        <button
                          type="button"
                          onClick={() => removeGasto(i)}
                          className="absolute top-3 right-3 p-1.5 text-zinc-600 hover:text-red-400 hover:bg-red-500/10 rounded-full transition-all"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>

                        <div className="grid grid-cols-12 gap-3 items-center">
                          <div className="col-span-12 space-y-1 pr-8">
                            <Input
                              placeholder="Nombre del gasto"
                              aria-label="Nombre del gasto"
                              value={g.descripcion}
                              onChange={(e) => updateGasto(i, { descripcion: e.target.value })}
                              className="h-9 text-xs"
                            />
                          </div>
                          <div className="col-span-6">
                            <Input
                              type="number"
                              inputMode="decimal"
                              placeholder="Importe €"
                              aria-label="Importe en euros"
                              value={g.importe || ''}
                              onChange={(e) => updateGasto(i, { importe: Number(e.target.value) })}
                              className="h-9 text-center text-xs"
                              min={0}
                              step="0.01"
                            />
                          </div>
                          <div className="col-span-6">
                            <select
                              className="h-9 w-full rounded border border-zinc-700 bg-zinc-900 px-1 text-center text-[10px] text-zinc-100 focus:border-pilot-lime focus:outline-none"
                              value={g.periodicidad}
                              onChange={(e) => updateGasto(i, { periodicidad: e.target.value })}
                            >
                              {PERIODICIDADES_FIJO.map((p) => <option key={p.valor} value={p.valor}>{p.etiqueta}</option>)}
                            </select>
                          </div>
                        </div>
                        {pareceImpuesto(g.descripcion) && (
                          <p className="mt-3 flex items-start gap-2 font-sans text-xs text-amber-200">
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {AVISO_IMPUESTO}
                          </p>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* Step 4: Confirmacion */}
            {step === 4 && (
              <div className="space-y-4">
                <CardTitle>Confirmación Final</CardTitle>
                <CardDescription>Revisa el resumen de tu PilotOS.</CardDescription>
                <p className="text-xs text-zinc-500">
                  Al pulsar Finalizar tu cuenta queda creada. Después, entra con tu teléfono: te enviaremos un código a tu Gmail para que elijas tu contraseña.
                </p>
                <div className="space-y-4 text-xs max-h-[450px] overflow-y-auto pr-1">

                  <div className="p-4 rounded-xl bg-zinc-800/60 border border-zinc-700 space-y-3">
                    <div className="flex items-center gap-2 text-pilot-lime font-black uppercase tracking-[0.2em] text-[9px] mb-1">
                      <Users className="h-3 w-3" /> Titularidad Propietario
                    </div>
                    <SummaryRow label="Responsable" value={data.nombre_patron} />
                    <SummaryRow label="Teléfono" value={data.telefono} />
                    <SummaryRow label="Empresa/Act." value={`${data.nombre_comercial || 'Independiente'} (${data.tipo_actividad})`} />
                  </div>

                  <div className="p-4 rounded-xl bg-zinc-800/60 border border-zinc-700 space-y-3">
                    <div className="flex items-center gap-2 text-blue-400 font-black uppercase tracking-[0.2em] text-[9px] mb-1">
                      <Car className="h-3 w-3" /> Configuración Vehículo
                    </div>
                    <SummaryRow label="Identificación" value={data.matricula} />
                    <SummaryRow label="Modelo" value={data.marca_modelo} />
                    <SummaryRow label="Kilómetros Iniciales" value={`${Number(data.km_actuales).toLocaleString()} km`} />
                    <SummaryRow label="Motorización" value={data.tipo_combustible} />
                  </div>

                  {data.asalariados.length > 0 && (
                    <div className="p-4 rounded-xl bg-zinc-800/60 border border-emerald-900/30 space-y-3">
                      <div className="flex items-center gap-2 text-emerald-400 font-black uppercase tracking-[0.2em] text-[9px] mb-1">
                        <Users className="h-3 w-3" /> Plantilla Asalariados ({data.asalariados.length})
                      </div>
                      {data.asalariados.map((a, i) => (
                        <div key={i} className="flex justify-between items-center py-2 border-b last:border-0 border-zinc-800">
                          <div className="space-y-0.5">
                            <p className="text-zinc-100 font-bold">{a.nombre}</p>
                            <p className="text-[10px] text-zinc-500">{a.telefono}</p>
                          </div>
                          <span className="bg-emerald-500/10 text-emerald-400 px-2 py-1 rounded text-[10px] font-mono font-bold">
                            {a.modelo_reparto === 'PORCENTAJE' ? `${a.porcentaje_conductor}% Cond.` : `${a.porcentaje_conductor}€/día`}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {data.gastos_fijos.length > 0 && (
                    <div className="p-4 rounded-xl bg-zinc-800/60 border border-red-900/30 space-y-3">
                      <div className="flex items-center gap-2 text-red-400 font-black uppercase tracking-[0.2em] text-[9px] mb-1">
                        <Wallet className="h-3 w-3" /> Estructura Costes Fijos
                      </div>
                      <div className="space-y-2">
                        {data.gastos_fijos.map((g, i) => (
                          <SummaryRow key={i} label={g.descripcion || 'Sin descripción'} value={`${g.importe} € ${etiquetaPeriodicidad(g.periodicidad)}`} />
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Error */}
            {error && (
              <p className="mt-4 rounded-lg bg-red-950 border border-red-500/50 px-4 py-3 text-xs text-red-400 font-medium">
                ⚠️ {error}
              </p>
            )}

            {/* Navigation */}
            <div className="mt-8 flex justify-between gap-4">
              {step > 0 ? (
                <Button type="button" variant="outline" className="border-zinc-700 text-zinc-400" onClick={() => setStep((s) => s - 1)}>
                  <ChevronLeft className="h-4 w-4 mr-1" /> Atrás
                </Button>
              ) : (
                <div />
              )}

              {step < STEPS.length - 1 ? (
                <Button type="submit" disabled={saving} className="px-8">
                  {saving ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                  Siguiente <ChevronRight className="h-4 w-4 ml-1" />
                </Button>
              ) : (
                <Button type="submit" disabled={completing} className="bg-emerald-500 hover:bg-emerald-600 text-zinc-950 font-bold px-8">
                  {completing ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Check className="h-4 w-4 mr-2" />}
                  Finalizar
                </Button>
              )}
            </div>
          </form>
        </Card>
      </div>
    </div>
  );
}

/**
 * Deja el teléfono como lo reconocen el login y GlorIA: solo cifras, con el 34
 * delante. Quien escribe «600 12 34 56» o «+34 600…» queda igual que quien
 * escribe 34600123456 (la misma regla que aplica el servidor).
 */
function limpiarTelefono(raw: string): string {
  let t = raw.trim().replace(/[^\d+]/g, '');
  t = t.replace(/^\+/, '').replace(/^00/, '').replace(/\D/g, '');
  if (/^[6-9]\d{8}$/.test(t)) t = '34' + t;
  return t;
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between items-center py-0.5">
      <span className="text-zinc-500 font-medium">{label}</span>
      <span className="text-zinc-200 font-bold">{value}</span>
    </div>
  );
}
