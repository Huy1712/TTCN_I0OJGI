import { Prisma } from '@prisma/client';
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { Request, Response, NextFunction, Router } from 'express';
import { prisma } from './config/db';
import { sendResponse } from './utils/response';
import { notify } from './email';

const gateway = 'https://test-payment.momo.vn';
const config = () => {
  const { MOMO_PARTNER_CODE, MOMO_ACCESS_KEY, MOMO_SECRET_KEY, MOMO_IPN_URL, MOMO_REDIRECT_URL } = process.env;
  if (!MOMO_PARTNER_CODE || !MOMO_ACCESS_KEY || !MOMO_SECRET_KEY || !MOMO_IPN_URL || !MOMO_REDIRECT_URL) return null;
  try {
    if (new URL(MOMO_IPN_URL).protocol !== 'https:' || !['https:', 'http:'].includes(new URL(MOMO_REDIRECT_URL).protocol)) return null;
  } catch { return null; }
  return { partnerCode: MOMO_PARTNER_CODE, accessKey: MOMO_ACCESS_KEY, secret: MOMO_SECRET_KEY, ipnUrl: MOMO_IPN_URL, redirectUrl: MOMO_REDIRECT_URL };
};
export const momoEnabled = () => Boolean(config());
const digest = (key: string, payload: Record<string, unknown>, fields: string[]) =>
  createHmac('sha256', key).update(fields.map(k => `${k}=${payload[k]}`).join('&')).digest();
