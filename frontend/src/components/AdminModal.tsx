"use client";

import { useEffect, useState } from "react";
import {
  X,
  Dices,
  UserPlus,
  RefreshCw,
  Check,
  Lock,
  Unlock,
  KeyRound,
  Trash2,
  Copy,
  ShieldAlert,
  ScrollText,
  Users,
  Power,
} from "lucide-react";
import { apiFetch, ApiError } from "@/lib/api";
import type { AuthLogEntry, UserAccount, UserRole } from "@/lib/types";

interface AdminModalProps {
  open: boolean;
  onClose: () => void;
  currentUser: UserAccount | null;
  onNotify: (msg: string) => void;
  onAccountsChanged: () => void;
}

export function AdminModal({
  open,
  onClose,
  currentUser,
  onNotify,
  onAccountsChanged,
}: AdminModalProps) {
  const [subTab, setSubTab] = useState<"accounts" | "logs">("accounts");
  const [accounts, setAccounts] = useState<UserAccount[]>([]);
  const [authLogs, setAuthLogs] = useState<AuthLogEntry[]>([]);
  const [allowSelfRegister, setAllowSelfRegister] = useState(false);
  const [loading, setLoading] = useState(false);

  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<UserRole>("viewer");
  const [maxSessions, setMaxSessions] = useState(1);
  const [expiresAt, setExpiresAt] = useState("");
  const [note, setNote] = useState("");
  const [createdBanner, setCreatedBanner] = useState<{
    username: string;
    password: string;
    role: string;
    shareText: string;
  } | null>(null);

  async function loadAccounts() {
    setLoading(true);
    try {
      const data = await apiFetch<{
        accounts: UserAccount[];
        allow_self_register: boolean;
      }>("/api/admin/users");
      setAccounts(data.accounts || []);
      setAllowSelfRegister(Boolean(data.allow_self_register));
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : "Không tải được danh sách tài khoản");
    } finally {
      setLoading(false);
    }
  }

  async function loadAuthLogs() {
    setLoading(true);
    try {
      const data = await apiFetch<{ logs: AuthLogEntry[] }>("/api/admin/auth-logs?limit=120");
      setAuthLogs(data.logs || []);
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : "Không tải được nhật ký bảo mật");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (open) {
      setCreatedBanner(null);
      loadAccounts();
      loadAuthLogs();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  function genRandomPass() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789@#";
    let out = "TT";
    for (let i = 0; i < 8; i++) out += chars[Math.floor(Math.random() * chars.length)];
    setPassword(out);
  }

  async function toggleSelfRegister() {
    const next = !allowSelfRegister;
    try {
      await apiFetch("/api/admin/settings", {
        method: "PATCH",
        body: JSON.stringify({ allow_self_register: next }),
      });
      setAllowSelfRegister(next);
      onNotify(
        next
          ? "📝 Đã mở nhận yêu cầu đăng ký (mọi đăng ký mới vẫn phải chờ bạn duyệt)"
          : "🔒 Đã TẮT tự đăng ký — Chỉ Admin mới cấp được tài khoản!"
      );
      loadAuthLogs();
    } catch (err) {
      onNotify("Lỗi: " + (err instanceof ApiError ? err.message : "Không đổi được cài đặt"));
    }
  }

  async function handleCreate() {
    try {
      const res = await apiFetch<{ account: UserAccount }>("/api/admin/users", {
        method: "POST",
        body: JSON.stringify({
          username: username.trim(),
          display_name: displayName.trim(),
          password,
          role,
          status: "active",
          note: note.trim(),
          expires_at: expiresAt,
          max_sessions: maxSessions,
        }),
      });
      const shareText = `Link: ${window.location.origin}\nTài khoản: ${res.account.username}\nMật khẩu: ${password}`;
      setCreatedBanner({
        username: res.account.username,
        password,
        role,
        shareText,
      });
      setUsername("");
      setDisplayName("");
      setPassword("");
      setExpiresAt("");
      setNote("");
      loadAccounts();
      loadAuthLogs();
      onAccountsChanged();
      onNotify(`✅ Đã cấp tài khoản @${res.account.username}!`);
    } catch (err) {
      onNotify("Lỗi: " + (err instanceof ApiError ? err.message : "Không tạo được tài khoản"));
    }
  }

  async function handlePatch(id: number, payload: Record<string, unknown>) {
    try {
      const res = await apiFetch<{ account: UserAccount }>(`/api/admin/users/${id}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      onNotify(`Đã cập nhật @${res.account.username}`);
      loadAccounts();
      loadAuthLogs();
      onAccountsChanged();
    } catch (err) {
      onNotify("Lỗi: " + (err instanceof ApiError ? err.message : "Không cập nhật được"));
    }
  }

  async function handleKickSessions(acc: UserAccount) {
    try {
      const res = await apiFetch<{ kicked_sessions: number }>(
        `/api/admin/users/${acc.id}/revoke-sessions`,
        { method: "POST" }
      );
      onNotify(`⚡ Đã đá @${acc.username} khỏi ${res.kicked_sessions} thiết bị đang đăng nhập!`);
      loadAccounts();
      loadAuthLogs();
    } catch (err) {
      onNotify("Lỗi: " + (err instanceof ApiError ? err.message : "Không đá phiên được"));
    }
  }

  async function handleResetPass(acc: UserAccount) {
    const np = window.prompt(`Nhập mật khẩu mới cho @${acc.username} (tối thiểu 6 ký tự):`);
    if (!np) return;
    await handlePatch(acc.id, { new_password: np });
  }

  async function handleDelete(acc: UserAccount) {
    if (!window.confirm(`Xóa vĩnh viễn tài khoản @${acc.username}?`)) return;
    try {
      await apiFetch(`/api/admin/users/${acc.id}`, { method: "DELETE" });
      onNotify(`Đã xóa tài khoản @${acc.username}`);
      loadAccounts();
      loadAuthLogs();
      onAccountsChanged();
    } catch (err) {
      onNotify("Lỗi: " + (err instanceof ApiError ? err.message : "Không xóa được"));
    }
  }

  function renderEventBadge(ev: string) {
    if (ev === "login_ok")
      return <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-bold text-[10.5px]">✅ Đăng nhập</span>;
    if (ev === "login_fail" || ev === "login_blocked" || ev === "register_blocked")
      return <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 font-bold text-[10.5px]">⛔ Bị chặn / Sai MK</span>;
    if (ev === "admin_create")
      return <span className="px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 font-bold text-[10.5px]">➕ Cấp TK</span>;
    if (ev === "admin_kick")
      return <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold text-[10.5px]">⚡ Đá phiên</span>;
    return <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-bold text-[10.5px]">{ev}</span>;
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-6xl max-h-[92vh] overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl">
        {/* Header + Sub-tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-5 border-b border-slate-200">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-base font-extrabold text-slate-900">
              🛡️ Trung tâm Kiểm soát Tài khoản (Admin)
            </h2>
            <div className="inline-flex bg-slate-100 p-1 rounded-xl border border-slate-200">
              <button
                onClick={() => setSubTab("accounts")}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                  subTab === "accounts" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"
                }`}
              >
                <Users className="w-3.5 h-3.5" /> Tài khoản ({accounts.length})
              </button>
              <button
                onClick={() => {
                  setSubTab("logs");
                  loadAuthLogs();
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                  subTab === "logs" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"
                }`}
              >
                <ScrollText className="w-3.5 h-3.5" /> Nhật ký Đăng nhập ({authLogs.length})
              </button>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {subTab === "accounts" ? (
          <div className="space-y-5">
            {/* Global Registration Lock Banner */}
            <div
              className={`rounded-2xl border p-3.5 flex flex-wrap items-center justify-between gap-3 ${
                allowSelfRegister
                  ? "bg-amber-50 border-amber-200"
                  : "bg-emerald-50 border-emerald-200"
              }`}
            >
              <div className="flex items-start gap-2.5">
                <ShieldAlert
                  className={`w-5 h-5 shrink-0 mt-0.5 ${
                    allowSelfRegister ? "text-amber-600" : "text-emerald-600"
                  }`}
                />
                <div>
                  <div className="text-xs font-extrabold text-slate-900">
                    {allowSelfRegister
                      ? "📝 Đang MỞ form xin cấp tài khoản (vẫn bắt buộc chờ Admin duyệt)"
                      : "🔒 Chế độ ĐỘC QUYỀN ADMIN: Đã TẮT hoàn toàn tự đăng ký"}
                  </div>
                  <div className="text-[11.5px] text-slate-600 mt-0.5">
                    {allowSelfRegister
                      ? "Người ngoài có thể gửi yêu cầu tại /login, nhưng không thể đăng nhập trước khi bạn bấm Duyệt."
                      : "Trang /login ẩn mục Đăng ký. Chỉ duy nhất bạn (Admin) mới tạo & cấp tài khoản được ở khung bên dưới."}
                  </div>
                </div>
              </div>
              <button
                onClick={toggleSelfRegister}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer shrink-0 ${
                  allowSelfRegister
                    ? "bg-slate-900 text-white hover:bg-slate-800"
                    : "bg-white border border-slate-300 text-slate-700 hover:bg-slate-100"
                }`}
              >
                {allowSelfRegister ? "🔒 Tắt tự đăng ký ngay" : "📝 Tạm mở form xin duyệt"}
              </button>
            </div>

            {/* Form Cấp tài khoản mới */}
            <div className="rounded-2xl border border-sky-200/80 bg-sky-50/50 p-4">
              <div className="text-xs font-bold text-sky-700 mb-3 flex items-center gap-1.5">
                <UserPlus className="w-4 h-4" />
                Cấp tài khoản mới trực tiếp (kích hoạt ngay)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Username</label>
                  <input
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="vd: sale_01"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-sky-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tên hiển thị</label>
                  <input
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="vd: Nguyễn A"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-sky-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Mật khẩu</label>
                  <div className="flex gap-1">
                    <input
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="≥ 6 ký tự"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-sky-500"
                    />
                    <button
                      type="button"
                      onClick={genRandomPass}
                      title="Tạo mật khẩu ngẫu nhiên"
                      className="px-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 cursor-pointer"
                    >
                      <Dices className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Phân quyền</label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as UserRole)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
                  >
                    <option value="viewer">Viewer (Xem &amp; CRM)</option>
                    <option value="operator">Operator (Chạy Tool)</option>
                    <option value="admin">Admin (Toàn quyền)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Giới hạn thiết bị</label>
                  <select
                    value={maxSessions}
                    onChange={(e) => setMaxSessions(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
                  >
                    <option value={1}>1 máy (Chống share)</option>
                    <option value={2}>Tối đa 2 máy</option>
                    <option value={3}>Tối đa 3 máy</option>
                    <option value={5}>Tối đa 5 máy</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Hết hạn (tùy chọn)</label>
                  <input
                    type="date"
                    value={expiresAt}
                    onChange={(e) => setExpiresAt(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-3 mt-3 items-stretch sm:items-end">
                <div className="flex-1">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Ghi chú</label>
                  <input
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="vd: Team Sale ca sáng / gói 30 ngày..."
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleCreate}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#fe2c55] to-[#ff4d6d] text-white text-xs font-bold shadow-sm hover:brightness-105 transition cursor-pointer shrink-0"
                >
                  ＋ Tạo &amp; Cấp tài khoản
                </button>
              </div>

              {createdBanner && (
                <div className="mt-3 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    ✅ Đã cấp <b>@{createdBanner.username}</b> ({createdBanner.role}) — Mật khẩu:{" "}
                    <code className="px-1.5 py-0.5 rounded bg-white border border-emerald-200 text-slate-900 font-mono font-bold">
                      {createdBanner.password}
                    </code>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(createdBanner.shareText);
                      onNotify("Đã copy thông tin tài khoản để gửi khách!");
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copy gửi khách
                  </button>
                </div>
              )}
            </div>

            {/* Accounts Table */}
            <div>
              <div className="flex items-center justify-between mb-2.5">
                <span className="text-xs font-bold text-slate-800">
                  📋 Danh sách tài khoản ({accounts.length})
                </span>
                <button
                  onClick={loadAccounts}
                  disabled={loading}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs text-slate-700 font-medium cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
                  Làm mới
                </button>
              </div>

              <div className="overflow-x-auto rounded-2xl border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase text-[10.5px] border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2.5">Tài khoản</th>
                      <th className="px-3 py-2.5">Trạng thái</th>
                      <th className="px-3 py-2.5">Quyền</th>
                      <th className="px-3 py-2.5">Phiên / Giới hạn</th>
                      <th className="px-3 py-2.5">Hết hạn</th>
                      <th className="px-3 py-2.5">Đăng nhập cuối</th>
                      <th className="px-3 py-2.5">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {accounts.map((a) => {
                      const isSelf = currentUser?.id === a.id;
                      return (
                        <tr key={a.id} className="hover:bg-sky-50/50">
                          <td className="px-3 py-2.5">
                            <div className="font-bold text-slate-900">@{a.username}</div>
                            <div className="text-[11px] text-slate-500">
                              {a.display_name}
                              {a.note ? ` · ${a.note}` : ""}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            {a.status === "pending" ? (
                              <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold text-[11px]">
                                ⏳ Chờ duyệt
                              </span>
                            ) : a.status === "active" ? (
                              a.is_expired ? (
                                <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 font-bold text-[11px]">
                                  ⌛ Hết hạn
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-bold text-[11px]">
                                  ✅ Hoạt động
                                </span>
                              )
                            ) : (
                              <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 font-bold text-[11px]">
                                🔒 Đã khóa
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2.5">
                            <select
                              value={a.role}
                              disabled={isSelf}
                              onChange={(e) => handlePatch(a.id, { role: e.target.value })}
                              className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800 disabled:opacity-50"
                            >
                              <option value="viewer">Viewer</option>
                              <option value="operator">Operator</option>
                              <option value="admin">Admin</option>
                            </select>
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono text-[11px] font-bold text-sky-700">
                                {a.active_sessions || 0} online
                              </span>
                              <select
                                value={a.max_sessions || 1}
                                onChange={(e) =>
                                  handlePatch(a.id, { max_sessions: Number(e.target.value) })
                                }
                                className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] text-slate-700"
                                title="Giới hạn thiết bị cùng lúc"
                              >
                                <option value={1}>/ 1 máy</option>
                                <option value={2}>/ 2 máy</option>
                                <option value={3}>/ 3 máy</option>
                                <option value={5}>/ 5 máy</option>
                              </select>
                            </div>
                          </td>
                          <td className="px-3 py-2.5 font-mono text-slate-500">
                            {a.expires_at || "Không hạn"}
                          </td>
                          <td className="px-3 py-2.5 font-mono text-slate-500">
                            {a.last_login_at ? a.last_login_at.replace("T", " ").slice(0, 16) : "Chưa vào"}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <div className="flex items-center gap-1">
                              {isSelf ? (
                                <span className="text-[11px] text-slate-400 mr-1">(Bạn)</span>
                              ) : a.status === "pending" ? (
                                <button
                                  onClick={() => handlePatch(a.id, { status: "active" })}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
                                >
                                  <Check className="w-3 h-3" /> Duyệt
                                </button>
                              ) : a.status === "active" ? (
                                <button
                                  onClick={() => handlePatch(a.id, { status: "disabled" })}
                                  title="Khóa tài khoản"
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 hover:bg-rose-100 text-slate-700 hover:text-rose-700 cursor-pointer"
                                >
                                  <Lock className="w-3 h-3" /> Khóa
                                </button>
                              ) : (
                                <button
                                  onClick={() => handlePatch(a.id, { status: "active" })}
                                  title="Mở khóa"
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-100 hover:bg-sky-200 text-sky-800 font-semibold cursor-pointer"
                                >
                                  <Unlock className="w-3 h-3" /> Mở
                                </button>
                              )}
                              {!isSelf && (a.active_sessions || 0) > 0 && (
                                <button
                                  onClick={() => handleKickSessions(a)}
                                  title="Đăng xuất cưỡng bức khỏi mọi thiết bị"
                                  className="p-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 cursor-pointer"
                                >
                                  <Power className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                onClick={() => handleResetPass(a)}
                                title="Đặt lại mật khẩu"
                                className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer"
                              >
                                <KeyRound className="w-3.5 h-3.5" />
                              </button>
                              {!isSelf && (
                                <button
                                  onClick={() => handleDelete(a)}
                                  title="Xóa tài khoản"
                                  className="p-1.5 rounded-lg bg-slate-100 hover:bg-rose-100 text-slate-600 hover:text-rose-600 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ) : (
          /* Tab 2: Security & Login Audit Logs */
          <div>
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-bold text-slate-800">
                📜 Nhật ký Đăng nhập, Cấp tài khoản &amp; Cảnh báo sai mật khẩu
              </span>
              <button
                onClick={loadAuthLogs}
                disabled={loading}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs text-slate-700 font-medium cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
                Làm mới
              </button>
            </div>
            <div className="overflow-x-auto rounded-2xl border border-slate-200 max-h-[540px]">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-slate-50 text-slate-500 uppercase text-[10.5px] border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-2.5">Thời gian (UTC)</th>
                    <th className="px-3 py-2.5">Sự kiện</th>
                    <th className="px-3 py-2.5">Tài khoản</th>
                    <th className="px-3 py-2.5">IP</th>
                    <th className="px-3 py-2.5">Chi tiết</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {authLogs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-slate-400">
                        Chưa có bản ghi nhật ký nào.
                      </td>
                    </tr>
                  ) : (
                    authLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-sky-50/50">
                        <td className="px-3 py-2 font-mono text-slate-500 whitespace-nowrap">
                          {log.created_at.replace("T", " ").slice(0, 19)}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">{renderEventBadge(log.event_type)}</td>
                        <td className="px-3 py-2 font-bold text-slate-800">
                          {log.actor ? `@${log.actor}` : "-"}
                          {log.target && log.target !== log.actor ? ` → @${log.target}` : ""}
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-500">{log.ip_address || "-"}</td>
                        <td className="px-3 py-2 text-slate-600">{log.detail}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
