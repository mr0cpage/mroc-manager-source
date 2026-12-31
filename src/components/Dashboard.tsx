"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/browser";
import GetkeyCustomPanel from "@/components/GetkeyCustomPanel";
import type { LicenseKey, Product } from "@/lib/types";
import { formatDuration } from "@/lib/types";
import {
  PRODUCT_INTEGRATION_PROMPT,
  PRODUCT_INTEGRATION_PROMPT_FILENAME,
} from "@/lib/integrationPrompt";
import {
  KeyRound,
  Plus,
  Search,
  ShieldCheck,
  LogOut,
  Copy,
  Trash2,
  Ban,
  CheckCircle2,
  RefreshCw,
  Smartphone,
  Clock3,
  Layers3,
  Package,
  BookOpen,
  Menu,
  X,
  Pencil,
  Eye,
  Download,
  Power,
  ShieldOff,
  Link2,
  Gift,
} from "lucide-react";

type Tab = "overview" | "keys" | "products" | "devices" | "bulk" | "guide" | "shortlinks" | "getkey-custom";

type DeviceRow = {
  id: string;
  license_id: string;
  device_id: string;
  device_name: string | null;
  first_seen_at: string;
  last_seen_at: string;
  revoked: boolean;
  revoked_at: string | null;
  license_key: string | null;
  license_status: string | null;
  device_limit: number | null;
  product_ids: string[];
};

type ShortlinkRow = {
  id: string;
  key: string;
  status: string;
  created_at: string;
  expires_at: string | null;
  short_url: string | null;
  shortlink_created_at: string | null;
  shortlink_status: "linked" | "unlinked";
  source: "manual" | "link4m" | null;
  key_page_url: string | null;
};

type GenerateItem = { id: string; key: string };
type GenerateResult = {
  key: string;
  short_url?: string;
  key_page_url?: string;
  error?: string;
};

type BulkResult = {
  success_count: number;
  failed_count: number;
  keys: string[];
  device_limit: number;
  is_permanent: boolean;
  duration_seconds: number | null;
  status: string;
};

const fmt = (v: string | null | undefined) =>
  v ? new Date(v).toLocaleString("vi-VN") : "—";

