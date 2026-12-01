import { apiFetch } from './fetcher';
import type { ApiResponse, Gasto, GastoFijo, GastosResponse, GastosResumenResponse } from '@/types';

interface GastosFilters {
  vehiculo_id?: string;
  tipo?: string;
  desde?: string;
  hasta?: string;
}

export async function getGastos(filters?: GastosFilters): Promise<GastosResponse> {
  const params = new URLSearchParams();
  if (filters?.vehiculo_id) params.set('vehiculo_id', filters.vehiculo_id);
  if (filters?.tipo) params.set('tipo', filters.tipo);
  if (filters?.desde) params.set('desde', filters.desde);
  if (filters?.hasta) params.set('hasta', filters.hasta);
  const qs = params.toString();
  return apiFetch(`/api/gastos${qs ? `?${qs}` : ''}`);
}

export async function getGastosResumen(): Promise<GastosResumenResponse> {
  return apiFetch('/api/gastos/resumen');
}

export async function getGastosFijos(): Promise<ApiResponse<GastoFijo[]>> {
  return apiFetch('/api/gastos/fijos');
}

export async function crearGasto(data: {
  vehiculo_id?: string;
  tipo: string;
  descripcion: string;
  importe: number;
  fecha: string;
  forma_pago?: string;
  url_factura?: string;
  /** Mantenimientos del vehículo que este gasto deja al día (solo el dueño). */
  mantenimientos?: string[];
  /** Km del coche cuando se hizo. Si no se da, los km actuales del vehículo. */
  km?: number;
}): Promise<ApiResponse<Gasto> & { mantenimientos_al_dia?: string[] }> {
  return apiFetch('/api/gastos', { method: 'POST', body: data });
}

export async function actualizarGasto(id: string, data: { importe?: number; descripcion?: string; tipo?: string; fecha?: string }): Promise<ApiResponse<Gasto>> {
  return apiFetch(`/api/gastos/${id}`, { method: 'PUT', body: data });
}

export async function borrarGasto(id: string): Promise<ApiResponse<null>> {
  return apiFetch(`/api/gastos/${id}`, { method: 'DELETE' });
}

export async function crearGastoFijo(data: {
  descripcion: string;
  importe: number;
  periodicidad: string;
  tipo?: string;
  /** 'YYYY-MM-DD'; cuenta desde ese mes. Por defecto, el mes en curso. */
  fecha_inicio?: string;
  vehiculo_id?: string;
}): Promise<ApiResponse<GastoFijo>> {
  return apiFetch('/api/gastos/fijos', { method: 'POST', body: data });
}

/** Deja de ser fijo: cuenta hasta el mes de `fecha` incluido. */
export async function darDeBajaGastoFijo(id: string, fecha: string): Promise<ApiResponse<GastoFijo>> {
  return apiFetch(`/api/gastos/fijos/${id}/baja`, { method: 'POST', body: { fecha } });
}

/** Era un error: desaparece de todos los meses. */
export async function borrarGastoFijo(id: string): Promise<ApiResponse<null>> {
  return apiFetch(`/api/gastos/fijos/${id}`, { method: 'DELETE' });
}

export async function updateGastoFijo(id: string, data: Partial<GastoFijo>): Promise<ApiResponse<GastoFijo>> {
  return apiFetch(`/api/gastos/fijos/${id}`, { method: 'PUT', body: data });
}
