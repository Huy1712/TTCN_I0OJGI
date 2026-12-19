import { EmailType, Prisma } from '@prisma/client';
import nodemailer from 'nodemailer';
import { prisma } from './config/db';

function transport() {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM } = process.env;
  if (!SMTP_HOST || !SMTP_FROM) return null;
  const port = Number(SMTP_PORT || 587);
  return { from: SMTP_FROM, client: nodemailer.createTransport({
    host: SMTP_HOST, port, secure: port === 465, requireTLS: port !== 465,
    auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASS } : undefined,
    connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000,
  }) };
}

export function isEmailTransportConfigured(): boolean {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_FROM);
}

export async function sendPasswordResetEmail(toEmail: string, code: string): Promise<void> {
  const smtp = transport();
  if (!smtp) throw new Error('SMTP chưa được cấu hình.');

  await smtp.client.sendMail({
    from: smtp.from,
    to: toEmail,
    subject: 'Mã xác minh đặt lại mật khẩu Nail Atelier',
    text: `Mã xác minh đặt lại mật khẩu Nail Atelier của bạn là: ${code}\n\nMã có hiệu lực trong 10 phút và chỉ dùng một lần. Nếu bạn không yêu cầu thao tác này, hãy bỏ qua email.`,
  });
}

export async function deliverEmail(id: number) {
  const row = await prisma.emailLog.findUnique({ where: { id } });
  if (!row || row.status === 'SENT') return;
  const attempt = await prisma.emailLog.updateMany({ where: { id, attempts: row.attempts, OR: [{ status: 'FAILED' }, { status: 'PENDING', attempts: 0 }] },
    data: { status: 'PENDING', attempts: { increment: 1 }, lastError: null } });
  if (!attempt.count) return;
  let delivered = false;
  let lastError: string | null = null;
  try {
    const smtp = transport();
    if (!smtp) lastError = 'SMTP chưa được cấu hình.';
    else {
      await smtp.client.sendMail({ from: smtp.from, to: row.toEmail, subject: row.subject,
        text: `${row.subject}\n\nBạn có thể đăng nhập Nail Atelier để xem chi tiết.` });
      delivered = true;
    }
  } catch {
    lastError = 'Máy chủ SMTP chưa gửi được thư.';
  }
  await prisma.emailLog.update({ where: { id }, data: { status: delivered ? 'SENT' : 'FAILED', sentAt: delivered ? new Date() : null, lastError } });
}

export function notify(type: EmailType, toEmail: string, subject: string, refs: Pick<Prisma.EmailLogUncheckedCreateInput, 'userId' | 'orderId' | 'customOrderId'> = {}) {
  void prisma.emailLog.create({ data: { type, toEmail, subject, ...refs } })
    .then(record => deliverEmail(record.id)).catch(() => console.error('Không ghi được nhật ký thông báo email.'));
}
