import { createHash, randomUUID } from 'node:crypto';
import { AppointmentStatus, CustomOrderStatus, NailLength, NailShape, Prisma } from '@prisma/client';
import { NextFunction, Request, Response } from 'express';
import { prisma } from '../config/db';
import { sendResponse } from '../utils/response';

const ZONE = 'Asia/Ho_Chi_Minh';
const OPEN_MINUTE = 9 * 60 + 30;
const CLOSE_MINUTE = 20 * 60 + 30;
const MAX_DAYS = 60;
const SLOT_MINUTES = 30;
const RESOURCE = 'studio-1';
const SERVICES = {
  CONSULT: { name: 'Tư vấn & đo móng', duration: 30, fee: 0 },
  OWNED: { name: 'Gắn nail đã mua', duration: 30, fee: 50000 },
  CATALOG: { name: 'Chọn mẫu và gắn tại tiệm', duration: 90, fee: 50000 },
  CUSTOM: { name: 'Gắn thiết kế riêng', duration: 90, fee: 50000 },
} as const;
type ServiceCode = keyof typeof SERVICES;

class AppointmentError extends Error { constructor(public status: number, public code: string, message: string) { super(message); } }
const fail = (status: number, code: string, message: string): never => { throw new AppointmentError(status, code, message); };
const userId = (req: Request) => { const id = Number((req.session as any)?.userId); return Number.isInteger(id) && id > 0 ? id : null; };
const requireUser = (req: Request) => userId(req) ?? fail(401, 'UNAUTHORIZED', 'Vui lòng đăng nhập.');
const text = (v: unknown, max: number, label: string, optional = false): string => {
  if (v === undefined || v === null || v === '') { if (optional) return ''; fail(400, 'INVALID_INPUT', `${label} không được để trống.`); }
  if (typeof v !== 'string' || v.trim().length > max) fail(400, 'INVALID_INPUT', `${label} không hợp lệ.`);
  return (v as string).trim();
};
const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const codeOf = (id: number) => `LH${id}`;
const serviceOf = (v: unknown): ServiceCode => { if (typeof v !== 'string' || !Object.hasOwn(SERVICES, v)) fail(400, 'INVALID_SERVICE', 'Dịch vụ không hợp lệ.'); return v as ServiceCode; };
const asMoney = (v: Prisma.Decimal | number | string) => Number(v);
const dateParts = (date: unknown, time: unknown) => {
  const d = text(date, 10, 'Ngày'); const t = text(time, 5, 'Giờ');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) fail(400, 'INVALID_DATETIME', 'Ngày hoặc giờ không hợp lệ.');
  const start = new Date(`${d}T${t}:00+07:00`);
  if (Number.isNaN(start.getTime())) fail(400, 'INVALID_DATETIME', 'Ngày hoặc giờ không tồn tại.');
  if (localDate(start) !== d) fail(400, 'INVALID_DATETIME', 'Ngày không tồn tại.');
  return { date: d, time: t, start };
};
const localDate = (date: Date) => {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
};
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const validateDay = (start: Date) => {
  const date = localDate(start); const day = new Date(`${date}T00:00:00+07:00`); const today = new Date(`${localDate(new Date())}T00:00:00+07:00`);
  const diff = Math.floor((day.getTime() - today.getTime()) / 86400000);
  if (diff < 0 || diff > MAX_DAYS) fail(422, 'INVALID_DATE_RANGE', `Chỉ nhận lịch từ hôm nay đến ${MAX_DAYS} ngày tới.`);
  return diff;
};
const validateWindow = (start: Date, duration: number) => {
  const diff = validateDay(start);
  const local = new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, hour: '2-digit', minute: '2-digit', hour12: false }).format(start);
  const min = minutes(local); if (min < OPEN_MINUTE || min + duration > CLOSE_MINUTE || (min - OPEN_MINUTE) % SLOT_MINUTES !== 0) fail(422, 'INVALID_TIME', 'Giờ phải trong khung mở cửa và đúng bước 30 phút.');
  if (diff === 0 && start.getTime() <= Date.now()) fail(422, 'PAST_TIME', 'Khung giờ đã qua.');
};
const slotsFor = (start: Date, duration: number) => Array.from({ length: duration / SLOT_MINUTES }, (_, i) => new Date(start.getTime() + i * SLOT_MINUTES * 60000));
const decimal = (v: number) => new Prisma.Decimal(v);
const summary = (a: any) => ({ ...a, itemPrice: String(a.itemPrice), serviceFee: String(a.serviceFee), counterItemAmount: String(a.counterItemAmount), counterDue: String(a.counterDue), startAt: a.appointmentDate.toISOString(), endAt: a.endAt.toISOString(), collected: String(a.receipt?.serviceAmount ?? 0), remainingAtCounter: String(Math.max(0, asMoney(a.serviceFee) - asMoney(a.receipt?.serviceAmount ?? 0))), timeZone: a.timeZone, code: a.code });

