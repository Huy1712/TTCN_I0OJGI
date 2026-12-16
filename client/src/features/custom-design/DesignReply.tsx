import { useState } from "react";

type Props = {
  request: {
    id: number;
    status: string;
    images: { id: number }[];
    messages: { id: number; body: string; sender: { role: string } }[];
  };
  send: (id: number, note: string, files: File[]) => Promise<void>;
};

export function DesignReply({ request, send }: Props) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const waiting = request.status === "NEED_INFO";

  return <div className="space-y-2 text-sm">
    {request.messages.length > 0 && <details>
      <summary>Trao đổi về yêu cầu #{request.id}</summary>
      {request.messages.map(m => <p key={m.id} style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
        <b>{m.sender.role === "ADMIN" ? "Atelier" : "Bạn"}</b> · {m.body}
      </p>)}
    </details>}
    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
      {request.images.map((img, i) => <a key={img.id} target="_blank" rel="noreferrer"
        href={`/api/custom-design-requests/images/${img.id}`}>Ảnh {i + 1}</a>)}
    </div>
    {!waiting && done && <p role="status">{done}</p>}
    {waiting && <button type="button" className="border rounded px-3 py-2"
      disabled={busy} aria-expanded={open} onClick={() => setOpen(!open)}>
      {open ? "Đóng biểu mẫu" : "Bổ sung thông tin"}
    </button>}
    {waiting && open && <form className="space-y-2" onSubmit={async e => {
      e.preventDefault();
      if (busy) return;
      const form = new FormData(e.currentTarget);
      const note = String(form.get("message") ?? "").trim();
      const files = form.getAll("images").filter((v): v is File => v instanceof File && !!v.name);
      if (!note && !files.length) return setError("Hãy nhập nội dung hoặc chọn ảnh.");
      if (files.length > 5 || files.some(f => !f.size || f.size > 5242880 ||
        !["image/jpeg", "image/png", "image/webp"].includes(f.type))) {
        return setError("Mỗi lần gửi tối đa 5 ảnh JPG, PNG hoặc WebP, mỗi ảnh tối đa 5 MB.");
      }
      setBusy(true); setError(""); setDone("");
      try {
        await send(request.id, note, files);
        setOpen(false);
        setDone("Đã gửi bổ sung. Atelier sẽ xem lại yêu cầu này.");
      } catch (err) {
        setError(err instanceof Error ? err.message : "Chưa gửi được. Vui lòng thử lại.");
      } finally { setBusy(false); }
    }}>
      <label className="block">Nội dung bổ sung
        <textarea name="message" rows={3} maxLength={2000} disabled={busy}
          className="block border rounded p-2 w-full" placeholder="Kích thước móng, màu sắc, ghi chú…" />
      </label>
      <label className="block">Thêm ảnh (tối đa 5 ảnh, mỗi ảnh 5 MB)
        <input name="images" type="file" multiple disabled={busy} style={{ display: "block", maxWidth: "100%" }}
          accept="image/jpeg,image/png,image/webp" />
      </label>
      {error && <p role="alert">{error}</p>}
      <button type="submit" disabled={busy} className="border rounded px-3 py-2">
        {busy ? "Đang gửi…" : "Gửi bổ sung"}
      </button>
    </form>}
  </div>;
}