const creationFields = ['accessKey', 'amount', 'extraData', 'ipnUrl', 'orderId', 'orderInfo', 'partnerCode', 'redirectUrl', 'requestId', 'requestType'];
const callbackFields = ['accessKey', 'amount', 'extraData', 'message', 'orderId', 'orderInfo', 'orderType', 'partnerCode', 'payType', 'requestId', 'responseTime', 'resultCode', 'transId'];
const run = (handler: (req: Request, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) => {
  void handler(req, res).catch(next);
};
export const momoRoutes = Router();
momoRoutes.get('/configuration', (_req, res) => sendResponse(res, 200, true, 'Cấu hình thanh toán', { enabled: momoEnabled() }));
// Chỉ cho thử lại khi có kết quả cuối của lần thanh toán cũ.
const failures = new Set([98, 1001, 1002, 1003, 1004, 1005, 1006, 1007, 1017, 1026, 4001, 4002, 4100]);
export function finalMomoFailure(p: { status: string; momoResultCode: number | null }) {
  return p.status === 'FAILED' && failures.has(p.momoResultCode ?? -1);
}
const queryFields = ['accessKey', 'orderId', 'partnerCode', 'requestId'];
const sessionId = (req: Request) =>
  Number((req.session as typeof req.session & { userId?: number })?.userId);
const validId = (n: unknown): n is number =>
  typeof n === 'number' && Number.isInteger(n) && n > 0 && n <= 2147483647;
const validTrans = (v: unknown) =>
  (typeof v === 'string' || Number.isSafeInteger(v)) && /^[1-9]\d{0,23}$/.test(String(v));
const paymentInfo = {
  id: true, status: true, amount: true, momoOrderId: true, momoRequestId: true, momoResultCode: true,
  order: { select: { id: true, userId: true, contactEmail: true, orderCode: true, status: true } }
} as const;

type Attempt = Prisma.PaymentGetPayload<{ select: typeof paymentInfo }>;
const pending = 'Chưa có kết quả cuối. Đừng đặt đơn mới. Hãy kiểm tra lại MoMo sau.';
const success = 'MoMo đã xác nhận thanh toán.';
const failed = 'Lần thanh toán đã thất bại hoặc hết hạn. Có thể thanh toán lại trên đơn này hoặc để Admin hủy đơn.';

// IPN và truy vấn dùng chung một phép ghi có điều kiện, không ghi đè lần mới.
async function settle(p: Attempt, code: number, transId: unknown) {
  if (p.status === 'PAID') return success;
  if (finalMomoFailure(p)) return failed;
  if (!Number.isSafeInteger(code) || (code !== 0 && !failures.has(code))) return pending;
  if (code === 0 && !validTrans(transId)) return pending;
  const paid = code === 0;
  const updated = await prisma.payment.updateMany({
    where: {
      id: p.id, method: 'MOMO', status: p.status, momoOrderId: p.momoOrderId,
      momoRequestId: p.momoRequestId, momoResultCode: p.momoResultCode,
      order: { status: 'PENDING', payments: { none: { status: 'PAID' } } }
    },
    data: {
      status: paid ? 'PAID' : 'FAILED', momoResultCode: code, payUrl: null,
      momoTransId: paid ? String(transId) : null, paidAt: paid ? new Date() : null,
      failureReason: paid ? null : 'MoMo ' + code
    }
  });
  if (!updated.count) return 'Giao dịch vừa thay đổi. Vui lòng xem lại trạng thái đơn.';
  notify('PAYMENT_RESULT', p.order.contactEmail,
    'MoMo đơn ' + p.order.orderCode + (paid ? ' đã thanh toán' : ' chưa thành công'),
    { userId: p.order.userId, orderId: p.order.id });
  return paid ? success : failed;
}

momoRoutes.post('/query', run(async (req, res) => {
  const userId = sessionId(req);
  if (!validId(userId)) return sendResponse(res, 401, false, 'Vui lòng đăng nhập.');
  if (req.get('X-Atelier-Upload') !== '1') return sendResponse(res, 403, false, 'Yêu cầu không hợp lệ.');
  const orderId = req.body?.orderId;
  if (!validId(orderId)) return sendResponse(res, 400, false, 'Mã đơn không hợp lệ.');
  const actor = await prisma.user.findUnique({ where: { id: userId }, select: { isActive: true, role: true } });
  if (!actor?.isActive) return sendResponse(res, 403, false, 'Tài khoản không hoạt động.');
  const p = await prisma.payment.findFirst({
    where: { orderId, method: 'MOMO', ...(actor.role === 'ADMIN' ? {} : { order: { userId } }) },
    orderBy: { id: 'desc' }, select: paymentInfo
  });
  if (!p) return sendResponse(res, 404, false, 'Không tìm thấy giao dịch.');
  const reply = (message: string) => sendResponse(res, 200, true, message, { message });
  if (p.status === 'PAID') return reply(success);
  if (p.order.status !== 'PENDING' || !['PENDING', 'FAILED'].includes(p.status))
    return reply('Đơn không còn chờ thanh toán.');
  if (finalMomoFailure(p)) return reply(failed);
  if (!p.momoOrderId || !p.momoRequestId)
    return reply(!p.momoOrderId && !p.momoRequestId && p.status === 'PENDING'
      ? 'Chưa gửi giao dịch. Khách có thể mở MoMo.' : 'Thiếu mã đối soát. Liên hệ quản trị viên.');
  const conf = config();
  if (!conf) return sendResponse(res, 503, false, 'MoMo Sandbox chưa được cấu hình.');
  const body = { partnerCode: conf.partnerCode, requestId: randomUUID(), orderId: p.momoOrderId, lang: 'vi' };
  const signature = digest(conf.secret, { ...body, accessKey: conf.accessKey }, queryFields).toString('hex');
  let result;
  try {
    const response = await fetch(gateway + '/v2/gateway/api/query', {
      method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(35000), body: JSON.stringify({ ...body, signature })
    });
    if (!response.ok) return reply(pending);
    result = await response.json();
  } catch { return reply(pending); }
  if (!result || result.partnerCode !== body.partnerCode || result.orderId !== body.orderId ||
      result.requestId !== body.requestId || !Number.isSafeInteger(result.amount) ||
      !p.amount.equals(result.amount) || !Number.isSafeInteger(result.resultCode)) return reply(pending);
  if (result.resultCode === 42) return reply('Chưa tìm thấy mã trên MoMo. Kiểm tra lại và đối soát với MoMo nếu kéo dài.');
  return reply(await settle(p, result.resultCode, result.transId));
}));

// Giữ chỗ trước khi gọi mạng. Mỗi lần thử lại có một Payment riêng nhưng giữ nguyên Order.
async function reserve(orderId: number, userId: number) {
  return prisma.$transaction(async tx => {
    const order = await tx.order.findFirst({
      where: { id: orderId, userId, status: 'PENDING', user: { isActive: true } },
      include: { payments: { orderBy: { id: 'desc' } } }
    });
    const old = order?.payments[0];
    if (!order || !old || old.method !== 'MOMO' || !old.amount.equals(order.totalAmount) ||
        order.payments.slice(1).some(x => x.method !== 'MOMO' || !finalMomoFailure(x)))
      return { error: 'Đơn không còn đủ điều kiện thanh toán.' } as const;
    if (old.status === 'PENDING' && (old.momoRequestId || old.momoOrderId)) {
      if (old.payUrl && old.momoRequestId && old.momoOrderId &&
          old.payUrl.startsWith(gateway + '/')) return { url: old.payUrl } as const;
      return { error: 'Hãy bấm Kiểm tra MoMo trong Tài khoản trước khi thử lại.' } as const;
    }
    if (old.status !== 'PENDING' && !finalMomoFailure(old))
      return { error: 'Hãy kiểm tra kết quả giao dịch cũ trước.' } as const;
    // Cùng ghi lên Order để hai lượt bấm hoặc thao tác hủy đồng thời không cùng thành công.
    await tx.order.update({ where: { id: orderId }, data: { updatedAt: new Date() } });
    const ids = { momoOrderId: 'NA-' + randomUUID(), momoRequestId: randomUUID() };
    const attempt = old.status === 'PENDING'
      ? await tx.payment.update({
          where: { id: old.id, status: 'PENDING', AND: [{ momoRequestId: null, momoOrderId: null }] },
          data: { ...ids, payUrl: null }, select: paymentInfo
        })
      : await tx.payment.create({
          data: { orderId, amount: old.amount, method: 'MOMO', status: 'PENDING', ...ids },
          select: paymentInfo
        });
    return { attempt, ids } as const;
  }, { isolationLevel: 'Serializable' });
}

momoRoutes.post('/create', run(async (req, res) => {
  const userId = sessionId(req);
  if (!validId(userId)) return sendResponse(res, 401, false, 'Vui lòng đăng nhập.');
  if (req.get('X-Atelier-Upload') !== '1') return sendResponse(res, 403, false, 'Yêu cầu không hợp lệ.');
  const orderId = req.body?.orderId;
  if (!validId(orderId)) return sendResponse(res, 400, false, 'Mã đơn không hợp lệ.');
  const conf = config();
  if (!conf) return sendResponse(res, 503, false, 'MoMo Sandbox chưa được cấu hình.');
  let claim;
  try { claim = await reserve(orderId, userId); }
  catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && ['P2002', 'P2025', 'P2034'].includes(e.code))
      return sendResponse(res, 409, false, 'Đơn vừa thay đổi. Hãy kiểm tra lại MoMo.');
    throw e;
  }
  if (claim.error) return sendResponse(res, 409, false, claim.error);
  if (claim.url) return sendResponse(res, 200, true, 'MoMo Sandbox', { payUrl: claim.url });
  if (!claim.attempt) return sendResponse(res, 409, false, pending);
  const p = claim.attempt;
  const { partnerCode, accessKey, secret, ipnUrl, redirectUrl } = conf;
  const body = {
    partnerCode, orderId: claim.ids.momoOrderId, requestId: claim.ids.momoRequestId,
    amount: Number(p.amount), orderInfo: 'Nail Atelier ' + p.order.orderCode,
    redirectUrl, ipnUrl, extraData: '', requestType: 'captureWallet', lang: 'vi', autoCapture: true
  };
  const signature = digest(secret, { ...body, accessKey }, creationFields).toString('hex');
  let result;
  try {
    const response = await fetch(gateway + '/v2/gateway/api/create', {
      method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(35000), body: JSON.stringify({ ...body, signature })
    });
    if (response.ok) result = await response.json();
  } catch { /* Chưa biết kết quả, giữ mã để đối soát. */ }
  if (result && result.partnerCode === partnerCode && result.orderId === body.orderId &&
      result.requestId === body.requestId && result.amount === body.amount && failures.has(result.resultCode)) {
    const message = await settle(p, result.resultCode, result.transId);
    return sendResponse(res, 409, false, message);
  }
  if (!result || result.partnerCode !== partnerCode || result.orderId !== body.orderId ||
      result.requestId !== body.requestId || result.amount !== body.amount ||
      result.resultCode !== 0 || typeof result.payUrl !== 'string' || !result.payUrl.startsWith(gateway + '/'))
    return sendResponse(res, 502, false, 'Đơn đã lưu. Vào Tài khoản và bấm Kiểm tra MoMo. Đừng tạo lại đơn.');
  const saved = await prisma.payment.updateMany({
    where: { id: p.id, ...claim.ids, status: 'PENDING', order: { status: 'PENDING' } },
    data: { payUrl: result.payUrl }
  });
  if (!saved.count) return sendResponse(res, 409, false, 'Giao dịch vừa thay đổi. Hãy tải lại đơn.');
  return sendResponse(res, 200, true, 'MoMo Sandbox', { payUrl: result.payUrl });
}));

