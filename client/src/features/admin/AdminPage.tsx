import { orderApi } from "../cart/orderApi";
import React, { FormEvent, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { formatVnd } from "../../config/brand";
import { apiClient } from "../../lib/apiClient";
import { useAuth } from "../auth/AuthProvider";
import { catalogChanged, Collection, Product } from "../catalog/catalogApi";
import "./admin.css";
import { AppointmentsAdminPanel } from './AppointmentsAdminPanel';

const guard = { headers: { "X-Atelier-Admin": "1" } };
const tabs = [["dashboard", "Tổng quan"], ["orders", "Đơn hàng"], ["payments", "Thanh toán"], ["appointments", "Lịch hẹn"],
["custom-design-requests", "Thiết kế riêng"], ["products", "Sản phẩm"], ["promotions", "Khuyến mãi"],
["users", "Khách hàng"], ["email-logs", "Nhật ký email"]] as const;
type Tab = typeof tabs[number][0];
const shapes = ["ALMOND", "COFFIN", "SQUARE", "STILETTO", "ROUND", "OVAL", "SHORT_OVAL"];
const lengths = ["SHORT", "MEDIUM", "LONG", "EXTRA_LONG"];
const statuses: Record<string, string> = {
  ACTIVE: "Đang bán", DRAFT: "Nháp", HIDDEN: "Đã ẩn", ARCHIVED: "Lưu trữ",
  PENDING: "Đang chờ", CONFIRMED: "Đã xác nhận", PROCESSING: "Đang xử lý", SHIPPING: "Đang giao", COMPLETED: "Hoàn tất",
  DELIVERY_FAILED: "Giao thất bại",
  PAID: "Đã thanh toán", FAILED: "Thất bại", AWAITING_VERIFICATION: "Chờ đối soát", CANCELLED: "Đã hủy",
  SUBMITTED: "Mới gửi", QUOTED: "Đã báo giá", NEED_INFO: "Cần bổ sung", REJECTED: "Từ chối",
  COD: "COD", BANK_TRANSFER: "Chuyển khoản", MOMO: "MoMo", SENT: "Đã gửi"
};
const methodLabel = (method:string,code?:string) => method!=="MOMO"?state(method):code?.startsWith("D-")?"MoMo · Mô phỏng":code?.startsWith("S-")?"MoMo Sandbox":"MoMo · Đơn cũ";
function SalesOverview({ m }: { m: Metrics; refresh?: () => void; loading?: boolean }) {
  const revenue = m.sales?.combined?.paid;
  const amount = Number.isSafeInteger(revenue) && revenue >= 0 ? formatVnd(revenue) : "—";
  const cards = [
    ["Tổng số đơn", m.orders],
    ["Đơn chờ xử lý", m.pending],
    ["Doanh thu hợp lệ", amount],
    ["Biên lai chờ xác minh", m.receipts],
    ["Yêu cầu cần xử lý", m.custom],
  ] as const;

  return <>
    <div className="na-kpis">
      {cards.map(([label, value]) => (
        <div key={label} className="na-card"
          title={label === "Doanh thu hợp lệ" ? "Tổng đã thanh toán, kể cả đơn đang giao. Có giao dịch MoMo mô phỏng và Sandbox." : undefined}>
          <small>{label}</small>
          <strong>{value}</strong>
        </div>
      ))}
    </div>
    {amount === "—" && <p role="alert">Chưa nhận được tổng doanh thu từ máy chủ.</p>}
    {m.sales?.reviewCount > 0 && <p className="na-error" role="status">
      {m.sales.reviewCount} đơn cần đối soát đã được loại khỏi tổng. Kiểm tra mã {m.sales.reviewExample}.
    </p>}
  </>;
}
const state = (key: string) => statuses[key] || key;
const nextStatus: Record<string, string> = { PENDING: "CONFIRMED", CONFIRMED: "PROCESSING", PROCESSING: "SHIPPING", SHIPPING: "COMPLETED" };
const table = (head: string[], rows: React.ReactNode[][]) => <div className="na-table"><table>
  <thead><tr>{head.map(h => <th key={h}>{h}</th>)}</tr></thead>
  <tbody>{rows.length ? rows.map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j}>{v ?? "—"}</td>)}</tr>) :
    <tr><td colSpan={head.length}>Chưa có dữ liệu.</td></tr>}</tbody>