const usedStatuses: AppointmentStatus[] = ['PENDING', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED'];
const paidOrder = {
  status: { not: 'CANCELLED' },
  payments: { some: { status: 'PAID' }, none: { status: 'REFUNDED' } },
} satisfies Prisma.OrderWhereInput;
const designStatuses: CustomOrderStatus[] = ['ACCEPTED', 'IN_PRODUCTION', 'COMPLETED'];

export async function bookingOptions(req: Request, res: Response, next: NextFunction) {
  try {
    const service = serviceOf(req.query.serviceCode);
    if (service === 'CATALOG') {
      const products = await prisma.product.findMany({
        where: { status: 'ACTIVE', stock: { gt: 0 } }, orderBy: { name: 'asc' },
        select: { id: true, name: true, price: true, shapeOptions: true, lengthOptions: true },
      });
      return sendResponse(res, 200, true, 'Mẫu có sẵn', products
        .filter(p => p.shapeOptions.length && p.lengthOptions.length)
        .map(p => ({ id: p.id, label: p.name, shapeOptions: p.shapeOptions, lengthOptions: p.lengthOptions, price: Number(p.price) })));
    }
    const uid = requireUser(req);
    if (service === 'OWNED') {
      const items = await prisma.orderItem.findMany({
        where: { order: { ...paidOrder, userId: uid } }, orderBy: { id: 'desc' },
        select: { id: true, productName: true, shape: true, length: true, quantity: true,
          order: { select: { orderCode: true } },
          _count: { select: { appointments: { where: { status: { in: usedStatuses } } } } } },
      });
      return sendResponse(res, 200, true, 'Bộ đã mua', items
        .filter(item => item._count.appointments < item.quantity)
        .map(item => ({ id: item.id, label: `${item.productName} · ${item.shape} / ${item.length} · ${item.order.orderCode}` })));
    }
    if (service === 'CUSTOM') {
      const designs = await prisma.customOrder.findMany({
        where: { userId: uid, status: { in: designStatuses }, agreedPrice: { not: null }, order: paidOrder },
        select: { id: true, title: true, order: { select: { orderCode: true } } }, orderBy: { id: 'desc' },
      });
      return sendResponse(res, 200, true, 'Thiết kế riêng', designs.map(d => ({ id: d.id, label: `${d.title} · ${d.order?.orderCode}` })));
    }
    return sendResponse(res, 200, true, 'Tư vấn', []);
  } catch (error) { next(error); }
}

async function sourceQuote(tx: Prisma.TransactionClient, uid: number, body: any, service: ServiceCode) {
  const fee = SERVICES[service].fee;
  if (service === 'CONSULT') return { itemPrice: 0, serviceFee: 0, counterItemAmount: 0, counterDue: 0, source: {} };
  if (service === 'CATALOG') {
    if (!Number.isInteger(body.productId)) fail(400, 'INVALID_SOURCE', 'Thiếu sản phẩm.');
    const shape = text(body.shape, 30, 'Dáng'); const length = text(body.length, 30, 'Độ dài');
    const p: any = await tx.product.findFirst({ where: { id: body.productId, status: 'ACTIVE' } });
    if (!p) fail(409, 'SOURCE_UNAVAILABLE', 'Mẫu không còn phù hợp.');
    if (!p.shapeOptions.includes(shape as NailShape) || !p.lengthOptions.includes(length as NailLength)) fail(409, 'SOURCE_UNAVAILABLE', 'Mẫu không còn phù hợp.');
    if (p.stock < 1) fail(409, 'OUT_OF_STOCK', 'Mẫu đã hết hàng.');
    const product = p;
    return { itemPrice: asMoney(product.price), serviceFee: fee, counterItemAmount: asMoney(product.price), counterDue: asMoney(product.price) + fee, source: { productId: product.id, shape, length, itemNameSnapshot: product.name } };
  }
  if (service === 'OWNED') {
    if (!Number.isInteger(body.orderItemId)) fail(400, 'INVALID_SOURCE', 'Thiếu dòng sản phẩm đã mua.');
    const item = await tx.orderItem.findFirst({ where: { id: body.orderItemId, order: { ...paidOrder, userId: uid } } });
    if (!item) return fail(409, 'SOURCE_UNAVAILABLE', 'Dòng sản phẩm chưa đủ điều kiện gắn.');
    const ownedItem = item;
    const used = await tx.appointment.count({ where: { sourceOrderItemId: ownedItem.id, status: { in: usedStatuses } } });
    if (used >= ownedItem.quantity) fail(409, 'SOURCE_UNAVAILABLE', 'Số lượt gắn của dòng hàng đã hết.');
    return { itemPrice: asMoney(ownedItem.price), serviceFee: fee, counterItemAmount: 0, counterDue: fee, source: { sourceOrderId: ownedItem.orderId, sourceOrderItemId: ownedItem.id, itemNameSnapshot: ownedItem.productName, shape: ownedItem.shape, length: ownedItem.length } };
  }
  if (!Number.isInteger(body.customOrderId)) fail(400, 'INVALID_SOURCE', 'Thiếu thiết kế riêng.');
  const design = await tx.customOrder.findFirst({ where: { id: body.customOrderId, userId: uid, status: { in: designStatuses }, order: paidOrder }, include: { order: true } });
  if (!design?.order || !design.agreedPrice) return fail(409, 'SOURCE_UNAVAILABLE', 'Thiết kế chưa đủ điều kiện gắn.');
  return { itemPrice: asMoney(design.agreedPrice), serviceFee: fee, counterItemAmount: 0, counterDue: fee, source: { customOrderId: design.id, sourceOrderId: design.order.id, itemNameSnapshot: design.title, shape: design.nailShape, length: design.nailLength } };
}

const include = { receipt: true, history: { orderBy: { createdAt: 'asc' } }, slots: true } as const;
export const getServices = async (_req: Request, res: Response) => sendResponse(res, 200, true, 'Dịch vụ đặt lịch', { services: Object.entries(SERVICES).map(([code, v]) => ({ code, ...v })), timeZone: ZONE, open: '09:30', close: '20:30', slotMinutes: 30, maxDays: MAX_DAYS });
export const quoteAppointment = async (req: Request, res: Response, next: NextFunction) => { try { const uid = requireUser(req); const service = serviceOf(req.body.serviceCode); const q = await prisma.$transaction(tx => sourceQuote(tx, uid, req.body, service)); const token = Buffer.from(JSON.stringify({ uid, service, body: req.body, exp: Date.now() + 10 * 60000, q })).toString('base64url'); sendResponse(res, 200, true, 'Đã tính giá đặt lịch.', { ...q, durationMinutes: SERVICES[service].duration, serviceName: SERVICES[service].name, quoteToken: token }); } catch (e) { next(e); } };
export const createAppointment = async (req: Request, res: Response, next: NextFunction) => { try {
  const uid = requireUser(req); const service = serviceOf(req.body.serviceCode); const { start } = dateParts(req.body.date, req.body.time); validateWindow(start, SERVICES[service].duration);
  const name = text(req.body.customerName, 100, 'Họ tên'); if (name.length < 2) fail(400, 'INVALID_INPUT', 'Họ tên không hợp lệ.'); const phone = text(req.body.phone, 20, 'Số điện thoại'); if (!/^(0|\+84)\d{8,10}$/.test(phone.replace(/[ .-]/g, ''))) fail(400, 'INVALID_INPUT', 'Số điện thoại không hợp lệ.'); const notes = text(req.body.notes ?? '', 350, 'Ghi chú', true);
  const key = text(req.body.idempotencyKey, 100, 'Khóa thao tác'); const requestHash = hash({ uid, body: { ...req.body, quoteToken: undefined } });
  const result = await prisma.$transaction(async tx => {
    const replay = await tx.appointment.findUnique({ where: { userId_idempotencyKey: { userId: uid, idempotencyKey: key } }, include }); if (replay) { if (replay.requestHash !== requestHash) fail(409, 'IDEMPOTENCY_KEY_REUSED', 'Khóa thao tác đã dùng cho nội dung khác.'); return replay; }
    const q = await sourceQuote(tx, uid, req.body, service); const end = new Date(start.getTime() + SERVICES[service].duration * 60000);
    const held = service === 'CATALOG' ? (await tx.product.updateMany({ where: { id: q.source.productId, status: 'ACTIVE', stock: { gte: 1 } }, data: { stock: { decrement: 1 } } })).count : 1; if (!held) fail(409, 'OUT_OF_STOCK', 'Mẫu vừa hết hàng.');
    const a = await tx.appointment.create({ data: { code: 'TMP', userId: uid, customerName: name, phone, notes, serviceCode: service, serviceName: SERVICES[service].name, durationMinutes: SERVICES[service].duration, appointmentDate: start, endAt: end, productId: q.source.productId, sourceOrderId: q.source.sourceOrderId, sourceOrderItemId: q.source.sourceOrderItemId, customOrderId: q.source.customOrderId, shape: q.source.shape as NailShape | undefined, length: q.source.length as NailLength | undefined, itemNameSnapshot: q.source.itemNameSnapshot, itemPrice: q.itemPrice, serviceFee: q.serviceFee, counterItemAmount: q.counterItemAmount, counterDue: q.counterDue, stockState: service === 'CATALOG' ? 'HELD' : 'NONE', idempotencyKey: key, requestHash } });
    await tx.appointment.update({ where: { id: a.id }, data: { code: codeOf(a.id) } });
    const starts = slotsFor(start, SERVICES[service].duration);
    // Older cancelled appointments may still hold the unique slot key.
    await tx.appointmentSlot.deleteMany({
      where: { resourceId: RESOURCE, slotStart: { in: starts }, appointment: { status: { in: ['CANCELLED', 'REJECTED', 'NO_SHOW'] } } },
    });
    try {
      await tx.appointmentSlot.createMany({
        data: starts.map(slotStart => ({ resourceId: RESOURCE, slotStart, appointmentId: a.id })),
      });
    } catch (error) {
      // Throwing also rolls back the stock reservation in this transaction.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        fail(409, 'SLOT_TAKEN', 'Khung giờ vừa có người đặt. Hãy chọn giờ khác.');
      }
      throw error;
    }
    await tx.appointmentHistory.create({ data: { appointmentId: a.id, actorId: uid, toStatus: 'PENDING', action: 'CREATE', newStart: start } }); return tx.appointment.findUniqueOrThrow({ where: { id: a.id }, include });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }); sendResponse(res, 201, true, 'Đã gửi yêu cầu đặt lịch.', summary(result));
} catch (e) { next(e); } };
export async function availability(req: Request, res: Response, next: NextFunction) {
  try {
    const service = serviceOf(req.query.serviceCode);
    const { duration } = SERVICES[service];
    const { start } = dateParts(req.query.from ?? localDate(new Date()), '00:00');
    const offset = validateDay(start);
    const days = Math.min(7, MAX_DAYS - offset + 1, Math.max(1, Math.floor(Number(req.query.days) || 7)));
    const until = new Date(start.getTime() + days * 86400000);
    const busy = await prisma.appointmentSlot.findMany({
      where: {
        resourceId: RESOURCE, slotStart: { gte: start, lt: until },
        appointment: { status: { in: usedStatuses } },
      },
      select: { slotStart: true },
    });
    const reserved = new Set(busy.map(row => row.slotStart.getTime()));
    const now = Date.now();
    const data = Array.from({ length: days }, (_, index) => {
      const day = start.getTime() + index * 86400000;
      const slots = [];
      for (let min = OPEN_MINUTE; min + duration <= CLOSE_MINUTE; min += SLOT_MINUTES) {
        const time = [Math.floor(min / 60), min % 60].map(n => String(n).padStart(2, '0')).join(':');
        const slot = new Date(day + min * 60000);
        const available = slot.getTime() > now && slotsFor(slot, duration).every(s => !reserved.has(s.getTime()));
        slots.push({ time, startAt: slot.toISOString(), available });
      }
      return { date: localDate(new Date(day)), slots };
    });
    return sendResponse(res, 200, true, 'Lịch trống', data);
  } catch (error) { next(error); }
}
export const listMyAppointments = async (req: Request, res: Response, next: NextFunction) => { try { const uid = requireUser(req); const rows = await prisma.appointment.findMany({ where: { userId: uid }, orderBy: { appointmentDate: 'desc' }, include }); sendResponse(res, 200, true, 'Lịch hẹn của tôi', rows.map(summary)); } catch (e) { next(e); } };
export const getMyAppointment = async (req: Request, res: Response, next: NextFunction) => { try { const uid = requireUser(req); const row = await prisma.appointment.findFirst({ where: { id: Number(req.params.id), userId: uid }, include }); if (!row) fail(404, 'NOT_FOUND', 'Không tìm thấy lịch hẹn.'); sendResponse(res, 200, true, 'Chi tiết lịch hẹn', summary(row)); } catch (e) { next(e); } };
export const cancelAppointment = async (req: Request, res: Response, next: NextFunction) => { try { const uid = requireUser(req); const reason = text(req.body.reason ?? '', 200, 'Lý do', true); const result = await prisma.$transaction(async tx => { const a: any = await tx.appointment.findFirst({ where: { id: Number(req.params.id), userId: uid } }); if (!a) fail(404, 'NOT_FOUND', 'Không tìm thấy lịch hẹn.'); if (!['PENDING', 'CONFIRMED'].includes(a.status) || a.appointmentDate <= new Date()) fail(409, 'INVALID_TRANSITION', 'Lịch không còn được hủy.'); const updated = await tx.appointment.updateMany({ where: { id: a.id, version: a.version, status: a.status }, data: { status: 'CANCELLED', version: { increment: 1 } } }); if (!updated.count) fail(409, 'STALE_VERSION', 'Lịch vừa thay đổi.'); if (a.stockState === 'HELD' && a.productId) await tx.product.update({ where: { id: a.productId }, data: { stock: { increment: 1 } } }); await tx.appointmentHistory.create({ data: { appointmentId: a.id, actorId: uid, fromStatus: a.status, toStatus: 'CANCELLED', action: 'CANCEL', reason } }); return tx.appointment.findUniqueOrThrow({ where: { id: a.id }, include }); }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }); sendResponse(res, 200, true, 'Đã hủy lịch.', summary(result)); } catch (e) { next(e); } };
export const appointmentError = (err: any, _req: Request, res: Response, next: NextFunction) => { if (err instanceof AppointmentError) return sendResponse(res, err.status, false, err.message, null, err.code); next(err); };
