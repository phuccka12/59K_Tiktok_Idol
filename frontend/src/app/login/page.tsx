"use client";

import { useEffect, useState, FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Lock, UserPlus, LogIn, ShieldCheck, AlertCircle, CheckCircle2 } from "lucide-react";
import { apiFetch, ApiError } from "@/lib/api";
import { ThemeToggle } from "@/components/ThemeToggle";

export default function LoginPage() {
  const router = useRouter();
  const [allowSelfRegister, setAllowSelfRegister] = useState(false);
  const [mode, setMode] = useState<"login" | "register">("login");
  const [loading, setLoading] = useState(false);
  const [alert, setAlert] = useState<{ kind: "error" | "success"; msg: string } | null>(null);

  const [loginUser, setLoginUser] = useState("");
  const [loginPass, setLoginPass] = useState("");

  const [regUser, setRegUser] = useState("");
  const [regName, setRegName] = useState("");
  const [regPass, setRegPass] = useState("");
  const [regNote, setRegNote] = useState("");

  useEffect(() => {
    apiFetch<{ allow_self_register: boolean }>("/api/auth/config")
      .then((cfg) => {
        setAllowSelfRegister(Boolean(cfg.allow_self_register));
        if (!cfg.allow_self_register) setMode("login");
      })
      .catch(() => {
        setAllowSelfRegister(false);
      });
  }, []);

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setAlert(null);
    setLoading(true);
    try {
      await apiFetch("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ username: loginUser.trim(), password: loginPass }),
      });
      router.replace("/");
      router.refresh();
    } catch (err) {
      setAlert({
        kind: "error",
        msg: err instanceof ApiError ? err.message : "Không thể kết nối tới máy chủ.",
      });
    } finally {
      setLoading(false);
    }
  }

  async function handleRegister(e: FormEvent) {
    e.preventDefault();
    setAlert(null);
    setLoading(true);
    try {
      const data = await apiFetch<{ message?: string }>("/api/auth/register", {
        method: "POST",
        body: JSON.stringify({
          username: regUser.trim(),
          display_name: regName.trim(),
          password: regPass,
          note: regNote.trim(),
        }),
      });
      setAlert({
        kind: "success",
        msg: data.message || "Đã gửi yêu cầu đăng ký! Vui lòng chờ Admin duyệt.",
      });
      setRegUser("");
      setRegName("");
      setRegPass("");
      setRegNote("");
    } catch (err) {
      setAlert({
        kind: "error",
        msg: err instanceof ApiError ? err.message : "Không thể gửi yêu cầu đăng ký.",
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center p-5 relative">
      <div className="fixed top-4 right-4">
        <ThemeToggle />
      </div>
      <div className="w-full max-w-[440px] rounded-3xl border border-slate-200/90 bg-white p-8 shadow-[0_20px_50px_rgba(15,23,42,0.08)]">
        {/* Brand */}
        <div className="flex items-center gap-3.5 mb-6">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#fe2c55] via-[#ff5c7c] to-[#0ea5e9] flex items-center justify-center shadow-lg shadow-[#fe2c55]/25">
            <ShieldCheck className="w-6 h-6 text-white" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
              TikTok Live Studio
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Hệ thống nội bộ · Tài khoản do Admin trực tiếp cấp
            </p>
          </div>
        </div>

        {/* Mode Tabs (only show Register tab if Admin explicitly enabled it) */}
        {allowSelfRegister ? (
          <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200/80 mb-5">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setAlert(null);
              }}
              className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg text-xs font-bold transition cursor-pointer ${
                mode === "login"
                  ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              <LogIn className="w-3.5 h-3.5 text-[#fe2c55]" />
              Đăng nhập
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setAlert(null);
              }}
              className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg text-xs font-bold transition cursor-pointer ${
                mode === "register"
                  ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              <UserPlus className="w-3.5 h-3.5 text-sky-500" />
              Xin cấp tài khoản
            </button>
          </div>
        ) : (
          <div className="mb-5 px-3.5 py-2.5 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-800 font-semibold flex items-center gap-2">
            <Lock className="w-4 h-4 shrink-0 text-sky-600" />
            <span>Chế độ bảo mật: Chỉ Admin được cấp tài khoản.</span>
          </div>
        )}

        {/* Alert */}
        {alert && (
          <div
            className={`flex items-start gap-2.5 rounded-xl p-3.5 text-xs leading-relaxed mb-4 border ${
              alert.kind === "error"
                ? "bg-rose-50 border-rose-200 text-rose-700"
                : "bg-emerald-50 border-emerald-200 text-emerald-700"
            }`}
          >
            {alert.kind === "error" ? (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-500" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-500" />
            )}
            <span className="font-medium">{alert.msg}</span>
          </div>
        )}

        {mode === "login" || !allowSelfRegister ? (
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Tên đăng nhập
              </label>
              <input
                type="text"
                value={loginUser}
                onChange={(e) => setLoginUser(e.target.value)}
                placeholder="Nhập username do Admin cấp..."
                autoComplete="username"
                required
                className="w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 outline-none focus:bg-white focus:border-sky-500 focus:ring-4 focus:ring-sky-500/15 transition"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Mật khẩu
              </label>
              <input
                type="password"
                value={loginPass}
                onChange={(e) => setLoginPass(e.target.value)}
                placeholder="••••••••"
                autoComplete="current-password"
                required
                className="w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 outline-none focus:bg-white focus:border-sky-500 focus:ring-4 focus:ring-sky-500/15 transition"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl font-bold text-sm text-white bg-gradient-to-r from-[#fe2c55] to-[#ff4d6d] shadow-md shadow-[#fe2c55]/25 hover:brightness-105 active:scale-[0.99] transition disabled:opacity-60 cursor-pointer"
            >
              {loading ? "Đang xác thực..." : "Đăng nhập vào hệ thống"}
            </button>
          </form>
        ) : (
          <form onSubmit={handleRegister} className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Tên đăng nhập mong muốn
              </label>
              <input
                type="text"
                value={regUser}
                onChange={(e) => setRegUser(e.target.value)}
                placeholder="vd: sale_nam01 (chữ thường, số, ., _)"
                required
                className="w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 outline-none focus:bg-white focus:border-sky-500 focus:ring-4 focus:ring-sky-500/15 transition"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Tên hiển thị
              </label>
              <input
                type="text"
                value={regName}
                onChange={(e) => setRegName(e.target.value)}
                placeholder="vd: Nguyễn Văn Nam"
                required
                className="w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 outline-none focus:bg-white focus:border-sky-500 focus:ring-4 focus:ring-sky-500/15 transition"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Mật khẩu (tối thiểu 6 ký tự)
              </label>
              <input
                type="password"
                value={regPass}
                onChange={(e) => setRegPass(e.target.value)}
                placeholder="Tối thiểu 6 ký tự"
                minLength={6}
                required
                className="w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 outline-none focus:bg-white focus:border-sky-500 focus:ring-4 focus:ring-sky-500/15 transition"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Ghi chú gửi Admin (tùy chọn)
              </label>
              <input
                type="text"
                value={regNote}
                onChange={(e) => setRegNote(e.target.value)}
                placeholder="vd: Team Sale ca tối - xin duyệt tài khoản"
                className="w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 outline-none focus:bg-white focus:border-sky-500 focus:ring-4 focus:ring-sky-500/15 transition"
              />
              <p className="text-[11.5px] text-slate-500 mt-1.5 leading-relaxed">
                ⚠️ Tài khoản sau khi gửi sẽ ở trạng thái <b className="text-amber-600">Chờ duyệt</b>. Bạn chỉ đăng nhập được sau khi Admin phê duyệt.
              </p>
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl font-bold text-sm text-white bg-gradient-to-r from-[#fe2c55] to-[#ff4d6d] shadow-md shadow-[#fe2c55]/25 hover:brightness-105 active:scale-[0.99] transition disabled:opacity-60 cursor-pointer"
            >
              {loading ? "Đang gửi yêu cầu..." : "Gửi yêu cầu đăng ký"}
            </button>
          </form>
        )}

        <div className="mt-6 pt-4 border-t border-slate-200/80 flex items-center justify-center gap-1.5 text-[11.5px] text-slate-500">
          <Lock className="w-3.5 h-3.5 text-sky-500" />
          <span>Bảo vệ chống dò mật khẩu · Liên hệ Admin để cấp/mở quyền</span>
        </div>
      </div>
    </main>
  );
}