</table></div>;
type ImageChoice = { id: number; src: string } | { file: File; src: string };
const empty = () => ({
  name: "", description: "", price: "", stock: "0", status: "DRAFT", collectionId: "",
  isFeatured: false, shapeOptions: ["ALMOND"], lengthOptions: ["MEDIUM"]
});
type Row = {
  id: number; status: string; orderCode: string; user?: { fullName: string; email: string }; order?: { orderCode: string };
  payments?: { method: string; status: string }[]; totalAmount: string; amount: string; method: string;
  transferReference?: string; hasReceipt?: boolean; customerName: string; title: string; quotedPrice?: string;
  customNotes?: string | null;
  budgetMax?: string | number | null;
  messages?: { id: number; body: string; sender: { role: string } }[];
  images?: { id: number }[];
  code: string; discountValue: string; discountType: string; usedCount: number; usageLimit: number;
  fullName: string; email: string; role: string; isActive: boolean; lockedReason: string;
  toEmail: string; subject: string; attempts: number; lastError: string;
};
type SalesLine = { paid: number; completed: number; awaiting: number; paidCount: number; completedCount: number };
type Metrics = { orders: number; pending: number; revenue: number; completedRevenue: number; demoRevenue: number; sandboxRevenue: number; totalForDemo: number; receipts: number; custom: number;
  sales: { store: SalesLine; simulation: SalesLine; combined: SalesLine; reviewCount: number; reviewExample: string | null;
    channels: Record<"cod" | "bank" | "demo" | "sandbox", SalesLine> } };

