// Doanh thu vận hành tính từ đơn và giao dịch đã lưu, không có bộ đếm cộng dồn.
import { Prisma } from '@prisma/client';

type Group = 'cod' | 'bank' | 'demo' | 'sandbox' | 'review';
type Totals = { channel: Group; qty: bigint; paid: Prisma.Decimal; completed: Prisma.Decimal;
  delivered: bigint; example: string | null };
function vnd(x: unknown): number {
  const n = Number(x);
  if (!Number.isSafeInteger(n) || n < 0) throw new Error('Số liệu vượt giới hạn báo cáo VND.');
  return n;
}
const empty = () => ({ paid: 0, completed: 0, awaiting: 0, paidCount: 0, completedCount: 0 });
export async function revenueReport(tx: Prisma.TransactionClient) {
  // Thanh toán lại có thể tạo nhiều dòng payments. Mỗi order_id chỉ có một dòng trước khi tính tổng.
  // Dùng order_code đã lưu để xác định môi trường, không phụ thuộc vào MOMO_MODE đang bật.
  const rows = await tx.$queryRaw<Totals[]>`
    WITH attempts AS (
      SELECT order_id,
        SUM(CASE WHEN status = 'PAID' THEN 1 ELSE 0 END) AS successes,
        SUM(CASE WHEN status = 'REFUNDED' THEN 1 ELSE 0 END) AS refunds,
        MAX(CASE WHEN status = 'PAID' THEN amount ELSE NULL END) AS received,
        MAX(CASE WHEN status = 'PAID' THEN
          CASE WHEN method = 'COD' THEN 'cod'
               WHEN method = 'BANK_TRANSFER' THEN 'bank'
               WHEN method = 'MOMO' THEN 'momo' ELSE 'review' END
        ELSE NULL END) AS kind
      FROM payments WHERE status IN ('PAID','REFUNDED') GROUP BY order_id
    ), classified AS (
      SELECT o.order_code, o.status, o.total_amount,
        CASE
          WHEN o.status = 'CANCELLED' OR COALESCE(p.successes,0) <> 1 OR p.refunds > 0
            OR p.received <> o.total_amount OR o.total_amount < 0 THEN 'review'
          WHEN p.kind = 'momo' AND o.order_code LIKE 'D-%' THEN 'demo'
          WHEN p.kind = 'momo' AND o.order_code LIKE 'S-%' THEN 'sandbox'
          WHEN p.kind = 'momo' OR o.order_code LIKE 'D-%' OR o.order_code LIKE 'S-%' THEN 'review'
          WHEN p.kind = 'cod' AND o.status <> 'COMPLETED' THEN 'review'
          ELSE p.kind END AS channel
      FROM orders o LEFT JOIN attempts p ON p.order_id = o.id
      WHERE p.successes > 0 OR (o.status = 'COMPLETED' AND COALESCE(p.refunds,0) = 0)
    )
    SELECT channel, COUNT(*) AS qty, MIN(order_code) AS example,
      SUM(total_amount) AS paid,
      SUM(CASE WHEN status = 'COMPLETED' THEN total_amount ELSE 0 END) AS completed,
      COUNT(CASE WHEN status = 'COMPLETED' THEN 1 END) AS delivered
    FROM classified GROUP BY channel
  `;
  const channels = { cod: empty(), bank: empty(), demo: empty(), sandbox: empty() };
  let reviewCount = 0, reviewExample: string | null = null;
  for (const r of rows) {
    if (r.channel === 'review') {
      reviewCount = vnd(r.qty); reviewExample = r.example; continue;
    }
    const paid = vnd(r.paid), completed = vnd(r.completed);
    channels[r.channel] = { paid, completed, awaiting: vnd(paid - completed),
      paidCount: vnd(r.qty), completedCount: vnd(r.delivered) };
  }
  const total = (...parts: ReturnType<typeof empty>[]) => parts.reduce((a,b) => ({
    paid: vnd(a.paid+b.paid), completed: vnd(a.completed+b.completed),
    awaiting: vnd(a.awaiting+b.awaiting), paidCount: vnd(a.paidCount+b.paidCount),
    completedCount: vnd(a.completedCount+b.completedCount)
  }), empty());
  const store = total(channels.cod, channels.bank);
  const simulation = total(channels.demo, channels.sandbox);
  const combined = total(store, simulation);
  // Giữ nghĩa cũ của revenue cho client cũ (đã thu ngoài MoMo thử nghiệm).
  return { revenue: store.paid, completedRevenue: store.completed, demoRevenue: channels.demo.completed,
    sandboxRevenue: channels.sandbox.completed, totalForDemo: combined.completed,
    sales: { channels, store, simulation, combined, reviewCount, reviewExample } };
}
