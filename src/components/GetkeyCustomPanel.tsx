"use client";

import { useCallback, useEffect, useState } from "react";
import { Link2, Gift, Power, RefreshCw, Plus, Trash2, ShieldCheck } from "lucide-react";

type Settings = { mode: "link4m" | "key_free"; enabled: boolean; updated_at?: string };
type FreeKey = { license_key: string; enabled: boolean; created_at: string };

export default function GetkeyCustomPanel() {
  const [settings, setSettings] = useState<Settings>({ mode: "link4m", enabled: true });
  const [keys, setKeys] = useState<FreeKey[]>([]);
  const [newKey, setNewKey] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [a, b] = await Promise.all([
        fetch("/api/getkey-settings", { cache: "no-store" }),
        fetch("/api/getkey-settings/free-keys", { cache: "no-store" }),
      ]);
      const ad = await a.json();
      const bd = await b.json();
      if (!a.ok) throw new Error(ad.error || "Không tải được cấu hình GETKEY.");
      if (!b.ok) throw new Error(bd.error || "Không tải được danh sách Key Free.");
      setSettings(ad.settings);
      setKeys(bd.keys || []);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi tải dữ liệu.");
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function save(patch: Partial<Settings>) {
    setBusy(true); setMessage(""); setError("");
    try {
      const res = await fetch("/api/getkey-settings", {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Không lưu được cấu hình.");
      setSettings(data.settings);
      setMessage("Đã lưu cấu hình GETKEY.");
    } catch (e) { setError(e instanceof Error ? e.message : "Lỗi lưu cấu hình."); }
    finally { setBusy(false); }
  }

  async function addKey(e: React.FormEvent) {
    e.preventDefault();
    if (!newKey.trim()) return;
    setBusy(true); setMessage(""); setError("");
    try {
      const res = await fetch("/api/getkey-settings/free-keys", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ license_key: newKey.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Không thêm được Key.");
      setNewKey(""); setMessage(data.message || "Đã thêm Key Free."); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Lỗi thêm Key."); }
    finally { setBusy(false); }
  }

  async function toggleKey(item: FreeKey) {
    setBusy(true); setError(""); setMessage("");
    try {
      const res = await fetch("/api/getkey-settings/free-keys", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ license_key: item.license_key, enabled: !item.enabled }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Không cập nhật được.");
      await load(); setMessage("Đã cập nhật trạng thái Key.");
    } catch (e) { setError(e instanceof Error ? e.message : "Lỗi cập nhật."); }
    finally { setBusy(false); }
  }

  async function removeKey(item: FreeKey) {
    if (!confirm("Gỡ Key này khỏi danh sách phát hành Key Free? License gốc không bị xóa.")) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const res = await fetch("/api/getkey-settings/free-keys", {
        method: "DELETE", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ license_key: item.license_key }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Không gỡ được Key.");
      await load(); setMessage("Đã gỡ Key khỏi danh sách Key Free.");
    } catch (e) { setError(e instanceof Error ? e.message : "Lỗi gỡ Key."); }
    finally { setBusy(false); }
  }

  return (
    <div className="stack">
      <section className="panel">
        <div className="panel-head">
          <div><h3>Getkey Custom</h3><p className="muted">Cấu hình cách website GETKEY phân phối Key cho người dùng.</p></div>
          <button type="button" className="secondary" onClick={load} disabled={loading || busy}><RefreshCw size={15}/> Làm mới</button>
        </div>
        {loading ? <div className="empty">Đang tải cấu hình...</div> : (
          <>
            <div className="stats">
              <div className="stat"><div className="stat-icon"><Power size={18}/></div><span>Website GETKEY</span><strong>{settings.enabled ? "Đang bật" : "Đang tắt"}</strong></div>
              <div className="stat"><div className="stat-icon green"><Gift size={18}/></div><span>Chế độ hiện tại</span><strong>{settings.mode === "link4m" ? "Link4M" : "Key Free"}</strong></div>
              <div className="stat"><div className="stat-icon orange"><ShieldCheck size={18}/></div><span>Key Free được duyệt</span><strong>{keys.filter(k => k.enabled).length}</strong></div>
            </div>
            <div className="form-grid" style={{ marginTop: 18 }}>
              <label>Trạng thái website
                <select value={settings.enabled ? "on" : "off"} disabled={busy} onChange={e => save({ enabled: e.target.value === "on" })}>
                  <option value="on">Bật GETKEY</option><option value="off">Tắt GETKEY</option>
                </select>
              </label>
              <label>Kiểu trả kết quả
                <select value={settings.mode} disabled={busy} onChange={e => save({ mode: e.target.value as Settings["mode"] })}>
                  <option value="link4m">Link4M — trả link rút gọn ngẫu nhiên</option>
                  <option value="key_free">Key Free — trả Key trong danh sách duyệt</option>
                </select>
              </label>
            </div>
            <p className="muted tiny">Chế độ Link4M chỉ chọn các URL có source = link4m trong kho Shortlink của SV Key. Chế độ Key Free chỉ chọn Key được thêm vào danh sách bên dưới.</p>
          </>
        )}
      </section>

      <section className="panel">
        <div className="panel-head"><div><h3><Gift size={18}/> Danh sách Key Free công khai</h3><p className="muted">Chỉ các Key được thêm tại đây mới có thể được website GETKEY phát hành ở chế độ Key Free.</p></div></div>
        <form className="form-grid" style={{ marginBottom: 16 }} onSubmit={addKey}>
          <input value={newKey} onChange={e => setNewKey(e.target.value)} placeholder="Nhập License Key đã tồn tại trong SV Key" />
          <button className="primary" type="submit" disabled={busy || !newKey.trim()}><Plus size={15}/> Thêm Key</button>
        </form>
        {error && <div className="alert error">{error}</div>}
        {message && <div className="alert success">{message}</div>}
        <div className="table-wrap">
          <table><thead><tr><th>License Key</th><th>Trạng thái phát hành</th><th>Thao tác</th></tr></thead>
            <tbody>
              {keys.map(item => <tr key={item.license_key}>
                <td className="mono">{item.license_key}</td>
                <td><span className={"badge " + (item.enabled ? "active" : "revoked")}>{item.enabled ? "Được phép" : "Đã tắt"}</span></td>
                <td><div className="actions">
                  <button type="button" className="secondary" disabled={busy} onClick={() => toggleKey(item)}>{item.enabled ? "Tắt" : "Bật"}</button>
                  <button type="button" className="danger" disabled={busy} onClick={() => removeKey(item)}><Trash2 size={14}/> Gỡ</button>
                </div></td>
              </tr>)}
              {!keys.length && <tr><td colSpan={3} className="empty">Chưa có Key Free nào được duyệt.</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="tiny muted"><Link2 size={13}/> Gỡ khỏi danh sách này không xóa License Key gốc trong SV Key. Chỉ thêm Key được chủ server chủ động duyệt để phát hành công khai.</p>
      </section>
    </div>
  );
}