momoRoutes.post('/ipn', run(async (req, res) => {
  const conf = config();
  if (!conf) return res.sendStatus(503);
  const p = req.body;
  if (!p || p.partnerCode !== conf.partnerCode || typeof p.signature !== 'string' || !/^[a-f0-9]{64}$/i.test(p.signature) ||
      !callbackFields.filter(f => f !== 'accessKey').every(f => typeof p[f] === 'string' || Number.isSafeInteger(p[f])) ||
      !Number.isSafeInteger(p.amount) || !Number.isSafeInteger(p.resultCode) ||
      typeof p.orderId !== 'string' || typeof p.requestId !== 'string' ||
      p.orderId.length > 64 || p.requestId.length > 64 || (p.resultCode === 0 && !/^\d{1,24}$/.test(String(p.transId)))) return res.sendStatus(400);
  if (!timingSafeEqual(digest(conf.secret, { ...p, accessKey: conf.accessKey }, callbackFields), Buffer.from(p.signature, 'hex'))) return res.sendStatus(401);
  const payment = await prisma.payment.findFirst({ where: { momoOrderId: p.orderId, momoRequestId: p.requestId, method: 'MOMO' },
    select: paymentInfo });
  if (!payment || !payment.amount.equals(p.amount) || (p.resultCode === 0 && !validTrans(p.transId)))
    return res.sendStatus(400);
  if (['PENDING', 'FAILED'].includes(payment.status) && payment.order.status === 'PENDING')
    await settle(payment, p.resultCode, p.transId);
  return res.sendStatus(204);
}));
