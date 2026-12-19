// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { AppointmentsPage } from './AppointmentsPage';

vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ user: { id: 1, fullName: 'Test User', phone: '0900000000' } }),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('shows only the selected day and submits the chosen available time', async () => {
  const tomorrow = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' })
    .format(new Date(Date.now() + 86400000));
  const requests: URL[] = [];
  const created: Record<string, unknown>[] = [];
  const ok = (data: unknown) => Response.json({ success: true, data });
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    const url = new URL(path, 'http://localhost');
    if (url.pathname.endsWith('/my')) return ok([]);
    if (url.pathname.endsWith('/availability')) {
      requests.push(url);
      const date = url.searchParams.get('from');
      return ok([
        { date, slots: [
          { time: '09:30', startAt: date + 'T09:30:00+07:00', available: false },
          { time: '10:00', startAt: date + 'T10:00:00+07:00', available: !created.length },
        ] },
        { date: '2099-01-01', slots: [{ time: '11:00', startAt: '2099-01-01T11:00:00+07:00', available: true }] },
      ]);
    }
    if (url.pathname.endsWith('/quote')) return ok({ quoteToken: 'quote', counterDue: 0 });
    if (url.pathname === '/api/appointments' && init.method === 'POST') {
      created.push(JSON.parse(String(init.body)));
      return ok({ id: 1, code: 'LH1', startAt: tomorrow + 'T10:00:00+07:00', status: 'PENDING' });
    }
    throw new Error(path);
  });

  render(<AppointmentsPage />);
  const submit = screen.getByRole('button', { name: 'Tiếp tục đặt lịch' }) as HTMLButtonElement;
  fireEvent.click(await screen.findByText('10:00'));
  expect(submit.disabled).toBe(false);
  fireEvent.change(screen.getByLabelText('Ngày hẹn'), { target: { value: tomorrow } });
  await screen.findByText('10:00');
  expect(submit.disabled).toBe(true);
  const lastQuery = requests[requests.length - 1].searchParams;
  expect(lastQuery.get('days')).toBe('1');
  expect(lastQuery.get('from')).toBe(tomorrow);
  expect((screen.getByText('09:30') as HTMLButtonElement).disabled).toBe(true);
  expect(screen.queryByText('11:00')).toBeNull();
  fireEvent.click(screen.getByText('10:00'));
  fireEvent.click(submit);
  await screen.findByText('LH1');
  expect(created).toEqual([expect.objectContaining({ date: tomorrow, time: '10:00', serviceCode: 'CONSULT' })]);
  await waitFor(() => expect((screen.getByText('10:00') as HTMLButtonElement).disabled).toBe(true));
});
