import { apiClient } from '../../lib/apiClient';
export type Slot = { time: string; startAt: string; available: boolean };
export type BookingOption = { id: number; label: string; shapeOptions?: string[]; lengthOptions?: string[]; price?: number };
export type Appointment = { id:number; code:string; status:string; serviceCode:string; serviceName:string; customerName:string; phone:string; notes?:string|null; startAt:string; endAt:string; itemNameSnapshot?:string|null; shape?:string|null; length?:string|null; itemPrice:string; serviceFee:string; counterItemAmount:string; counterDue:string; collected:string; remainingAtCounter:string; durationMinutes:number; };
export const appointmentApi = {
  services: () => apiClient.get<any>('/appointments/services'),
  availability: (serviceCode: string, date: string, signal: AbortSignal) =>
    apiClient.get<{ date: string; slots: Slot[] }[]>(
      `/appointments/availability?${new URLSearchParams({ serviceCode, from: date, days: '1' })}`, { signal }),
  options: (serviceCode: string, signal: AbortSignal) =>
    apiClient.get<BookingOption[]>(`/appointments/options?serviceCode=${encodeURIComponent(serviceCode)}`, { signal }),
  quote: (body: unknown) => apiClient.post<{ quoteToken: string; counterDue: number }>('/appointments/quote', body),
  create: (body:unknown) => apiClient.post<Appointment>('/appointments', body),
  mine: () => apiClient.get<Appointment[]>('/appointments/my'),
  cancel: (id:number, reason:string) => apiClient.patch<Appointment>(`/appointments/${id}/cancel`, { reason }),
  admin: (query='') => apiClient.get<any>(`/admin/appointments${query}`),
  adminStatus: (id:number, body:unknown) => apiClient.patch<Appointment>(`/admin/appointments/${id}/status`, body, { headers: { 'X-Atelier-Admin': '1' } }),
};
