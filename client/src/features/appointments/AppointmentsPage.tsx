import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { brandConfig, formatVnd } from '../../config/brand';
import { ApiClientError } from '../../lib/apiClient';
import { useAuth } from '../auth/AuthProvider';
import { appointmentApi, Appointment, BookingOption, Slot } from './appointmentApi';
import './appointments.css';

const services = [
  ['CONSULT', 'Tư vấn & đo móng', 'Miễn phí'],
  ['OWNED', 'Gắn nail đã mua', '50.000 ₫'],
  ['CATALOG', 'Chọn mẫu và gắn tại tiệm', 'Giá mẫu + 50.000 ₫'],
  ['CUSTOM', 'Gắn thiết kế riêng', '50.000 ₫ tiền công'],
] as const;
type Service = typeof services[number][0];
const zone = 'Asia/Ho_Chi_Minh';
const vietnamDate = new Intl.DateTimeFormat('sv-SE', { timeZone: zone });
const dateAfter = (days: number) => vietnamDate.format(new Date(Date.now() + days * 86400000));
const errorMessage = (err: unknown, fallback: string) =>
  err instanceof ApiClientError && err.statusCode >= 400 && err.statusCode < 500 ? err.message : fallback;

export const AppointmentsPage: React.FC = () => {
  const { user } = useAuth();
  const [service, setService] = useState<Service>('CONSULT');
  const [date, setDate] = useState(() => dateAfter(0));
  const [time, setTime] = useState('');
  const [slots, setSlots] = useState<Slot[]>([]);
  const [loading, setLoading] = useState(true);
  const [slotsError, setSlotsError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [options, setOptions] = useState<BookingOption[]>([]);
  const [optionsStatus, setOptionsStatus] = useState('');
  const [optionId, setOptionId] = useState('');
  const [optionsRefresh, setOptionsRefresh] = useState(0);
  const [shape, setShape] = useState('');
  const [length, setLength] = useState('');
  const [mine, setMine] = useState<Appointment[]>([]);
  const [form, setForm] = useState({ customerName: '', phone: '', notes: '' });
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);
  const today = dateAfter(0);
  const lastDate = dateAfter(60);
  const validDate = date >= today && date <= lastDate;
  const option = options.find(o => o.id === Number(optionId));
  const needsOption = service !== 'CONSULT';
  const catalog = service === 'CATALOG';
  const selected = slots.find(s => s.available && s.time === time);
  const sourceReady = !needsOption || (option && (!catalog || (shape && length)));

  useEffect(() => {
    let active = true;
    setForm({ customerName: user?.fullName || '', phone: user?.phone || '', notes: '' });
    setMine([]);
    if (user) {
      void appointmentApi.mine().then(r => { if (active) setMine(r.data); })
        .catch(() => { if (active) setError('Không tải được lịch hẹn của bạn.'); });
    }
    return () => { active = false; };
  }, [user?.id]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setSlots([]);
    setTime('');
    setSlotsError('');
    setLoading(validDate);
    if (!validDate) return;
    void appointmentApi.availability(service, date, signal).then(({ data }) => {
      if (!signal.aborted) setSlots(data.find(day => day.date === date)?.slots ?? []);
    }).catch(err => {
      if (!signal.aborted) setSlotsError(errorMessage(err, 'Không tải được giờ trống. Vui lòng thử lại.'));
    }).finally(() => { if (!signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [date, service, validDate, refresh]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setOptions([]);
    setOptionId('');
    setOptionsStatus('');
    if (!needsOption || (!catalog && !user)) return;
    setOptionsStatus('Đang tải mẫu…');
    void appointmentApi.options(service, signal).then(({ data }) => {
      if (signal.aborted) return;
      setOptions(data);
      setOptionsStatus(data.length ? '' : 'Chưa có bộ nail đủ điều kiện cho dịch vụ này.');
    }).catch(() => { if (!signal.aborted) setOptionsStatus('Không tải được danh sách mẫu.'); });
    return () => controller.abort();
  }, [service, user?.id, needsOption, catalog, optionsRefresh]);

  function selectOption(id: string) {
    const item = options.find(o => o.id === Number(id));
    setOptionId(id);
    setShape(item?.shapeOptions?.[0] ?? '');
    setLength(item?.lengthOptions?.[0] ?? '');
    setError('');
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!user || busy || !selected || loading || !validDate || !sourceReady) return;
    const request = {
      serviceCode: service,
      ...(catalog && { productId: option?.id, shape, length }),
      ...(service === 'OWNED' && { orderItemId: option?.id }),
      ...(service === 'CUSTOM' && { customOrderId: option?.id }),
    };
    setBusy(true);
    setError('');
    try {
      const { data: quote } = await appointmentApi.quote(request);
      const { data: booking } = await appointmentApi.create({
        ...form, ...request, date, time: selected.time, quoteToken: quote.quoteToken,
        idempotencyKey: crypto.randomUUID(),
      });
      setMine(rows => [booking, ...rows.filter(row => row.id !== booking.id)]);
      setSuccess(`Đã gửi lịch ${booking.code} lúc ${time} ngày ${date.split('-').reverse().join('/')}. Chờ xác nhận.`);
      setTime('');
      setOptionsRefresh(n => n + 1);
      setRefresh(n => n + 1);
    } catch (err) {
      setError(errorMessage(err, 'Không thể đặt lịch. Vui lòng kiểm tra lại lịch hẹn của bạn.'));
      if (err instanceof ApiClientError && ['SLOT_TAKEN', 'PAST_TIME'].includes(err.code)) {
        setTime('');
        setRefresh(n => n + 1);
      }
    } finally {
      setBusy(false);
    }
  }

  return <section className="na-book">
    <div className="na-book-hero"><div>
      <span>NAIL ATELIER</span><h1>Đặt lịch hẹn</h1>
      <p>Chọn dịch vụ và thời gian phù hợp với bạn.</p><small>{brandConfig.contact.address}</small>
    </div></div>
    <div className="na-book-wrap">
      <form className="na-book-main" onSubmit={submit}>
        <fieldset disabled={busy}>
          <h2>Chọn dịch vụ</h2>
          <div className="na-book-services">
            {services.map(([code, label, price]) =>
              <button type="button" key={code} aria-pressed={service === code} onClick={() => {
                if (code === service) return;
                setService(code); setTime(''); setError(''); setSuccess('');
              }}>{label}<small>{price}</small></button>)}
          </div>
          {needsOption && <div className="na-book-source">
            {optionsStatus && <p role="status">{optionsStatus}</p>}
            {!!options.length && <label>{catalog ? 'Mẫu có sẵn' : 'Bộ nail của bạn'}
              <select value={optionId} onChange={e => selectOption(e.target.value)} required>
                <option value="">Chọn bộ nail</option>
                {options.map(o => <option key={o.id} value={o.id}>
                  {o.label}{o.price != null ? ' · ' + formatVnd(o.price) : ''}
                </option>)}
              </select>
            </label>}
            {catalog && option && <>
              <label>Dáng móng<select value={shape} onChange={e => setShape(e.target.value)}>
                {option.shapeOptions?.map(s => <option key={s}>{s}</option>)}
              </select></label>
              <label>Độ dài<select value={length} onChange={e => setLength(e.target.value)}>
                {option.lengthOptions?.map(l => <option key={l}>{l}</option>)}
              </select></label>
            </>}
          </div>}
          <h2>Chọn ngày và giờ</h2>
          <label className="na-book-date">Ngày hẹn
            <input type="date" required value={date} min={today} max={lastDate} onChange={e => {
              setDate(e.target.value); setTime(''); setError(''); setSuccess('');
            }}/>
          </label>
          <div className="na-book-slot-heading" id="slot-label">Chọn giờ bắt đầu <small>(giờ Việt Nam)</small></div>
          {!validDate && <p role="status">Chọn ngày từ hôm nay đến 60 ngày tới.</p>}
          {loading && <p role="status">Đang tải giờ trống…</p>}
          {slotsError && <p role="alert" className="na-book-error">{slotsError}
            <button type="button" onClick={() => setRefresh(n => n + 1)}>Thử lại</button>
          </p>}
          {validDate && !loading && !slotsError && !slots.some(s => s.available) &&
            <p role="status" className="na-book-empty">Ngày này đã hết giờ trống. Bạn hãy chọn ngày khác.</p>}
          <div className="na-book-slots" role="group" aria-labelledby="slot-label" aria-busy={loading}>
            {slots.map(s => <button type="button" key={s.startAt} disabled={!s.available}
              aria-pressed={time === s.time} onClick={() => {
                setTime(s.time); setError(''); setSuccess('');
              }}>{s.time}</button>)}
          </div>
          <div className="na-book-summary">
            <h3>Lịch hẹn của bạn</h3>
            <p>Dịch vụ <b>{services.find(x => x[0] === service)?.[1]}</b></p>
            <p aria-live="polite">Ngày <b>{date.split('-').reverse().join('/')} · {time || 'Chưa chọn giờ'}</b></p>
            {sourceReady && <p>Cần thu tại tiệm <b>{formatVnd(service === 'CONSULT' ? 0 : 50000 + (option?.price ?? 0))}</b></p>}
            <label>Họ tên<input required maxLength={100} autoComplete="name" value={form.customerName}
              onChange={e => setForm({ ...form, customerName: e.target.value })}/></label>
            <label>Số điện thoại<input type="tel" required maxLength={20} autoComplete="tel" value={form.phone}
              onChange={e => setForm({ ...form, phone: e.target.value })}/></label>
            <label>Ghi chú<textarea maxLength={350} value={form.notes}
              onChange={e => setForm({ ...form, notes: e.target.value })}/></label>
            {error && <p role="alert" className="na-book-error">{error}</p>}
            {success && <p role="status">{success}</p>}
            {user ? <button disabled={busy || loading || !validDate || !selected || !sourceReady}>
              {busy ? 'Đang gửi…' : 'Tiếp tục đặt lịch'}
            </button> : <Link to="/login">Đăng nhập để đặt lịch</Link>}
          </div>
        </fieldset>
      </form>
      <aside><h2>Lịch hẹn của tôi</h2>
        {!user ? <Link to="/login">Đăng nhập để xem lịch</Link> : mine.map(a => <article key={a.id}>
          <b>{a.code}</b><span>{a.serviceName}</span>
          <span>{new Date(a.startAt).toLocaleString('vi-VN', { timeZone: zone })}</span>
          <span>{a.status === 'PENDING' ? 'Chờ xác nhận' : a.status}</span>
        </article>)}
      </aside>
    </div>
  </section>;
};