export default function Dashboard() {
  const supabase = useMemo(() => createClient(), []);
  const [session, setSession] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [keys, setKeys] = useState<LicenseKey[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [productFilter, setProductFilter] = useState("all");
  const [tab, setTab] = useState<Tab>("keys");
  const [showCreate, setShowCreate] = useState(false);
  const [showProductForm, setShowProductForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Create key form
  const [selectedProducts, setSelectedProducts] = useState<string[]>([]);
  const [days, setDays] = useState("30");
  const [hours, setHours] = useState("0");
  const [minutes, setMinutes] = useState("0");
  const [seconds, setSeconds] = useState("0");
  const [permanent, setPermanent] = useState(false);
  const [deviceLimit, setDeviceLimit] = useState("1");

  // Product form
  const [prodName, setProdName] = useState("");
  const [prodId, setProdId] = useState("");
  const [prodDescription, setProdDescription] = useState("");
  const [prodVersion, setProdVersion] = useState("");
  const [productQuery, setProductQuery] = useState("");
  const [productStatusFilter, setProductStatusFilter] = useState("all");

  // Device Manager
  const [devices, setDevices] = useState<DeviceRow[]>([]);
  const [deviceQuery, setDeviceQuery] = useState("");
  const [deviceProductFilter, setDeviceProductFilter] = useState("all");

  // Shortlink inventory (manual import; no provider automation)
  const [shortlinkRows, setShortlinkRows] = useState<ShortlinkRow[]>([]);
  const [shortlinkQuery, setShortlinkQuery] = useState("");
  const [shortlinkFilter, setShortlinkFilter] = useState("all");
  const [shortlinkImport, setShortlinkImport] = useState("");
  const [shortlinkStats, setShortlinkStats] = useState({ total: 0, linked: 0, unlinked: 0 });

  // Link4m auto-generation (progress is driven client-side, one call per key)
  const [genQuantity, setGenQuantity] = useState("10");
  const [genRunning, setGenRunning] = useState(false);
  const [genProgress, setGenProgress] = useState({ done: 0, total: 0, success: 0, fail: 0 });
  const [genResults, setGenResults] = useState<GenerateResult[]>([]);
  const [genWarning, setGenWarning] = useState("");

  // Bulk delete (License Keys tab)
  const [selectedKeyIds, setSelectedKeyIds] = useState<Set<string>>(new Set());

  // Bulk Generator
  const [bulkQuantity, setBulkQuantity] = useState("10");
  const [bulkProducts, setBulkProducts] = useState<string[]>([]);
  const [bulkDeviceLimit, setBulkDeviceLimit] = useState("1");
  const [bulkDays, setBulkDays] = useState("30");
  const [bulkHours, setBulkHours] = useState("0");
  const [bulkMinutes, setBulkMinutes] = useState("0");
  const [bulkSeconds, setBulkSeconds] = useState("0");
  const [bulkPermanent, setBulkPermanent] = useState(false);
  const [bulkNotes, setBulkNotes] = useState("");
  const [bulkStatus, setBulkStatus] = useState("active");
  const [bulkResult, setBulkResult] = useState<BulkResult | null>(null);

  // Detail / renew modals
  const [detailKey, setDetailKey] = useState<LicenseKey | null>(null);
  const [renewKey, setRenewKey] = useState<LicenseKey | null>(null);
  const [editLimitKey, setEditLimitKey] = useState<LicenseKey | null>(null);
  const [newLimit, setNewLimit] = useState("1");
  const [rDays, setRDays] = useState("30");
  const [rHours, setRHours] = useState("0");
  const [rMinutes, setRMinutes] = useState("0");
  const [rSeconds, setRSeconds] = useState("0");
  const [rPermanent, setRPermanent] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
    });
    return () => subscription.unsubscribe();
  }, [supabase]);

  const loadKeys = useCallback(async () => {
    const params = new URLSearchParams();
    if (statusFilter !== "all") params.set("status", statusFilter);
    if (productFilter !== "all") params.set("product_id", productFilter);
    if (query.trim()) params.set("q", query.trim());
    const res = await fetch("/api/keys?" + params.toString());
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Không tải được license keys.");
      return;
    }
    const nextKeys: LicenseKey[] = data.keys || [];
    setKeys(nextKeys);
    setError("");
    // Drop any selected id that no longer exists in the current list.
    const validIds = new Set(nextKeys.map((k) => k.id));
    setSelectedKeyIds((prev) => {
      const next = new Set<string>();
      prev.forEach((id) => {
        if (validIds.has(id)) next.add(id);
      });
      return next;
    });
  }, [statusFilter, productFilter, query]);

  const loadProducts = useCallback(async () => {
    const params = new URLSearchParams();
    if (productQuery.trim()) params.set("q", productQuery.trim());
    if (productStatusFilter !== "all") params.set("status", productStatusFilter);
    const res = await fetch("/api/products?" + params.toString());
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Không tải được sản phẩm.");
      return;
    }
    setProducts(data.products || []);
  }, [productQuery, productStatusFilter]);

  const loadDevices = useCallback(async () => {
    const params = new URLSearchParams();
    if (deviceQuery.trim()) params.set("q", deviceQuery.trim());
    if (deviceProductFilter !== "all") params.set("product_id", deviceProductFilter);
    const res = await fetch("/api/devices?" + params.toString());
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Không tải được thiết bị.");
      return;
    }
    setDevices(data.devices || []);
  }, [deviceQuery, deviceProductFilter]);

  useEffect(() => {
    if (session) {
      loadKeys();
      loadProducts();
    }
  }, [session, loadKeys, loadProducts]);

  const loadShortlinks = useCallback(async () => {
    const params = new URLSearchParams();
    if (shortlinkQuery.trim()) params.set("q", shortlinkQuery.trim());
    if (shortlinkFilter !== "all") params.set("status", shortlinkFilter);
    const res = await fetch("/api/shortlinks?" + params.toString());
    const data = await res.json();
    if (!res.ok) { setError(data.error || "Không tải được Shortlink."); return; }
    setShortlinkRows(data.rows || []);
    setShortlinkStats(data.stats || { total: 0, linked: 0, unlinked: 0 });
  }, [shortlinkQuery, shortlinkFilter]);

  useEffect(() => {
    if (session && tab === "shortlinks") loadShortlinks();
  }, [session, tab, loadShortlinks]);

  async function generateShortlinks() {
    const quantity = Number(genQuantity);
    if (!Number.isInteger(quantity) || quantity < 1) {
      flash("Số lượng phải là số nguyên dương.", true);
      return;
    }

    setGenRunning(true);
    setGenResults([]);
    setGenWarning("");
    setGenProgress({ done: 0, total: 0, success: 0, fail: 0 });

    const pendingRes = await fetch(`/api/shortlinks/pending?limit=${quantity}`);
    const pendingData = await pendingRes.json();
    if (!pendingRes.ok) {
      flash(pendingData.error || "Không lấy được danh sách Key.", true);
      setGenRunning(false);
      return;
    }

    const items: GenerateItem[] = pendingData.items || [];
    const totalUnlinked: number = pendingData.total_unlinked ?? items.length;

    if (!items.length) {
      flash("Không còn Key nào chưa có Shortlink.", true);
      setGenRunning(false);
      return;
    }

    if (totalUnlinked < quantity) {
      setGenWarning(
        `Chỉ còn ${totalUnlinked} Key chưa có Shortlink (yêu cầu ${quantity}). Hệ thống sẽ chỉ tạo ${items.length} link.`
      );
    }

    setGenProgress({ done: 0, total: items.length, success: 0, fail: 0 });

    const results: GenerateResult[] = [];
    let success = 0;
    let fail = 0;

    for (const item of items) {
      try {
        const res = await fetch("/api/shortlinks/generate-one", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ license_id: item.id }),
        });
        const data = await res.json();
        if (!res.ok) {
          fail++;
          results.push({ key: item.key, error: data.error || "Lỗi không xác định." });
        } else {
          success++;
          results.push({
            key: item.key,
            short_url: data.short_url,
            key_page_url: data.key_page_url,
          });
        }
      } catch {
        fail++;
        results.push({ key: item.key, error: "Lỗi mạng khi gọi API." });
      }
      setGenProgress({ done: results.length, total: items.length, success, fail });
      setGenResults([...results]);
    }

    setGenRunning(false);
    flash(
      `Hoàn tất tạo Shortlink: ${success} thành công, ${fail} thất bại.`,
      success === 0 && fail > 0
    );
    loadShortlinks();
  }

  useEffect(() => {
    if (session && tab === "devices") {
      loadDevices();
    }
  }, [session, tab, loadDevices]);

  function flash(msg: string, isError = false) {
    if (isError) {
      setError(msg);
      setNotice("");
    } else {
      setNotice(msg);
      setError("");
    }
    setTimeout(() => {
      setNotice("");
      setError("");
    }, 5000);
  }

  async function login(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const { error: err } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    if (err) setError(err.message);
    setBusy(false);
  }

  async function logout() {
    await fetch("/api/auth/signout", { method: "POST" });
    await supabase.auth.signOut();
    setKeys([]);
    setProducts([]);
  }

  async function createKey(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const res = await fetch("/api/keys", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        product_ids: selectedProducts,
        device_limit: Number(deviceLimit),
        permanent,
        days: permanent ? 0 : Number(days),
        hours: permanent ? 0 : Number(hours),
        minutes: permanent ? 0 : Number(minutes),
        seconds: permanent ? 0 : Number(seconds),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      flash(data.error || "Tạo Key thất bại.", true);
    } else {
      flash("Đã tạo Key: " + data.key.key);
      setShowCreate(false);
      setSelectedProducts([]);
      setDays("30");
      setHours("0");
      setMinutes("0");
      setSeconds("0");
      setPermanent(false);
      setDeviceLimit("1");
      await loadKeys();
    }
    setBusy(false);
  }

  async function toggleKey(item: LicenseKey) {
    setBusy(true);
    const res = await fetch("/api/keys", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: item.id,
        status: item.status === "active" ? "revoked" : "active",
      }),
    });
    const data = await res.json();
    if (!res.ok) flash(data.error, true);
    else {
      flash(item.status === "active" ? "Đã khóa Key." : "Đã mở khóa Key.");
      await loadKeys();
    }
    setBusy(false);
  }

  async function removeKey(item: LicenseKey) {
    if (!confirm("Xóa vĩnh viễn Key " + item.key + "?")) return;
    setBusy(true);
    const res = await fetch("/api/keys?id=" + encodeURIComponent(item.id), {
      method: "DELETE",
    });
    const data = await res.json();
    if (!res.ok) flash(data.error, true);
    else {
      flash("Đã xóa Key.");
      await loadKeys();
    }
    setBusy(false);
  }

  function toggleSelectKey(id: string) {
    setSelectedKeyIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectAllKeys() {
    setSelectedKeyIds((prev) => {
      if (keys.length > 0 && keys.every((k) => prev.has(k.id))) {
        return new Set();
      }
      return new Set(keys.map((k) => k.id));
    });
  }

  async function removeSelectedKeys() {
    if (!selectedKeyIds.size) return;
    if (
      !confirm(
        `Xóa vĩnh viễn ${selectedKeyIds.size} Key đã chọn? Hành động này không thể hoàn tác.`
      )
    )
      return;
    setBusy(true);
    const ids = Array.from(selectedKeyIds);
    const res = await fetch("/api/keys/bulk", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids }),
    });
    const data = await res.json();
    if (!res.ok) {
      flash(data.error || "Xóa hàng loạt thất bại.", true);
    } else {
      flash(
        `Đã xóa ${data.success_count} Key` +
          (data.failed_count ? `, ${data.failed_count} key không tìm thấy.` : ".")
      );
      setSelectedKeyIds(new Set());
      await loadKeys();
    }
    setBusy(false);
  }

  async function copyKey(key: string) {
    try {
      await navigator.clipboard.writeText(key);
      flash("Đã sao chép Key.");
    } catch {
      flash("Không sao chép được.", true);
    }
  }

  async function submitRenew(e: React.FormEvent) {
    e.preventDefault();
    if (!renewKey) return;
    setBusy(true);
    const res = await fetch("/api/keys/" + renewKey.id, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "renew",
        permanent: rPermanent,
        days: rPermanent ? 0 : Number(rDays),
        hours: rPermanent ? 0 : Number(rHours),
        minutes: rPermanent ? 0 : Number(rMinutes),
        seconds: rPermanent ? 0 : Number(rSeconds),
      }),
    });
    const data = await res.json();
    if (!res.ok) flash(data.error, true);
    else {
      flash("Đã gia hạn Key.");
      setRenewKey(null);
      await loadKeys();
    }
    setBusy(false);
  }

  async function submitLimit(e: React.FormEvent) {
    e.preventDefault();
    if (!editLimitKey) return;
    setBusy(true);
    const res = await fetch("/api/keys/" + editLimitKey.id, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ device_limit: Number(newLimit) }),
    });
    const data = await res.json();
    if (!res.ok) flash(data.error, true);
    else {
      flash("Đã cập nhật giới hạn thiết bị.");
      setEditLimitKey(null);
      await loadKeys();
    }
    setBusy(false);
  }

  async function openDetail(item: LicenseKey) {
    setBusy(true);
    const res = await fetch("/api/keys/" + item.id);
    const data = await res.json();
    if (!res.ok) flash(data.error, true);
    else setDetailKey(data.key);
    setBusy(false);
  }

  async function createProduct(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const res = await fetch("/api/products", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: prodName,
        product_id: prodId || undefined,
        description: prodDescription || undefined,
        current_version: prodVersion || undefined,
      }),
    });
    const data = await res.json();
    if (!res.ok) flash(data.error, true);
    else {
      flash("Đã thêm sản phẩm: " + data.product.name);
      setShowProductForm(false);
      setProdName("");
      setProdId("");
      setProdDescription("");
      setProdVersion("");
      await loadProducts();
    }
    setBusy(false);
  }

  async function revokeDevice(d: DeviceRow) {
    if (!confirm(`Thu hồi thiết bị ${d.device_id}? Thiết bị này sẽ không thể xác thực License nữa.`))
      return;
    setBusy(true);
    const res = await fetch("/api/devices/revoke", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: d.id }),
    });
    const data = await res.json();
    if (!res.ok) flash(data.error, true);
    else {
      flash("Đã thu hồi thiết bị.");
      await loadDevices();
    }
    setBusy(false);
  }

  async function revokeAllDevicesOfLicense(d: DeviceRow) {
    if (
      !confirm(
        `Thu hồi TẤT CẢ thiết bị của License ${d.license_key ?? d.license_id}?`
      )
    )
      return;
    setBusy(true);
    const res = await fetch("/api/devices/revoke-all", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ license_id: d.license_id }),
    });
    const data = await res.json();
    if (!res.ok) flash(data.error, true);
    else {
      flash(`Đã thu hồi ${data.revoked_count} thiết bị.`);
      await loadDevices();
    }
    setBusy(false);
  }

  function toggleBulkProduct(pid: string) {
    setBulkProducts((prev) =>
      prev.includes(pid) ? prev.filter((x) => x !== pid) : [...prev, pid]
    );
  }

  async function submitBulk(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setBulkResult(null);
    const res = await fetch("/api/licenses/bulk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        quantity: Number(bulkQuantity),
        product_ids: bulkProducts,
        device_limit: Number(bulkDeviceLimit),
        notes: bulkNotes || undefined,
        status: bulkStatus,
        permanent: bulkPermanent,
        days: bulkPermanent ? 0 : Number(bulkDays),
        hours: bulkPermanent ? 0 : Number(bulkHours),
        minutes: bulkPermanent ? 0 : Number(bulkMinutes),
        seconds: bulkPermanent ? 0 : Number(bulkSeconds),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      flash(data.error || "Tạo License hàng loạt thất bại.", true);
    } else {
      setBulkResult(data);
      flash(`Đã tạo ${data.success_count} License (thất bại: ${data.failed_count}).`);
      await loadKeys();
    }
    setBusy(false);
  }

  function exportBulkCSV() {
    if (!bulkResult || !bulkResult.keys.length) return;
    const header = "key,device_limit,duration,status\n";
    const durationText = bulkResult.is_permanent
      ? "forever"
      : String(bulkResult.duration_seconds ?? "");
    const rows = bulkResult.keys
      .map((k) => `${k},${bulkResult.device_limit},${durationText},${bulkResult.status}`)
      .join("\n");
    const blob = new Blob([header + rows], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "MR0C-BULK-LICENSES.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  async function copyAllBulkKeys() {
    if (!bulkResult || !bulkResult.keys.length) return;
    try {
      await navigator.clipboard.writeText(bulkResult.keys.join("\n"));
      flash("Đã sao chép toàn bộ Key.");
    } catch {
      flash("Không sao chép được.", true);
    }
  }

  async function toggleProduct(p: Product) {
    setBusy(true);
    const res = await fetch("/api/products/" + p.id, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_active: !p.is_active }),
    });
    const data = await res.json();
    if (!res.ok) flash(data.error, true);
    else {
      flash(p.is_active ? "Đã vô hiệu hóa sản phẩm." : "Đã kích hoạt sản phẩm.");
      await loadProducts();
    }
    setBusy(false);
  }

  async function renameProduct(p: Product) {
    const name = prompt("Tên hiển thị mới:", p.name);
    if (name === null || !name.trim()) return;
    setBusy(true);
    const res = await fetch("/api/products/" + p.id, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: name.trim() }),
    });
    const data = await res.json();
    if (!res.ok) flash(data.error, true);
    else {
      flash("Đã đổi tên sản phẩm.");
      await loadProducts();
    }
    setBusy(false);
  }

  async function deleteProduct(p: Product) {
    if (!confirm(`Xóa sản phẩm "${p.name}" (${p.product_id})?`)) return;
    setBusy(true);
    const res = await fetch("/api/products/" + p.id, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) flash(data.error, true);
    else {
      flash("Đã xóa sản phẩm.");
      await loadProducts();
    }
    setBusy(false);
  }

  async function downloadGuide() {
    setBusy(true);
    try {
      const res = await fetch("/api/guide");
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        flash(data.error || "Tải hướng dẫn thất bại.", true);
        setBusy(false);
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "AI_LICENSE_INTEGRATION.txt";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      flash("Đã tải AI_LICENSE_INTEGRATION.txt");
    } catch {
      flash("Tải hướng dẫn thất bại.", true);
    }
    setBusy(false);
  }

  function downloadProductIntegrationPrompt() {
    try {
      const blob = new Blob([PRODUCT_INTEGRATION_PROMPT], {
        type: "text/plain;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = PRODUCT_INTEGRATION_PROMPT_FILENAME;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      flash("Đã tải " + PRODUCT_INTEGRATION_PROMPT_FILENAME);
    } catch {
      flash("Tải Integration Prompt thất bại.", true);
    }
  }

  function toggleSelectProduct(pid: string) {
    setSelectedProducts((prev) =>
      prev.includes(pid) ? prev.filter((x) => x !== pid) : [...prev, pid]
    );
  }

  function navTo(t: Tab) {
    setTab(t);
    setSidebarOpen(false);
  }

  const activeKeys = keys.filter((k) => k.status === "active").length;
  const pendingKeys = keys.filter((k) => !k.activated_at).length;
  const totalDevices = keys.reduce((a, k) => a + (k.devices_used ?? 0), 0);

  if (loading) {
    return (
      <main className="center">
        <div className="loader" />
        Đang tải...
      </main>
    );
  }

  if (!session) {
    return (
      <main className="login-shell">
        <section className="login-card">
          <div className="brand-icon">
            <KeyRound />
          </div>
          <p className="eyebrow">MR0C SECURITY</p>
          <h1>License Manager</h1>
          <p className="muted">
            Đăng nhập tài khoản quản trị để tiếp tục.
          </p>
          <form onSubmit={login} className="stack">
            <label>
              Email Admin
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@example.com"
                required
              />
            </label>
            <label>
              Mật khẩu
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                required
              />
            </label>
            {error && <p className="error">{error}</p>}
            <button className="primary full" disabled={busy}>
              {busy ? "Đang đăng nhập..." : "Đăng nhập Admin"}
            </button>
          </form>
          <p className="tiny muted">
            Chỉ tài khoản được cấp quyền admin mới truy cập được dữ liệu.
          </p>
        </section>
      </main>
    );
  }

  return (
    <main className="app-shell">
      <button
        className="mobile-toggle"
        type="button"
        onClick={() => setSidebarOpen((v) => !v)}
        aria-label="Menu"
      >
        {sidebarOpen ? <X size={18} /> : <Menu size={18} />}
      </button>
      {sidebarOpen && (
        <div className="backdrop" onClick={() => setSidebarOpen(false)} />
      )}

      <aside className={"sidebar" + (sidebarOpen ? " open" : "")}>
        <div className="brand">
          <div className="brand-icon small">
            <KeyRound />
          </div>
          <div>
            <b>MR0C</b>
            <span>LICENSE MANAGER</span>
          </div>
        </div>

        <div className="side-label">WORKSPACE</div>
        <button
          type="button"
          className={"nav" + (tab === "overview" || tab === "keys" ? " active" : "")}
          onClick={() => navTo("keys")}
        >
          <Layers3 size={17} /> License Keys
        </button>
        <button
          type="button"
          className={"nav" + (tab === "products" ? " active" : "")}
          onClick={() => navTo("products")}
        >
          <Package size={17} /> Products
        </button>
        <button
          type="button"
          className={"nav" + (tab === "bulk" ? " active" : "")}
          onClick={() => navTo("bulk")}
        >
          <Layers3 size={17} /> Bulk Generator
        </button>
        <button
          type="button"
          className={"nav" + (tab === "devices" ? " active" : "")}
          onClick={() => navTo("devices")}
        >
          <Smartphone size={17} /> Device Manager
        </button>
        <button
          type="button"
          className={"nav" + (tab === "shortlinks" ? " active" : "")}
          onClick={() => navTo("shortlinks")}
        >
          <Link2 size={17} /> Shortlink Manager
        </button>
        <button
          type="button"
          className={"nav" + (tab === "getkey-custom" ? " active" : "")}
          onClick={() => navTo("getkey-custom")}
        >
          <Gift size={17} /> Getkey Custom
        </button>
        <button
          type="button"
          className={"nav" + (tab === "guide" ? " active" : "")}
          onClick={() => navTo("guide")}
        >
          <BookOpen size={17} /> Integration Guide
        </button>

        <div className="side-bottom">
          <div className="secure">
            <ShieldCheck size={18} />
            <span>
              Admin secured
              <br />
              <small>Protected session</small>
            </span>
          </div>
          <button className="logout" type="button" onClick={logout}>
            <LogOut size={17} /> Đăng xuất
          </button>
        </div>
      </aside>

      <section className="main">
        <header className="topbar">
          <div>
            <p className="eyebrow">
              {tab === "getkey-custom"
                ? "GETKEY / PUBLIC DELIVERY"
                : tab === "shortlinks"
                ? "LINKS / INVENTORY"
                : tab === "products"
                ? "CATALOG / PRODUCTS"
                : tab === "bulk"
                  ? "LICENSES / BULK GENERATOR"
                  : tab === "devices"
                    ? "DEVICES / MANAGER"
                    : tab === "guide"
                      ? "DOCS / INTEGRATION"
                      : "OVERVIEW / LICENSES"}
            </p>
            <h1>
              {tab === "getkey-custom"
                ? "Getkey Custom"
                : tab === "shortlinks"
                ? "Shortlink Manager"
                : tab === "products"
                ? "Quản lý sản phẩm"
                : tab === "bulk"
                  ? "Bulk License Generator"
                  : tab === "devices"
                    ? "Device Manager"
                    : tab === "guide"
                      ? "Hướng dẫn tích hợp"
                      : "Quản lý License Key"}
            </h1>
          </div>
          <div className="admin-pill">
            <span className="dot" /> Admin
          </div>
        </header>

        <div className="content">
          {(error || notice) && (
            <div className={"alert " + (error ? "error" : "success")}>
              {error || notice}
            </div>
          )}

          {/* ---------- KEYS / OVERVIEW ---------- */}
          {(tab === "keys" || tab === "overview") && (
            <>
              <div className="stats">
                <div className="stat">
                  <div className="stat-icon">
                    <KeyRound size={18} />
                  </div>
                  <span>Tổng số Key</span>
                  <strong>{keys.length}</strong>
                  <small>Tất cả license</small>
                </div>
                <div className="stat">
                  <div className="stat-icon green">
                    <CheckCircle2 size={18} />
                  </div>
                  <span>Đang hoạt động</span>
                  <strong>{activeKeys}</strong>
                  <small>Key chưa bị khóa</small>
                </div>
                <div className="stat">
                  <div className="stat-icon orange">
                    <Clock3 size={18} />
                  </div>
                  <span>Chưa kích hoạt</span>
                  <strong>{pendingKeys}</strong>
                  <small>Chưa tính thời hạn</small>
                </div>
                <div className="stat">
                  <div className="stat-icon purple">
                    <Smartphone size={18} />
                  </div>
                  <span>Thiết bị đã dùng</span>
                  <strong>{totalDevices}</strong>
                  <small>Đã đăng ký</small>
                </div>
              </div>

              <div className="toolbar">
                <div>
                  <h2>License Keys</h2>
                  <p className="muted">
                    Tạo và kiểm soát quyền sử dụng theo từng sản phẩm.
                  </p>
                </div>
                <button
                  className="primary"
                  type="button"
                  onClick={() => setShowCreate(!showCreate)}
                >
                  <Plus size={17} /> Tạo Key mới
                </button>
              </div>

              {showCreate && (
                <form className="create-panel" onSubmit={createKey}>
                  <div className="panel-head">
                    <h3>Tạo License Key</h3>
                    <button
                      type="button"
                      className="plain"
                      onClick={() => setShowCreate(false)}
                    >
                      Đóng
                    </button>
                  </div>

                  <div className="field" style={{ marginBottom: 14 }}>
                    <label>Sản phẩm được cấp quyền (chọn nhiều)</label>
                    <div className="check-list">
                      {products.filter((p) => p.is_active).length === 0 && (
                        <span className="muted">
                          Chưa có sản phẩm active. Hãy thêm ở tab Products.
                        </span>
                      )}
                      {products
                        .filter((p) => p.is_active)
                        .map((p) => (
                          <label
                            key={p.product_id}
                            className={
                              "check-item" +
                              (selectedProducts.includes(p.product_id)
                                ? " active"
                                : "")
                            }
                          >
                            <input
                              type="checkbox"
                              checked={selectedProducts.includes(p.product_id)}
                              onChange={() => toggleSelectProduct(p.product_id)}
                            />
                            {p.name}
                            <code style={{ marginLeft: 4 }}>{p.product_id}</code>
                          </label>
                        ))}
                    </div>
                  </div>

                  <div className="form-grid">
                    <div className="field">
                      <label>Thời hạn</label>
                      <div className="duration-row">
                        <label>
                          Ngày
                          <input
                            type="number"
                            min={0}
                            value={days}
                            disabled={permanent}
                            onChange={(e) => setDays(e.target.value)}
                          />
                        </label>
                        <label>
                          Giờ
                          <input
                            type="number"
                            min={0}
                            max={23}
                            value={hours}
                            disabled={permanent}
                            onChange={(e) => setHours(e.target.value)}
                          />
                        </label>
                        <label>
                          Phút
                          <input
                            type="number"
                            min={0}
                            max={59}
                            value={minutes}
                            disabled={permanent}
                            onChange={(e) => setMinutes(e.target.value)}
                          />
                        </label>
                        <label>
                          Giây
                          <input
                            type="number"
                            min={0}
                            max={59}
                            value={seconds}
                            disabled={permanent}
                            onChange={(e) => setSeconds(e.target.value)}
                          />
                        </label>
                      </div>
                      <label className="checkbox-row">
                        <input
                          type="checkbox"
                          checked={permanent}
                          onChange={(e) => setPermanent(e.target.checked)}
                        />
                        Vĩnh viễn (không hết hạn)
                      </label>
                      <p className="muted" style={{ marginTop: 8, fontSize: 12 }}>
                        Thời hạn chỉ bắt đầu tính từ lần kích hoạt hợp lệ đầu tiên.
                      </p>
                    </div>

                    <label>
                      Giới hạn thiết bị
                      <input
                        type="number"
                        min={1}
                        max={1000}
                        value={deviceLimit}
                        onChange={(e) => setDeviceLimit(e.target.value)}
                        required
                      />
                    </label>
                  </div>

                  <div className="form-actions">
                    <button
                      type="button"
                      className="plain"
                      onClick={() => setShowCreate(false)}
                    >
                      Hủy
                    </button>
                    <button className="primary" type="submit" disabled={busy}>
                      {busy ? "Đang tạo..." : "Tạo Key"}
                    </button>
                  </div>
                </form>
              )}

              <div className="filters">
                <div className="search-box">
                  <Search size={16} />
                  <input
                    placeholder="Tìm kiếm License Key..."
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && loadKeys()}
                  />
                </div>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  style={{ width: 160 }}
                >
                  <option value="all">Tất cả trạng thái</option>
                  <option value="active">Active</option>
                  <option value="revoked">Revoked</option>
                </select>
                <select
                  value={productFilter}
                  onChange={(e) => setProductFilter(e.target.value)}
                  style={{ width: 200 }}
                >
                  <option value="all">Tất cả sản phẩm</option>
                  {products.map((p) => (
                    <option key={p.product_id} value={p.product_id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => loadKeys()}
                >
                  <RefreshCw size={15} /> Làm mới
                </button>
              </div>

              {selectedKeyIds.size > 0 && (
                <div className="toolbar" style={{ marginBottom: 10 }}>
                  <div>
                    <strong>Đã chọn {selectedKeyIds.size} Key</strong>
                  </div>
                  <div className="actions">
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => setSelectedKeyIds(new Set())}
                      disabled={busy}
                    >
                      Bỏ chọn
                    </button>
                    <button
                      type="button"
                      className="danger"
                      onClick={removeSelectedKeys}
                      disabled={busy}
                    >
                      <Trash2 size={15} /> Delete Selected
                    </button>
                  </div>
                </div>
              )}

              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th style={{ width: 36 }}>
                        <input
                          type="checkbox"
                          checked={keys.length > 0 && keys.every((k) => selectedKeyIds.has(k.id))}
                          onChange={toggleSelectAllKeys}
                          aria-label="Chọn tất cả"
                        />
                      </th>
                      <th>License Key</th>
                      <th>Sản phẩm</th>
                      <th>Trạng thái</th>
                      <th>Thiết bị</th>
                      <th>Thời hạn</th>
                      <th>Kích hoạt</th>
                      <th>Hết hạn</th>
                      <th>Tạo lúc</th>
                      <th>Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {keys.length === 0 && (
                      <tr>
                        <td colSpan={10}>
                          <div className="empty">Chưa có license key nào.</div>
                        </td>
                      </tr>
                    )}
                    {keys.map((item) => (
                      <tr key={item.id}>
                        <td>
                          <input
                            type="checkbox"
                            checked={selectedKeyIds.has(item.id)}
                            onChange={() => toggleSelectKey(item.id)}
                            aria-label={"Chọn " + item.key}
                          />
                        </td>
                        <td>
                          <span className="mono">{item.key}</span>
                        </td>
                        <td>
                          {(item.products ?? []).map((p) => (
                            <span key={p.product_id} className="badge product">
                              {p.name}
                            </span>
                          ))}
                          {!(item.products ?? []).length && (
                            <span className="muted">—</span>
                          )}
                        </td>
                        <td>
                          <span
                            className={
                              "badge " +
                              (item.status === "active" ? "active" : "revoked")
                            }
                          >
                            {item.status === "active" ? "Active" : "Revoked"}
                          </span>
                          {!item.activated_at && item.status === "active" && (
                            <span
                              className="badge pending"
                              style={{ marginLeft: 6 }}
                            >
                              Pending
                            </span>
                          )}
                        </td>
                        <td>
                          {item.devices_used ?? 0} / {item.device_limit}
                        </td>
                        <td>
                          {formatDuration(
                            item.duration_seconds,
                            item.is_permanent
                          )}
                        </td>
                        <td>{fmt(item.activated_at)}</td>
                        <td>
                          {item.is_permanent
                            ? "Vĩnh viễn"
                            : fmt(item.expires_at)}
                        </td>
                        <td>{fmt(item.created_at)}</td>
                        <td>
                          <div className="actions">
                            <button
                              type="button"
                              className="icon-btn"
                              title="Sao chép"
                              onClick={() => copyKey(item.key)}
                            >
                              <Copy size={14} />
                            </button>
                            <button
                              type="button"
                              className="icon-btn"
                              title="Chi tiết thiết bị"
                              onClick={() => openDetail(item)}
                            >
                              <Eye size={14} />
                            </button>
                            <button
                              type="button"
                              className="icon-btn"
                              title={
                                item.status === "active" ? "Khóa" : "Mở khóa"
                              }
                              onClick={() => toggleKey(item)}
                            >
                              {item.status === "active" ? (
                                <Ban size={14} />
                              ) : (
                                <Power size={14} />
                              )}
                            </button>
                            <button
                              type="button"
                              className="icon-btn"
                              title="Gia hạn"
                              onClick={() => {
                                setRenewKey(item);
                                setRDays("30");
                                setRHours("0");
                                setRMinutes("0");
                                setRSeconds("0");
                                setRPermanent(false);
                              }}
                            >
                              <Clock3 size={14} />
                            </button>
                            <button
                              type="button"
                              className="icon-btn"
                              title="Đổi giới hạn thiết bị"
                              onClick={() => {
                                setEditLimitKey(item);
                                setNewLimit(String(item.device_limit));
                              }}
                            >
                              <Smartphone size={14} />
                            </button>
                            <button
                              type="button"
                              className="icon-btn danger"
                              title="Xóa"
                              onClick={() => removeKey(item)}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {/* ---------- PRODUCTS ---------- */}
          {tab === "products" && (
            <>
              <div className="toolbar">
                <div>
                  <h2>Sản phẩm</h2>
                  <p className="muted">
                    Mỗi sản phẩm có product_id riêng để tích hợp license.
                  </p>
                </div>
                <div
                  style={{ display: "flex", gap: 10, flexWrap: "wrap" }}
                >
                  <button
                    className="secondary"
                    type="button"
                    onClick={downloadProductIntegrationPrompt}
                    title="Tải prompt tích hợp License dùng chung cho mọi sản phẩm"
                  >
                    <Download size={17} /> DOWNLOAD PRODUCT INTEGRATION PROMPT
                  </button>
                  <button
                    className="primary"
                    type="button"
                    onClick={() => setShowProductForm(!showProductForm)}
                  >
                    <Plus size={17} /> Thêm sản phẩm
                  </button>
                </div>
              </div>

              <div className="filters">
                <div className="search-box">
                  <Search size={16} />
                  <input
                    placeholder="Tìm theo tên hoặc product_id..."
                    value={productQuery}
                    onChange={(e) => setProductQuery(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && loadProducts()}
                  />
                </div>
                <select
                  value={productStatusFilter}
                  onChange={(e) => setProductStatusFilter(e.target.value)}
                  style={{ width: 160 }}
                >
                  <option value="all">Tất cả trạng thái</option>
                  <option value="active">Active</option>
                  <option value="disabled">Disabled</option>
                </select>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => loadProducts()}
                >
                  <RefreshCw size={15} /> Làm mới
                </button>
              </div>

              {showProductForm && (
                <form className="create-panel" onSubmit={createProduct}>
                  <div className="panel-head">
                    <h3>Thêm sản phẩm mới</h3>
                    <button
                      type="button"
                      className="plain"
                      onClick={() => setShowProductForm(false)}
                    >
                      Đóng
                    </button>
                  </div>
                  <div className="form-grid">
                    <label>
                      Tên hiển thị
                      <input
                        value={prodName}
                        onChange={(e) => setProdName(e.target.value)}
                        placeholder="MR0C Desktop App"
                        required
                      />
                    </label>
                    <label>
                      product_id (để trống sẽ tự tạo)
                      <input
                        value={prodId}
                        onChange={(e) => setProdId(e.target.value)}
                        placeholder="mr0c-desktop"
                      />
                    </label>
                    <label>
                      Phiên bản hiện tại (tùy chọn)
                      <input
                        value={prodVersion}
                        onChange={(e) => setProdVersion(e.target.value)}
                        placeholder="1.0.0"
                      />
                    </label>
                    <label style={{ gridColumn: "1 / -1" }}>
                      Mô tả (tùy chọn)
                      <textarea
                        value={prodDescription}
                        onChange={(e) => setProdDescription(e.target.value)}
                        placeholder="Mô tả ngắn về sản phẩm..."
                        rows={3}
                      />
                    </label>
                  </div>
                  <div className="form-actions">
                    <button className="primary" type="submit" disabled={busy}>
                      {busy ? "Đang lưu..." : "Lưu sản phẩm"}
                    </button>
                  </div>
                </form>
              )}

              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Tên</th>
                      <th>product_id</th>
                      <th>Phiên bản</th>
                      <th>License</th>
                      <th>Thiết bị</th>
                      <th>Trạng thái</th>
                      <th>Tạo lúc</th>
                      <th>Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {products.length === 0 && (
                      <tr>
                        <td colSpan={8}>
                          <div className="empty">Chưa có sản phẩm.</div>
                        </td>
                      </tr>
                    )}
                    {products.map((p) => (
                      <tr key={p.id}>
                        <td>
                          <strong>{p.name}</strong>
                          {p.description && (
                            <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                              {p.description}
                            </div>
                          )}
                        </td>
                        <td>
                          <code>{p.product_id}</code>
                        </td>
                        <td>{p.current_version || <span className="muted">—</span>}</td>
                        <td>{p.license_count ?? 0}</td>
                        <td>{p.device_count ?? 0}</td>
                        <td>
                          <span
                            className={
                              "badge " + (p.is_active ? "active" : "revoked")
                            }
                          >
                            {p.is_active ? "Active" : "Disabled"}
                          </span>
                        </td>
                        <td>{fmt(p.created_at)}</td>
                        <td>
                          <div className="actions">
                            <button
                              type="button"
                              className="icon-btn"
                              title="Đổi tên"
                              onClick={() => renameProduct(p)}
                            >
                              <Pencil size={14} />
                            </button>
                            <button
                              type="button"
                              className="icon-btn"
                              title={p.is_active ? "Vô hiệu hóa" : "Kích hoạt"}
                              onClick={() => toggleProduct(p)}
                            >
                              <Power size={14} />
                            </button>
                            <button
                              type="button"
                              className="icon-btn danger"
                              title="Xóa"
                              onClick={() => deleteProduct(p)}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {/* ---------- BULK GENERATOR ---------- */}
          {tab === "bulk" && (
            <>
              <div className="toolbar">
                <div>
                  <h2>Bulk License Generator</h2>
                  <p className="muted">
                    Tạo nhiều License Key cùng lúc, Key ngẫu nhiên và không
                    trùng lặp (tối đa 500 key/lần).
                  </p>
                </div>
              </div>

              <form className="create-panel" onSubmit={submitBulk}>
                <div className="form-grid">
                  <label>
                    Số lượng Key
                    <input
                      type="number"
                      min={1}
                      max={500}
                      value={bulkQuantity}
                      onChange={(e) => setBulkQuantity(e.target.value)}
                      required
                    />
                  </label>
                  <label>
                    Giới hạn thiết bị / Key
                    <input
                      type="number"
                      min={1}
                      max={1000}
                      value={bulkDeviceLimit}
                      onChange={(e) => setBulkDeviceLimit(e.target.value)}
                      required
                    />
                  </label>
                </div>

                <div className="field" style={{ margin: "14px 0" }}>
                  <label>Sản phẩm được cấp quyền (chọn nhiều)</label>
                  <div className="check-list">
                    {products.filter((p) => p.is_active).length === 0 && (
                      <span className="muted">
                        Chưa có sản phẩm active. Hãy thêm ở tab Products.
                      </span>
                    )}
                    {products
                      .filter((p) => p.is_active)
                      .map((p) => (
                        <label
                          key={p.product_id}
                          className={
                            "check-item" +
                            (bulkProducts.includes(p.product_id) ? " active" : "")
                          }
                        >
                          <input
                            type="checkbox"
                            checked={bulkProducts.includes(p.product_id)}
                            onChange={() => toggleBulkProduct(p.product_id)}
                          />
                          {p.name}
                          <code style={{ marginLeft: 4 }}>{p.product_id}</code>
                        </label>
                      ))}
                  </div>
                </div>

                <div className="field">
                  <label>Thời hạn (áp dụng cho mọi Key trong lô)</label>
                  <div className="duration-row">
                    <label>
                      Ngày
                      <input
                        type="number"
                        min={0}
                        value={bulkDays}
                        disabled={bulkPermanent}
                        onChange={(e) => setBulkDays(e.target.value)}
                      />
                    </label>
                    <label>
                      Giờ
                      <input
                        type="number"
                        min={0}
                        max={23}
                        value={bulkHours}
                        disabled={bulkPermanent}
                        onChange={(e) => setBulkHours(e.target.value)}
                      />
                    </label>
                    <label>
                      Phút
                      <input
                        type="number"
                        min={0}
                        max={59}
                        value={bulkMinutes}
                        disabled={bulkPermanent}
                        onChange={(e) => setBulkMinutes(e.target.value)}
                      />
                    </label>
                    <label>
                      Giây
                      <input
                        type="number"
                        min={0}
                        max={59}
                        value={bulkSeconds}
                        disabled={bulkPermanent}
                        onChange={(e) => setBulkSeconds(e.target.value)}
                      />
                    </label>
                  </div>
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={bulkPermanent}
                      onChange={(e) => setBulkPermanent(e.target.checked)}
                    />
                    Vĩnh viễn (không hết hạn)
                  </label>
                </div>

                <div className="form-grid" style={{ marginTop: 14 }}>
                  <label>
                    Trạng thái ban đầu
                    <select
                      value={bulkStatus}
                      onChange={(e) => setBulkStatus(e.target.value)}
                    >
                      <option value="active">Active</option>
                      <option value="revoked">Revoked</option>
                    </select>
                  </label>
                  <label>
                    Notes (tùy chọn)
                    <input
                      value={bulkNotes}
                      onChange={(e) => setBulkNotes(e.target.value)}
                      placeholder="Vd: Đợt giveaway tháng 12"
                    />
                  </label>
                </div>

                <div className="form-actions">
                  <button className="primary" type="submit" disabled={busy}>
                    {busy ? "Đang tạo..." : "Tạo License hàng loạt"}
                  </button>
                </div>
              </form>

              {bulkResult && (
                <div className="card-panel">
                  <div className="panel-head">
                    <h3>Kết quả</h3>
                    <div style={{ display: "flex", gap: 8 }}>
                      <button
                        type="button"
                        className="secondary"
                        onClick={copyAllBulkKeys}
                      >
                        <Copy size={15} /> Copy All
                      </button>
                      <button
                        type="button"
                        className="secondary"
                        onClick={exportBulkCSV}
                      >
                        <Download size={15} /> Export CSV
                      </button>
                    </div>
                  </div>
                  <p className="muted" style={{ fontSize: 13 }}>
                    Thành công: <strong style={{ color: "var(--green)" }}>{bulkResult.success_count}</strong>
                    {"  "}• Thất bại:{" "}
                    <strong style={{ color: "var(--red)" }}>{bulkResult.failed_count}</strong>
                  </p>
                  <div
                    className="table-wrap"
                    style={{ maxHeight: 320 }}
                  >
                    <table>
                      <thead>
                        <tr>
                          <th>License Key</th>
                        </tr>
                      </thead>
                      <tbody>
                        {bulkResult.keys.map((k) => (
                          <tr key={k}>
                            <td className="mono">{k}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}

          {/* ---------- SHORTLINK INVENTORY ---------- */}
          {tab === "shortlinks" && (
            <>
              <div className="stats">
                <div className="stat"><div className="stat-icon"><KeyRound size={18} /></div><span>Tổng License</span><strong>{shortlinkStats.total}</strong></div>
                <div className="stat"><div className="stat-icon green"><Link2 size={18} /></div><span>Đã có Shortlink</span><strong>{shortlinkStats.linked}</strong></div>
                <div className="stat"><div className="stat-icon orange"><RefreshCw size={18} /></div><span>Chưa có Shortlink</span><strong>{shortlinkStats.unlinked}</strong></div>
              </div>

              <div className="panel" style={{ padding: 20, marginBottom: 18 }}>
                <h2>Tự động tạo Shortlink qua Link4m</h2>
                <p className="muted">
                  Lấy các License Key chưa có Shortlink, tạo trang hiển thị Key riêng
                  (<code>/key/...</code>) rồi rút gọn qua Link4m. Cần cấu hình biến môi
                  trường <code>LINK4M_API_TOKEN</code> trên Vercel trước khi dùng.
                </p>
                <div className="actions" style={{ marginTop: 10, flexWrap: "wrap" }}>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={genQuantity}
                    onChange={(e) => setGenQuantity(e.target.value)}
                    style={{ width: 120 }}
                    disabled={genRunning}
                  />
                  <button
                    type="button"
                    className="primary"
                    disabled={genRunning}
                    onClick={generateShortlinks}
                  >
                    {genRunning ? (
                      "Đang tạo..."
                    ) : (
                      <>
                        <Link2 size={15} /> Generate Shortlinks
                      </>
                    )}
                  </button>
                </div>

                {genWarning && (
                  <p className="muted" style={{ color: "var(--orange)", marginTop: 8 }}>
                    {genWarning}
                  </p>
                )}

                {genProgress.total > 0 && (
                  <div style={{ marginTop: 12 }}>
                    <div className="progress-track">
                      <div
                        className="progress-fill"
                        style={{
                          width:
                            ((genProgress.done / genProgress.total) * 100).toFixed(2) + "%",
                        }}
                      />
                    </div>
                    <p className="muted" style={{ marginTop: 6, fontSize: 12.5 }}>
                      Đã xử lý {genProgress.done}/{genProgress.total} — Thành công:{" "}
                      {genProgress.success} — Thất bại: {genProgress.fail}
                    </p>
                  </div>
                )}

                {genResults.length > 0 && (
                  <div className="table-wrap" style={{ marginTop: 12 }}>
                    <table>
                      <thead>
                        <tr>
                          <th>License Key</th>
                          <th>Kết quả</th>
                          <th>Short URL</th>
                        </tr>
                      </thead>
                      <tbody>
                        {genResults.map((r, i) => (
                          <tr key={i}>
                            <td className="mono">{r.key}</td>
                            <td>
                              {r.error ? (
                                <span className="badge revoked" title={r.error}>
                                  Thất bại
                                </span>
                              ) : (
                                <span className="badge active">Thành công</span>
                              )}
                              {r.error && (
                                <div className="muted" style={{ fontSize: 11.5, marginTop: 2 }}>
                                  {r.error}
                                </div>
                              )}
                            </td>
                            <td className="mono" style={{ maxWidth: 220, overflowWrap: "anywhere" }}>
                              {r.short_url || "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="panel" style={{ padding: 20, marginBottom: 18 }}>
                <h2>Nhập các link đã được rút gọn trước đây</h2>
                <p className="muted">Mỗi dòng theo định dạng <code>LICENSE_KEY | SHORT_URL</code>. Hệ thống chỉ ghi nhận link có sẵn, không gọi dịch vụ rút gọn. Key đã có bản ghi sẽ được bỏ qua và không bị ghi đè.</p>
                <textarea
                  value={shortlinkImport}
                  onChange={(e) => setShortlinkImport(e.target.value)}
                  placeholder={`MR0C-XXXXXX-XXXXXX-XXXXXX | https://short.example/abc\nMR0C-YYYYYY-YYYYYY-YYYYYY | https://short.example/def`}
                  rows={5}
                  style={{ width: "100%", resize: "vertical", margin: "10px 0" }}
                />
                <div className="actions">
                  <button type="button" className="primary" disabled={busy || !shortlinkImport.trim()} onClick={async () => {
                    const records = shortlinkImport.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).map((line) => {
                      const parts = line.split("|");
                      return { license_key: (parts.shift() || "").trim(), short_url: parts.join("|").trim() };
                    });
                    if (records.some((r) => !r.license_key || !r.short_url)) { flash("Sai định dạng. Dùng LICENSE_KEY | SHORT_URL.", true); return; }
                    setBusy(true);
                    const res = await fetch("/api/shortlinks", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ records }) });
                    const data = await res.json();
                    setBusy(false);
                    if (!res.ok) { flash(data.error || "Không thể nhập link.", true); return; }
                    setShortlinkImport("");
                    flash(data.message || "Đã nhập dữ liệu.");
                    loadShortlinks();
                  }}><Plus size={15} /> Lưu link đã có</button>
                  <button type="button" className="secondary" onClick={() => { setShortlinkImport(""); }}>Xóa nội dung</button>
                </div>
              </div>

              <div className="toolbar">
                <div><h2>Danh sách License và trạng thái link</h2><p className="muted">Chỉ các key chưa có bản ghi Shortlink mới nằm trong nhóm chưa liên kết.</p></div>
              </div>
              <div className="filters">
                <div className="search-box"><Search size={16} /><input placeholder="Tìm License Key..." value={shortlinkQuery} onChange={(e) => setShortlinkQuery(e.target.value)} onKeyDown={(e) => e.key === "Enter" && loadShortlinks()} /></div>
                <select value={shortlinkFilter} onChange={(e) => setShortlinkFilter(e.target.value)} style={{ width: 190 }}>
                  <option value="all">Tất cả trạng thái</option><option value="linked">Đã có link</option><option value="unlinked">Chưa có link</option>
                </select>
                <button type="button" className="secondary" onClick={loadShortlinks}><RefreshCw size={15} /> Làm mới</button>
              </div>
              <div className="table-wrap">
                <table><thead><tr><th>License Key</th><th>Trạng thái License</th><th>Trạng thái Shortlink</th><th>Short URL</th><th>Trang Key đích</th><th>Ngày ghi nhận</th><th>Thao tác</th></tr></thead>
                  <tbody>
                    {shortlinkRows.length === 0 && <tr><td colSpan={7}><div className="empty">Không có dữ liệu phù hợp.</div></td></tr>}
                    {shortlinkRows.map((row) => <tr key={row.id}>
                      <td className="mono">{row.key}</td>
                      <td><span className={"badge " + (row.status === "revoked" ? "revoked" : "active")}>{row.status}</span></td>
                      <td>
                        <span className={"badge " + (row.shortlink_status === "linked" ? "active" : "pending")}>{row.shortlink_status === "linked" ? "Đã có link" : "Chưa có link"}</span>
                        {row.source === "link4m" && <span className="badge product" style={{ marginLeft: 6 }}>Link4m</span>}
                      </td>
                      <td className="mono" style={{ maxWidth: 220, overflowWrap: "anywhere" }}>{row.short_url || "—"}</td>
                      <td className="mono" style={{ maxWidth: 220, overflowWrap: "anywhere" }}>{row.key_page_url || "—"}</td>
                      <td>{fmt(row.shortlink_created_at)}</td>
                      <td>
                        <div className="actions">
                          {row.short_url && (
                            <button type="button" className="icon-btn" title="Sao chép Shortlink" onClick={() => { navigator.clipboard.writeText(row.short_url!); flash("Đã sao chép Shortlink."); }}><Copy size={14} /></button>
                          )}
                          {row.short_url && (
                            <button type="button" className="icon-btn" title="Mở Shortlink" onClick={() => window.open(row.short_url!, "_blank", "noopener,noreferrer")}><Link2 size={14} /></button>
                          )}
                          {!row.short_url && <span className="muted">Chưa ghi nhận</span>}
                        </div>
                      </td>
                    </tr>)}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {tab === "getkey-custom" && <GetkeyCustomPanel />}

          {/* ---------- DEVICE MANAGER ---------- */}
          {tab === "devices" && (
            <>
              <div className="toolbar">
                <div>
                  <h2>Device Manager</h2>
                  <p className="muted">
                    Toàn bộ thiết bị đã đăng ký trên mọi License. Thu hồi
                    riêng từng thiết bị mà không ảnh hưởng License hay thiết
                    bị khác.
                  </p>
                </div>
              </div>

              <div className="filters">
                <div className="search-box">
                  <Search size={16} />
                  <input
                    placeholder="Tìm Device ID, tên thiết bị hoặc License Key..."
                    value={deviceQuery}
                    onChange={(e) => setDeviceQuery(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && loadDevices()}
                  />
                </div>
                <select
                  value={deviceProductFilter}
                  onChange={(e) => setDeviceProductFilter(e.target.value)}
                  style={{ width: 200 }}
                >
                  <option value="all">Tất cả sản phẩm</option>
                  {products.map((p) => (
                    <option key={p.product_id} value={p.product_id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => loadDevices()}
                >
                  <RefreshCw size={15} /> Làm mới
                </button>
              </div>

              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Device ID</th>
                      <th>Tên thiết bị</th>
                      <th>License Key</th>
                      <th>Sản phẩm</th>
                      <th>Đăng ký lúc</th>
                      <th>Xác thực cuối</th>
                      <th>Trạng thái</th>
                      <th>Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {devices.length === 0 && (
                      <tr>
                        <td colSpan={8}>
                          <div className="empty">Chưa có thiết bị nào.</div>
                        </td>
                      </tr>
                    )}
                    {devices.map((d) => (
                      <tr key={d.id}>
                        <td className="mono">{d.device_id}</td>
                        <td>{d.device_name || <span className="muted">—</span>}</td>
                        <td className="mono">{d.license_key || "—"}</td>
                        <td>
                          {d.product_ids.map((pid) => (
                            <span key={pid} className="badge product">
                              {pid}
                            </span>
                          ))}
                        </td>
                        <td>{fmt(d.first_seen_at)}</td>
                        <td>{fmt(d.last_seen_at)}</td>
                        <td>
                          <span
                            className={"badge " + (d.revoked ? "revoked" : "active")}
                          >
                            {d.revoked ? "Revoked" : "Active"}
                          </span>
                        </td>
                        <td>
                          <div className="actions">
                            <button
                              type="button"
                              className="icon-btn danger"
                              title="Thu hồi thiết bị này"
                              disabled={d.revoked}
                              onClick={() => revokeDevice(d)}
                            >
                              <ShieldOff size={14} />
                            </button>
                            <button
                              type="button"
                              className="icon-btn danger"
                              title="Thu hồi tất cả thiết bị của License này"
                              onClick={() => revokeAllDevicesOfLicense(d)}
                            >
                              <Ban size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {/* ---------- GUIDE ---------- */}
          {tab === "guide" && (
            <div className="guide-card">
              <h2>AI / Developer Integration Guide</h2>
              <p className="muted">
                Tải file hướng dẫn đầy đủ để đưa cho AI hoặc developer khi tích
                hợp license vào sản phẩm mới.
              </p>
              <ul>
                <li>API endpoint validate license</li>
                <li>Request / response JSON chuẩn</li>
                <li>Cách quản lý device_id ổn định</li>
                <li>Quy tắc bảo mật quan trọng</li>
                <li>Ví dụ code TypeScript / JavaScript</li>
              </ul>
              <div>
                <button
                  type="button"
                  className="primary"
                  onClick={downloadGuide}
                  disabled={busy}
                >
                  <Download size={17} /> DOWNLOAD AI INTEGRATION GUIDE
                </button>
              </div>
              <p className="muted" style={{ fontSize: 12 }}>
                File: <code>AI_LICENSE_INTEGRATION.txt</code>
              </p>
            </div>
          )}
        </div>
      </section>

      {/* Detail modal */}
      {detailKey && (
        <div className="modal-backdrop" onClick={() => setDetailKey(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="panel-head">
              <div>
                <h3>Chi tiết Key</h3>
                <p className="mono muted">{detailKey.key}</p>
              </div>
              <button
                type="button"
                className="plain"
                onClick={() => setDetailKey(null)}
              >
                Đóng
              </button>
            </div>
            <p className="muted" style={{ fontSize: 13 }}>
              Thiết bị đã kích hoạt: {detailKey.devices?.length ?? 0} /{" "}
              {detailKey.device_limit}
            </p>
            <div className="device-list">
              {(detailKey.devices ?? []).length === 0 && (
                <div className="empty">Chưa có thiết bị nào.</div>
              )}
              {(detailKey.devices ?? []).map((d) => (
                <div key={d.id} className="device-item">
                  <div>
                    <div className="mono">{d.device_id}</div>
                    <div className="muted" style={{ fontSize: 12 }}>
                      {d.device_name || "Unnamed device"}
                    </div>
                  </div>
                  <div className="muted" style={{ fontSize: 12, textAlign: "right" }}>
                    <div>First: {fmt(d.first_seen_at)}</div>
                    <div>Last: {fmt(d.last_seen_at)}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Renew modal */}
      {renewKey && (
        <div className="modal-backdrop" onClick={() => setRenewKey(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="panel-head">
              <div>
                <h3>Gia hạn License</h3>
                <p className="mono muted">{renewKey.key}</p>
              </div>
              <button
                type="button"
                className="plain"
                onClick={() => setRenewKey(null)}
              >
                Đóng
              </button>
            </div>
            <form onSubmit={submitRenew}>
              <div className="duration-row">
                <label>
                  Ngày
                  <input
                    type="number"
                    min={0}
                    value={rDays}
                    disabled={rPermanent}
                    onChange={(e) => setRDays(e.target.value)}
                  />
                </label>
                <label>
                  Giờ
                  <input
                    type="number"
                    min={0}
                    max={23}
                    value={rHours}
                    disabled={rPermanent}
                    onChange={(e) => setRHours(e.target.value)}
                  />
                </label>
                <label>
                  Phút
                  <input
                    type="number"
                    min={0}
                    max={59}
                    value={rMinutes}
                    disabled={rPermanent}
                    onChange={(e) => setRMinutes(e.target.value)}
                  />
                </label>
                <label>
                  Giây
                  <input
                    type="number"
                    min={0}
                    max={59}
                    value={rSeconds}
                    disabled={rPermanent}
                    onChange={(e) => setRSeconds(e.target.value)}
                  />
                </label>
              </div>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={rPermanent}
                  onChange={(e) => setRPermanent(e.target.checked)}
                />
                Đặt thành vĩnh viễn
              </label>
              <p className="muted" style={{ fontSize: 12, marginTop: 10 }}>
                Key chưa kích hoạt: cập nhật thời lượng được cấp.
                <br />
                Key còn hạn: cộng thêm vào hạn hiện tại.
                <br />
                Key hết hạn: tính từ thời điểm hiện tại.
              </p>
              <div className="form-actions">
                <button className="primary" type="submit" disabled={busy}>
                  {busy ? "Đang lưu..." : "Gia hạn"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit limit modal */}
      {editLimitKey && (
        <div className="modal-backdrop" onClick={() => setEditLimitKey(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="panel-head">
              <div>
                <h3>Đổi giới hạn thiết bị</h3>
                <p className="mono muted">{editLimitKey.key}</p>
              </div>
              <button
                type="button"
                className="plain"
                onClick={() => setEditLimitKey(null)}
              >
                Đóng
              </button>
            </div>
            <form onSubmit={submitLimit}>
              <label>
                Số thiết bị tối đa (1–1000)
                <input
                  type="number"
                  min={1}
                  max={1000}
                  value={newLimit}
                  onChange={(e) => setNewLimit(e.target.value)}
                  required
                />
              </label>
              <div className="form-actions">
                <button className="primary" type="submit" disabled={busy}>
                  {busy ? "Đang lưu..." : "Cập nhật"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