export const AdminPage: React.FC = () => {
  const { status, isAdmin } = useAuth();
  const [tab, setTab] = useState<Tab>("dashboard");
  const [products, setProducts] = useState<Product[]>([]);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [orderId, setOrderId] = useState<number | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [form, setForm] = useState(empty);
  const [editing, setEditing] = useState<number | null>(null);
  const [images, setImages] = useState<ImageChoice[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refresh, reload] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    if (!isAdmin) return;
    const c = new AbortController();
    const opts = { signal: c.signal };
    setLoading(true);
    setError("");
    const load = async () => {
      if (tab === "products") {
        const [p, co] = await Promise.all([apiClient.get<Product[]>("/admin/products", opts), apiClient.get<Collection[]>("/admin/collections", opts)]);
        if (!c.signal.aborted) { setProducts(p.data); setCollections(co.data); }
      } else if (tab === "appointments") {
        if (!c.signal.aborted) setRows([]);
      } else if (tab === "dashboard") {
        const result = await apiClient.get<Metrics>("/admin/dashboard", { ...opts, cache: "no-store" });
        if (!c.signal.aborted) setMetrics(result.data);
      } else {
        const result = await apiClient.get<Row[]>(`/admin/${tab}`, opts);
        if (!c.signal.aborted) setRows(result.data);
      }
    };
    void load().catch(e => { if (!c.signal.aborted) setError(e.message); })
      .finally(() => { if (!c.signal.aborted) setLoading(false); });
    return () => c.abort();
  }, [tab, refresh, isAdmin]);
  const change = <K extends keyof ReturnType<typeof empty>>(key: K, value: ReturnType<typeof empty>[K]) => setForm(f => ({ ...f, [key]: value }));
  const reset = () => { setEditing(null); setImages([]); setForm(empty()); };
  const mutate = async (fn: () => Promise<unknown>, message: string, sync = false) => {
    setBusy(true); setError(""); setNotice("");
    try {
      await fn();
      setNotice(message); reload(n => n + 1);
      if (sync) {
        window.dispatchEvent(new Event(catalogChanged));
        try { localStorage.setItem(catalogChanged, String(Date.now())); } catch { /* optional cross-tab refresh */ }
      }
    } catch (e) { setError(e instanceof Error ? e.message : "Không lưu được dữ liệu."); }
    finally { setBusy(false); }
  };
  const checkMomo = async (row: Row) => {
    setBusy(true); setError(""); setNotice("Đang kiểm tra MoMo…");
    try {
      setNotice(row.orderCode + " · " + await orderApi.checkMomo(row.id));
      reload(n => n + 1);
    } catch (err) {
      setNotice(""); setError(err instanceof Error ? err.message : "Chưa kiểm tra được MoMo.");
    } finally { setBusy(false); }
  };
  const save = (event: FormEvent) => {
    event.preventDefault();
    const payload = new FormData();
    let i = 0;
    const imageOrder = images.map(image => {
      if ("id" in image) return image.id;
      payload.append("images", image.file);
      return `new:${i++}`;
    });
    payload.append("product", JSON.stringify({
      ...form, price: Number(form.price), stock: Number(form.stock),
      collectionId: form.collectionId ? Number(form.collectionId) : null, imageOrder
    }));
    void mutate(async () => {
      if (editing === null) await apiClient.post("/admin/products", payload, guard);
      else await apiClient.patch(`/admin/products/${editing}`, payload, guard);
      reset();
    }, "Đã lưu sản phẩm.", true);
  };
  const edit = (p: Product) => {
    setEditing(p.id);
    setForm({
      name: p.name, description: p.description ?? "", price: String(p.price), stock: String(p.stock), status: p.status,
      collectionId: String(p.collections[0]?.collection.id ?? ""), isFeatured: p.isFeatured, shapeOptions: p.shapeOptions, lengthOptions: p.lengthOptions
    });
    setImages(p.images.map(i => ({ id: i.id, src: i.imageUrl })));
    document.getElementById("na-product-form")?.scrollIntoView({ block: "start", behavior: "smooth" });
  };
  const pickFiles = async (files: File[]) => {
    if (images.length + files.length > 5 || files.some(f => !["image/jpeg", "image/png", "image/webp"].includes(f.type) || f.size > 5 * 1024 * 1024)) {
      setError("Tối đa 5 ảnh JPG, PNG hoặc WebP, mỗi ảnh không quá 5 MB."); return;
    }
    try {
      const previews = await Promise.all(files.map(file => new Promise<ImageChoice>((res, rej) => {
        const reader = new FileReader();
        reader.onload = () => res({ file, src: String(reader.result) });
        reader.onerror = rej;
        reader.readAsDataURL(file);
      })));
      setImages(items => [...items, ...previews].slice(0, 5));
      setError("");
    } catch { setError("Không đọc được ảnh."); }
  };
  const patch = (path: string, body: unknown) => void mutate(() => apiClient.patch(`/admin/${path}`, body, guard), "Đã cập nhật.");
  if (status === "loading") return <p className="na-admin">Đang kiểm tra phiên đăng nhập…</p>;
  if (!isAdmin) return <section className="na-admin"><h1>Khu vực quản trị</h1><p>Vui lòng đăng nhập bằng tài khoản quản trị.</p><Link to="/login">Đăng nhập</Link></section>;
  return <section className="na-admin">
    <header><small>NAIL ATELIER / QUẢN TRỊ</small><h1>Tổng quan vận hành Nail Atelier</h1><Link to="/">Về cửa hàng</Link></header>
    <nav aria-label="Phân hệ quản trị">{tabs.map(([key, label]) => <button key={key} disabled={busy} className={key === tab ? "na-selected" : ""} onClick={() => { setTab(key); setRows([]); setNotice(""); }}>{label}</button>)}</nav>
    <h2>{tabs.find(([key]) => key === tab)?.[1]}</h2>
    {loading && <p role="status">Đang tải dữ liệu…</p>}{error && <p role="alert" className="na-error">{error}</p>}{notice && <p role="status">{notice}</p>}
    {tab === "dashboard" && metrics && <SalesOverview m={metrics} />}
    {tab === "appointments" && <AppointmentsAdminPanel />}
    {tab === "products" && <>
      <form className="na-card" id="na-product-form" onSubmit={save}>
        <h3>{editing === null ? "Thêm sản phẩm mới" : "Sửa sản phẩm"}</h3>
        <fieldset disabled={busy || loading} className="na-fields">
          <label>Tên sản phẩm<input required minLength={3} maxLength={255} value={form.name} onChange={e => change("name", e.target.value)} /></label>
          <label>Bộ sưu tập<select value={form.collectionId} onChange={e => change("collectionId", e.target.value)}>
            <option value="">Không chọn</option>{collections.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select></label>
          <label>Giá (₫)<input required type="number" min={10000} step={1} value={form.price} onChange={e => change("price", e.target.value)} /></label>
          <label>Tồn kho<input required type="number" min={0} step={1} value={form.stock} onChange={e => change("stock", e.target.value)} /></label>
          <label>Trạng thái<select value={form.status} onChange={e => change("status", e.target.value)}>{["DRAFT", "ACTIVE", "HIDDEN", "ARCHIVED"].map(s => <option value={s} key={s}>{state(s)}</option>)}</select></label>
          <label>Dáng móng<select multiple required value={form.shapeOptions} onChange={e => change("shapeOptions", Array.from(e.target.selectedOptions, o => o.value))}>{shapes.map(s => <option key={s}>{s}</option>)}</select></label>
          <label>Độ dài<select multiple required value={form.lengthOptions} onChange={e => change("lengthOptions", Array.from(e.target.selectedOptions, o => o.value))}>{lengths.map(s => <option key={s}>{s}</option>)}</select></label>
          <label>Mô tả<textarea maxLength={5000} value={form.description} onChange={e => change("description", e.target.value)} /></label>
          <label className="na-check"><input type="checkbox" checked={form.isFeatured} onChange={e => change("isFeatured", e.target.checked)} /> Nổi bật</label>
          <label>Ảnh (JPG, PNG, WebP · tối đa 5 ảnh, 5 MB/ảnh)<input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={e => { void pickFiles(Array.from(e.target.files ?? [])); e.target.value = ""; }} /></label>
          <div className="na-images">{images.map((im, i) => <div key={i}><img src={im.src} alt={`Ảnh sản phẩm ${i + 1}`} />
            {i === 0 ? <small>Ảnh chính</small> : <button type="button" onClick={() => setImages(items => [items[i], ...items.filter((_, j) => i !== j)])}>Đặt làm ảnh chính</button>}
            <button type="button" onClick={() => setImages(items => items.filter((_, j) => i !== j))}>Gỡ ảnh</button>
          </div>)}</div>
          <div><button className="na-primary">{editing === null ? "Thêm sản phẩm" : "Lưu thay đổi"}</button> {editing !== null && <button type="button" onClick={reset}>Hủy sửa</button>}</div>
        </fieldset>
      </form>
      <button disabled={busy} onClick={() => { const name = prompt("Tên bộ sưu tập mới:"); if (name?.trim()) void mutate(() => apiClient.post("/admin/collections", { name }, guard), "Đã tạo bộ sưu tập.", true); }}>Tạo bộ sưu tập</button>
      {table(["Sản phẩm", "Bộ sưu tập", "Giá", "Tồn kho", "Trạng thái", "Thao tác"], products.map(p => [
        <div className="na-product">{p.images[0] && <img src={p.images[0].imageUrl} alt="" />}{p.name}</div>,
        p.collections.map(c => c.collection.name).join(", ") || "—", formatVnd(Number(p.price)), p.stock,
        p.status === "ACTIVE" && !p.stock ? "Hết hàng" : state(p.status),
        <><button disabled={busy} onClick={() => edit(p)}>Sửa</button> <button disabled={busy} onClick={() => {
          if (confirm(`Xóa vĩnh viễn “${p.name}”?`)) void mutate(async () => { await apiClient.delete(`/admin/products/${p.id}`, guard); if (editing === p.id) reset(); }, "Đã xóa sản phẩm.", true);
        }}>Xóa</button></>,
      ]))}
      <p>Sản phẩm đã có trong đơn hàng không thể xóa cứng. Hãy sửa trạng thái sang Lưu trữ.</p>
    </>}
    {tab === "orders" && orderId !== null && (
      <OrderDialog key={orderId} id={orderId} onClose={() => setOrderId(null)} />
    )}
    {tab === "orders" && table(["Mã đơn", "Khách hàng", "Phương thức", "Thanh toán", "Trạng thái", "Tổng tiền", "Thao tác"], rows.map(r => {
      const p = r.payments?.[0];
      return [<>{r.orderCode}<br />
        <button type="button" disabled={busy} onClick={() => setOrderId(r.id)}>
          Xem chi tiết đơn
        </button>
      </>, r.user?.fullName ?? r.user?.email, p && methodLabel(p.method,r.orderCode), p && state(p.status), state(r.status), formatVnd(Number(r.totalAmount)),
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", minWidth: 165 }}>
        {p?.method === "MOMO" && r.status === "PENDING" && ["PENDING", "FAILED"].includes(p.status) &&
          <button disabled={busy} onClick={() => void checkMomo(r)}>Kiểm tra MoMo</button>}
        {p?.method === "COD" && r.status === "SHIPPING" ? <>
          <button className="na-primary" disabled={busy} onClick={() => {
            if (confirm("Đã giao hàng và thu đủ " + formatVnd(Number(r.totalAmount)) + " cho " + r.orderCode + "?"))
              patch("orders/" + r.id + "/status", { status: "COMPLETED", codCollected: true });
          }}>Đã giao và đã thu tiền</button>
          <button disabled={busy} onClick={() => {
            const reason = prompt("Lý do giao thất bại cho " + r.orderCode)?.trim();
            if (reason) patch("orders/" + r.id + "/status", { status: "DELIVERY_FAILED", reason });
            else if (reason === "") setError("Cần nhập lý do giao thất bại.");
          }}>Giao thất bại</button>
        </> : nextStatus[r.status] && p && (p.method === "COD" || p.status === "PAID") &&
        <button disabled={busy} onClick={() => patch("orders/" + r.id + "/status", { status: nextStatus[r.status] })}>
          Chuyển sang {state(nextStatus[r.status])}
        </button>}
        {p?.method === "COD" && r.status === "DELIVERY_FAILED" &&
          <button disabled={busy} onClick={() => patch("orders/" + r.id + "/status", { status: "SHIPPING" })}>
            Giao lại
          </button>}
        {p && p.status !== "PAID" && (["PENDING", "CONFIRMED", "PROCESSING"].includes(r.status) ||
          (r.status === "DELIVERY_FAILED" && p.method === "COD")) &&
          <button disabled={busy} onClick={() => {
            const goodsReturned = r.status === "DELIVERY_FAILED";
            if (goodsReturned && !confirm("Kho đã nhận lại đủ hàng có thể bán của " + r.orderCode + "?")) return;
            const reason = prompt("Lý do hủy đơn " + r.orderCode)?.trim();
            if (reason) void mutate(() => apiClient.patch("/admin/orders/" + r.id + "/cancel",
              { reason, goodsReturned }, guard), "Đã hủy đơn và hoàn tồn kho.", true);
          }}>{r.status === "DELIVERY_FAILED" ? "Đã nhận hàng về kho và hủy đơn" : "Hủy đơn"}</button>}
      </div>];
    }))}
    {tab === "payments" && table(["Mã đơn", "Phương thức", "Số tiền", "Trạng thái", "Mã tham chiếu", "Đối soát"], rows.map(r => [
      r.order?.orderCode, methodLabel(r.method,r.order?.orderCode), formatVnd(Number(r.amount)), state(r.status), r.transferReference,
      r.method === "BANK_TRANSFER" && r.status === "AWAITING_VERIFICATION" && r.hasReceipt ? <>
        <a href={`/api/admin/payments/${r.id}/receipt`} target="_blank" rel="noreferrer">Xem ảnh</a>{" "}
        <button disabled={busy} onClick={() => { if (confirm("Xác nhận đã nhận tiền?")) patch(`payments/${r.id}/verify`, { approve: true }); }}>Xác nhận</button>{" "}
        <button disabled={busy} onClick={() => patch(`payments/${r.id}/verify`, { approve: false })}>Từ chối</button></> : "—",
    ]))}
    {tab === "custom-design-requests" && table([
      "Khách hàng",
      "Ý tưởng",
      "Ảnh tham khảo",
      "Ngân sách dự kiến",
      "Trạng thái",
      "Báo giá",
      "Thao tác"
    ], rows.map(r => [
      r.customerName,

      <div style={{ minWidth: 220, maxWidth: 340, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
        <strong>#{r.id} · {r.title}</strong>
        {r.customNotes && <p>{r.customNotes}</p>}
        {r.messages?.map(m => <p key={m.id}>
          <b>{m.sender.role === "ADMIN" ? "Atelier" : "Khách hàng"}</b> · {m.body}
        </p>)}
      </div>,
      <div style={{ maxWidth: 160, whiteSpace: "normal" }}>{r.images?.map((i, index) => <a style={{ marginRight: 8 }} key={i.id} href={`/api/admin/custom-images/${i.id}`} target="_blank" rel="noreferrer">Ảnh {index + 1}</a>)}</div>,
      <strong style={{ whiteSpace: "nowrap" }}>
        {r.budgetMax != null
          ? formatVnd(Number(r.budgetMax))
          : "Chưa cung cấp"}
      </strong>,

      state(r.status),

      r.quotedPrice
        ? formatVnd(Number(r.quotedPrice))
        : "—",
      ["SUBMITTED", "NEED_INFO"].includes(r.status) ? <>
        <button disabled={busy} onClick={() => { const price = prompt("Giá báo (VND):"); if (price) patch(`custom-design-requests/${r.id}`, { status: "QUOTED", quotedPrice: Number(price) }); }}>Báo giá</button>{" "}
        {(["NEED_INFO", "REJECTED"] as const).map(status => <button key={status} disabled={busy} onClick={() => { const note = prompt("Nội dung gửi khách:"); if (note) patch(`custom-design-requests/${r.id}`, { status, note }); }}>{state(status)}</button>)}</> : "—",
    ]))}
    {tab === "users" && table(["Khách hàng", "Email", "Vai trò", "Trạng thái", "Lý do khóa", "Thao tác"], rows.map(r => [
      r.fullName, r.email, r.role, r.isActive ? "Hoạt động" : "Đã khóa", r.lockedReason,
      r.role === "CUSTOMER" ? <button disabled={busy} onClick={() => {
        const reason = r.isActive ? prompt("Lý do khóa tài khoản:") : null;
        if (!r.isActive || reason?.trim()) patch(`users/${r.id}`, { isActive: !r.isActive, reason });
      }}>{r.isActive ? "Khóa" : "Mở khóa"}</button> : "—",
    ]))}
    {tab === "promotions" && <>
      <form className="na-card na-fields" onSubmit={e => {
        e.preventDefault(); const form = e.currentTarget; const f = new FormData(form);
        void mutate(async () => {
          await apiClient.post("/admin/promotions", {
            code: f.get("code"), discountType: f.get("type"),
            discountValue: Number(f.get("value")), maxDiscount: Number(f.get("max")), minOrderAmount: Number(f.get("min")), usageLimit: Number(f.get("limit"))
          }, guard);
          form.reset();
        }, "Đã tạo mã khuyến mãi.");
      }}>
        <label>Mã<input name="code" required minLength={4} maxLength={20} /></label>
        <label>Loại<select name="type"><option value="FIXED">Giảm tiền</option><option value="PERCENT">Giảm %</option></select></label>
        <label>Giá trị<input required name="value" type="number" min={1} /></label>
        <label>Giảm tối đa (cho mã %)<input name="max" type="number" min={0} /></label>
        <label>Đơn tối thiểu<input name="min" type="number" min={0} /></label>
        <label>Giới hạn lượt dùng<input required name="limit" type="number" min={1} defaultValue={50} /></label>
        <div><button className="na-primary" disabled={busy}>Tạo mã (30 ngày)</button></div>
      </form>
      {table(["Mã", "Giá trị", "Lượt dùng", "Trạng thái", "Thao tác"], rows.map(r => [
        r.code, r.discountType === "PERCENT" ? `${r.discountValue}%` : formatVnd(Number(r.discountValue)),
        `${r.usedCount} / ${r.usageLimit ?? "∞"}`, r.isActive ? "Đang bật" : "Đã tắt",
        <button disabled={busy} onClick={() => patch(`promotions/${r.id}`, { isActive: !r.isActive })}>{r.isActive ? "Tắt" : "Bật"}</button>,
      ]))}
    </>}
    {tab === "email-logs" && table(["Người nhận", "Sự kiện", "Trạng thái", "Số lần gửi", "Lỗi", "Thao tác"], rows.map(r => [
      r.toEmail, r.subject, state(r.status), r.attempts, r.lastError,
      r.status === "FAILED" ? <button disabled={busy} onClick={() => void mutate(async () => {
        const { data } = await apiClient.post<Row>(`/admin/email-logs/${r.id}/retry`, {}, guard);
        if (data.status !== "SENT") { reload(n => n + 1); throw new Error(data.lastError || "Gửi lại thất bại."); }
      }, "Đã gửi lại email.")}>Gửi lại</button> : "—",
    ]))}
  </section>;
};

type OrderDetail = {
  orderCode: string;
  status: string;
  totalAmount: string;
  recipientName: string;
  recipientPhone: string;
  shippingAddress: string;
  note: string | null;
  orderItems: {
    id: number;
    productName: string;
    shape: string;
    length: string;
    quantity: number;
  }[];
  customOrder: {
    id: number;
    title: string;
    nailShape: string;
    nailLength: string;
    nailSize: string | null;
  } | null;
};

function OrderDialog({ id, onClose }: { id: number; onClose: () => void }) {
  const dialog = React.useRef<HTMLDialogElement>(null);
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    if (!dialog.current?.open) dialog.current?.showModal();

    apiClient.get<OrderDetail>(`/admin/orders/${id}`, {
      signal: controller.signal
    }).then(({ data }) => {
      if (!controller.signal.aborted) setOrder(data);
    }).catch(() => {
      if (!controller.signal.aborted) {
        setError("Không tải được chi tiết đơn. Hãy đóng và mở lại.");
      }
    });

    return () => controller.abort();
  }, [id]);

  const custom = order?.customOrder;
  const label = (value: string) => value.replace(/_/g, " ");

  return (
    <dialog ref={dialog} className="na-order-dialog"
      aria-labelledby="na-order-title" onClose={onClose}>
      <div className="na-order-heading">
        <h2 id="na-order-title">Chi tiết đơn {order?.orderCode}</h2>
        <button type="button" onClick={() => dialog.current?.close()}>Đóng</button>
      </div>
      {error && <p role="alert" className="na-error">{error}</p>}
      {!order && !error && <p role="status">Đang tải chi tiết đơn…</p>}
      {order && <>
        <p>{state(order.status)} · Tổng tiền {formatVnd(Number(order.totalAmount))}</p>
        <section className="na-card">
          <h3>Thông tin giao hàng</h3>
          <p><b>Người nhận</b> · {order.recipientName}</p>
          <p><b>Điện thoại</b> · {order.recipientPhone}</p>
          <p><b>Địa chỉ</b> · {order.shippingAddress}</p>
          {order.note && <p><b>Ghi chú</b> · {order.note}</p>}
        </section>
        <h3>Sản phẩm trong đơn</h3>
        {order.orderItems.map(item => (
          <section className="na-card" key={item.id}>
            <strong>{item.productName} × {item.quantity} bộ</strong>
            <p>Dáng {label(item.shape)} · Độ dài {label(item.length)}</p>
          </section>
        ))}
        {custom && <section className="na-card">
          <strong>Thiết kế riêng #{custom.id} · {custom.title}</strong>
          <p>Dáng {label(custom.nailShape)} · Độ dài {label(custom.nailLength)}</p>
          {custom.nailSize && <p>Kích cỡ {custom.nailSize}</p>}
        </section>}
        {!custom && !order.orderItems.length &&
          <p role="alert" className="na-error">Thiếu dữ liệu sản phẩm. Hãy kiểm tra trước khi giao.</p>}
      </>}
    </dialog>
  );
}
