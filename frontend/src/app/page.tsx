"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Bell,
  BellOff,
  CheckCircle2,
  Crosshair,
  Flame,
  Gift,
  KeyRound,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  Plus,
  Radar,
  Radio,
  RefreshCw,
  Shield,
  Sliders,
  Sparkles,
  Square,
  Trophy,
  Users,
  Gem,
  X,
} from "lucide-react";
import { apiFetch, ApiError, formatNumber, playWhaleChime } from "@/lib/api";
import { installChatTransStudioListener, launchVipOutreach } from "@/lib/chattransBridge";
import type { AppState, RecentGift } from "@/lib/types";
import { ControlPanel } from "@/components/ControlPanel";
import { GiftsTab } from "@/components/GiftsTab";
import { UsersTab } from "@/components/UsersTab";
import { LeadsTab } from "@/components/LeadsTab";
import { IdolsTab } from "@/components/IdolsTab";
import { ContactedTab } from "@/components/ContactedTab";
import { SoloRoomTab } from "@/components/SoloRoomTab";
import { LiveRadarTab } from "@/components/LiveRadarTab";
import { ProfileModal } from "@/components/ProfileModal";
import { AdminModal } from "@/components/AdminModal";
import { ChangePasswordModal } from "@/components/ChangePasswordModal";
import { UserAvatar } from "@/components/Badges";
import { ThemeToggle } from "@/components/ThemeToggle";

type NavId = "gifts" | "leads" | "users" | "contacted" | "idols" | "radar" | "solo" | "crawl";

interface WhaleToast {
  id: number;
  gift: RecentGift;
  isDemo?: boolean;
}

const NAV_META: Record<NavId, { title: string; subtitle: string }> = {
  gifts: {
    title: "Đập quà Realtime",
    subtitle: "Bảng xếp hạng đại gia & luồng thả quà trực tiếp từng giây",
  },
  leads: {
    title: "Khách hàng tiềm năng",
    subtitle: "Chấm điểm 0–100, lọc theo quốc gia, Bio liên hệ & nhắn tin nhanh",
  },
  users: {
    title: "Danh sách User lọc & CRM",
    subtitle: "User công khai Lv.18–50 (mặc định mới bắt nhất lên đầu)",
  },
  contacted: {
    title: "Lịch sử Khách Đã Nhắn",
    subtitle: "Theo dõi toàn bộ user/đại gia team đã nhắn để tránh nhắn trùng",
  },
  idols: {
    title: "Xếp hạng Idol & Top Phòng",
    subtitle: "Thống kê phòng nổ nhiều xu nhất & Top đóng góp trong từng phiên",
  },
  radar: {
    title: "Radar Săn LIVE Đông Người Xem",
    subtitle: "Tự động dò số người đang xem (Viewers), gom phòng Đối thủ PK & săn link LIVE mới",
  },
  solo: {
    title: "Crawl Riêng Từng Phòng (1-Click)",
    subtitle: "Dán link 1 phòng TikTok LIVE bất kỳ để bắt trực tiếp Đại Gia & quà nổ riêng phòng đó",
  },
  crawl: {
    title: "Điều khiển Crawl 24/7",
    subtitle: "Quản lý danh sách link live, ưu tiên phòng mỏ vàng & nhật ký kết nối",
  },
};

export default function DashboardPage() {
  const router = useRouter();
  const [state, setState] = useState<AppState | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [linksText, setLinksText] = useState("");
  const [quickLink, setQuickLink] = useState("");
  const [lastUpdated, setLastUpdated] = useState("");
  const [crawlBusy, setCrawlBusy] = useState(false);
  const initialLinksSet = useRef(false);

  const [activeNav, setActiveNav] = useState<NavId>("gifts");
  const [roomFilter, setRoomFilter] = useState("");
  const [soloBadge, setSoloBadge] = useState<string | null>(null);
  const [soloJumpRoom, setSoloJumpRoom] = useState("");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [sseConnected, setSseConnected] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("tt_studio_sidebar_collapsed");
      if (saved === "1") setSidebarCollapsed(true);
    } catch {
      // ignore
    }
  }, []);

  const toggleSidebar = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem("tt_studio_sidebar_collapsed", next ? "1" : "0");
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
        e.preventDefault();
        toggleSidebar();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toggleSidebar]);

  const [alertSound, setAlertSound] = useState(true);
  const [whaleThreshold, setWhaleThreshold] = useState(500);
  useEffect(() => {
    try {
      const savedSound = localStorage.getItem("tt_whale_sound");
      if (savedSound !== null) setAlertSound(savedSound === "1");
      const savedThr = Number(localStorage.getItem("tt_whale_threshold"));
      if (!Number.isNaN(savedThr) && savedThr >= 0) setWhaleThreshold(savedThr);
    } catch {
      // ignore
    }
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem("tt_whale_sound", alertSound ? "1" : "0");
      localStorage.setItem("tt_whale_threshold", String(whaleThreshold));
    } catch {
      // ignore
    }
  }, [alertSound, whaleThreshold]);
  const [whaleMenuOpen, setWhaleMenuOpen] = useState(false);
  const [whaleAlerts, setWhaleAlerts] = useState<WhaleToast[]>([]);
  const [ticker, setTicker] = useState<RecentGift[]>([]);
  const [liveGiftSignal, setLiveGiftSignal] = useState<RecentGift | null>(null);

  const [tabCounts, setTabCounts] = useState({ gifts: 0, users: 0, leads: 0 });
  const handleGiftsCount = useCallback(
    (c: number) => setTabCounts((p) => (p.gifts === c ? p : { ...p, gifts: c })),
    []
  );
  const handleLeadsCount = useCallback(
    (c: number) => setTabCounts((p) => (p.leads === c ? p : { ...p, leads: c })),
    []
  );
  const handleUsersCount = useCallback(
    (c: number) => setTabCounts((p) => (p.users === c ? p : { ...p, users: c })),
    []
  );
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [adminOpen, setAdminOpen] = useState(false);
  const [changePwOpen, setChangePwOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState("");
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const notify = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMsg(""), 3400);
  }, []);

  const copyText = useCallback(
    (txt: string) => {
      navigator.clipboard.writeText(txt);
      const preview = txt.length > 36 ? txt.slice(0, 36) + "..." : txt;
      notify(`📋 Đã copy: ${preview}`);
    },
    [notify]
  );

  const pushWhaleAlert = useCallback(
    (gift: RecentGift, isDemo = false) => {
      if (alertSound) playWhaleChime(gift.total_coins);
      const id = Date.now() + Math.random();
      setWhaleAlerts((prev) => [{ id, gift, isDemo }, ...prev].slice(0, 3));
      setTimeout(() => {
        setWhaleAlerts((prev) => prev.filter((a) => a.id !== id));
      }, 6500);
    },
    [alertSound]
  );

  const loadState = useCallback(async (withLogsArg: boolean | unknown = true) => {
    const withLogs = typeof withLogsArg === "boolean" ? withLogsArg : true;
    try {
      const url = withLogs || !initialLinksSet.current ? "/api/state" : "/api/state?include_logs=false";
      const data = await apiFetch<AppState>(url);
      setState((prev) => ({
        ...data,
        logs: withLogs || !prev ? data.logs : prev.logs,
      }));
      setAuthChecked(true);
      setLastUpdated(new Date().toLocaleTimeString("vi-VN"));
      if (!initialLinksSet.current && data.idols_text) {
        setLinksText(data.idols_text);
        initialLinksSet.current = true;
      }
      setTabCounts((prev) => {
        const nextUsers = data.stats.db_total || prev.users;
        const nextGifts = data.stats.unique_gifters || prev.gifts;
        if (prev.users === nextUsers && prev.gifts === nextGifts) return prev;
        return { ...prev, users: nextUsers, gifts: nextGifts };
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.replace("/login");
      }
    }
  }, [router]);

  useEffect(() => {
    loadState(true);
    const timer = setInterval(() => {
      if (document.visibilityState === "hidden") return;
      loadState(false);
    }, 6000);
    return () => clearInterval(timer);
  }, [loadState]);

  useEffect(() => {
    return installChatTransStudioListener(() => {
      loadState(false);
    });
  }, [loadState]);

  const whaleThresholdRef = useRef(whaleThreshold);
  const pushWhaleRef = useRef(pushWhaleAlert);
  useEffect(() => {
    whaleThresholdRef.current = whaleThreshold;
  }, [whaleThreshold]);
  useEffect(() => {
    pushWhaleRef.current = pushWhaleAlert;
  }, [pushWhaleAlert]);

  useEffect(() => {
    if (!authChecked) return;
    const es = new EventSource("/api/stream");
    es.addEventListener("connected", () => setSseConnected(true));
    es.onerror = () => setSseConnected(false);

    es.addEventListener("gift", (ev) => {
      try {
        const g = JSON.parse((ev as MessageEvent).data) as RecentGift;
        setLiveGiftSignal(g);
        setTicker((prev) => [g, ...prev].slice(0, 10));
        if (whaleThresholdRef.current > 0 && g.total_coins >= whaleThresholdRef.current) {
          pushWhaleRef.current(g, false);
        }
      } catch {
        // ignore
      }
    });

    es.addEventListener("log", (ev) => {
      try {
        const payload = JSON.parse((ev as MessageEvent).data) as { line?: string };
        if (payload.line) {
          setState((prev) =>
            prev ? { ...prev, logs: [...prev.logs.slice(-149), payload.line!] } : prev
          );
        }
      } catch {
        // ignore
      }
    });

    return () => {
      es.close();
    };
  }, [authChecked]);

  async function handleQuickToggleCrawl() {
    if (!state) return;
    setCrawlBusy(true);
    try {
      if (state.running) {
        await apiFetch("/api/stop", { method: "POST" });
        notify("■ Đã dừng và lưu toàn bộ dữ liệu!");
      } else {
        const data = await apiFetch<{ count: number }>("/api/start", {
          method: "POST",
          body: JSON.stringify({
            links: linksText,
            min_level: 18,
            max_level: 50,
            region_mode: "foreign_strict",
            verified_public_only: true,
            auto_pk: true,
            watch_clipboard: true,
            continuous_rotate: true,
            room_max_minutes: 30,
            max_rooms: 5,
            sign_api_key: "",
          }),
        });
        notify(`▶ Đã bật Crawl xoay vòng ${data.count} idol!`);
      }
      await loadState();
    } catch (err) {
      notify("Lỗi: " + (err instanceof ApiError ? err.message : "Thao tác thất bại"));
    } finally {
      setCrawlBusy(false);
    }
  }

  async function handleQuickAddLink() {
    const val = quickLink.trim();
    if (!val) return;
    try {
      const data = await apiFetch<{ count: number }>("/api/add-links", {
        method: "POST",
        body: JSON.stringify({ links: val }),
      });
      setQuickLink("");
      notify(`＋ Đã thêm nhanh ${data.count} phòng vào bể LIVE!`);
      loadState();
    } catch (err) {
      notify("Lỗi: " + (err instanceof ApiError ? err.message : "Không thêm được link"));
    }
  }

  async function handleLogout() {
    await apiFetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    router.replace("/login");
  }

  function triggerDemoWhale() {
    setWhaleMenuOpen(false);
    pushWhaleAlert(
      {
        user_id: "demo",
        username: "king_whale_jp",
        nickname: "King Whale 🇯🇵",
        profile_url: "https://www.tiktok.com",
        gifter_level: 34,
        nationality_status: "foreign_confirmed",
        detected_country: "JP",
        idol_username: "glamgirls_27",
        gift_id: 1,
        gift_name: "Universe",
        repeat_count: 1,
        unit_coins: 5000,
        total_coins: 5000,
        est_usd: 25,
        sent_at: new Date().toISOString(),
      },
      true
    );
  }

  if (!authChecked || !state) {
    return (
      <div className="min-h-screen flex items-center justify-center text-slate-500 text-sm">
        <div className="flex items-center gap-2.5 bg-white px-5 py-3 rounded-2xl border border-slate-200 shadow-sm">
          <span className="w-2.5 h-2.5 rounded-full bg-sky-500 animate-ping" />
          Đang tải không gian làm việc...
        </div>
      </div>
    );
  }

  const user = state.current_user;
  const isAdmin = user?.role === "admin";
  const canOperate = user?.role === "admin" || user?.role === "operator";
  const s = state.stats;

  const navItems: Array<{
    id: NavId;
    label: string;
    icon: typeof Gift;
    badge?: number | string | null;
    hidden?: boolean;
  }> = [
    { id: "gifts", label: "Đập quà Realtime", icon: Gift, badge: tabCounts.gifts },
    { id: "leads", label: "Khách tiềm năng", icon: Gem, badge: tabCounts.leads || null },
    { id: "users", label: "User lọc & CRM", icon: Users, badge: tabCounts.users },
    { id: "contacted", label: "Đã nhắn tin", icon: CheckCircle2, badge: s.crm_contacted_total ?? s.contacted_count },
    { id: "idols", label: "Xếp hạng Idol", icon: Trophy, badge: null },
    {
      id: "radar",
      label: "Radar Săn LIVE",
      icon: Radar,
      badge: "HOT",
    },
    {
      id: "solo",
      label: "Crawl Phòng Lẻ",
      icon: Crosshair,
      badge: soloBadge,
    },
    {
      id: "crawl",
      label: "Điều khiển 24/7",
      icon: Sliders,
      badge: state.running ? `${state.active_idols.length} LIVE` : null,
      hidden: !canOperate,
    },
  ];

  const meta = NAV_META[activeNav];

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200/90">
      {/* Logo */}
      <div className="h-16 px-4 flex items-center justify-between border-b border-slate-100 shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#fe2c55] via-[#ff5c7c] to-[#0ea5e9] flex items-center justify-center shadow-sm">
            <Sparkles className="w-4 h-4 text-white" />
          </div>
          <div className="leading-tight">
            <div className="text-sm font-extrabold text-slate-900 tracking-tight">TikTok Studio</div>
            <div className="text-[10.5px] text-slate-400 font-medium">Live Analytics &amp; CRM</div>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={toggleSidebar}
            title="Ẩn thanh bên (Ctrl+B)"
            aria-label="Ẩn thanh bên"
            className="hidden lg:inline-flex p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
          >
            <PanelLeftClose className="w-4 h-4" />
          </button>
          <button
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        <div className="px-2.5 pb-1.5 text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
          Không gian làm việc
        </div>
        {navItems
          .filter((item) => !item.hidden)
          .map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setActiveNav(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                  active
                    ? "bg-slate-900 text-white shadow-sm"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className={`w-4 h-4 ${active ? "text-sky-300" : "text-slate-400"}`} />
                  {item.label}
                </span>
                {item.badge !== null && item.badge !== undefined && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                      active
                        ? "bg-white/20 text-white"
                        : typeof item.badge === "string"
                          ? "bg-emerald-100 text-emerald-700"
                          : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}

        {isAdmin && (
          <div className="pt-4">
            <div className="px-2.5 pb-1.5 text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
              Quản trị hệ thống
            </div>
            <button
              onClick={() => {
                setAdminOpen(true);
                setMobileMenuOpen(false);
              }}
              className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-bold text-slate-700 hover:bg-sky-50 hover:text-sky-700 transition cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                <Shield className="w-4 h-4 text-sky-600" />
                Quản lý Tài khoản
              </span>
              {state.pending_accounts > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-[#fe2c55] text-white text-[10px] font-extrabold">
                  {state.pending_accounts} chờ
                </span>
              )}
            </button>
          </div>
        )}
      </nav>

      {/* Sidebar Live Crawl Quick Widget */}
      {canOperate && (
        <div className="mx-3 mb-3 p-3 rounded-2xl bg-slate-50 border border-slate-200/90 space-y-2.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-bold text-slate-700 flex items-center gap-1.5">
              <span
                className={`w-2 h-2 rounded-full ${
                  state.running ? "bg-emerald-500 animate-pulse-dot" : "bg-slate-400"
                }`}
              />
              {state.running ? `Đang nghe ${state.active_idols.length} phòng` : "Crawler đang dừng"}
            </span>
            <span className="font-mono text-slate-400">bể {state.pool_size}</span>
          </div>
          <button
            disabled={crawlBusy}
            onClick={handleQuickToggleCrawl}
            className={`w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer disabled:opacity-60 ${
              state.running
                ? "bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200"
                : "bg-gradient-to-r from-[#fe2c55] to-[#ff4d6d] text-white shadow-sm hover:brightness-105"
            }`}
          >
            {state.running ? (
              <>
                <Square className="w-3.5 h-3.5" /> Dừng &amp; Lưu
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" /> Chạy Crawl 24/7
              </>
            )}
          </button>
        </div>
      )}

      {/* User Account Footer */}
      {user && (
        <div className="p-3 border-t border-slate-100 flex items-center justify-between gap-2 bg-slate-50/50">
          <div className="flex items-center gap-2 min-w-0">
            <UserAvatar username={user.username} size="sm" />
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900 truncate">@{user.username}</div>
              <div className="text-[10px] font-bold uppercase text-sky-600">{user.role}</div>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              onClick={() => setChangePwOpen(true)}
              title="Đổi mật khẩu"
              className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={handleLogout}
              title="Đăng xuất"
              className="p-1.5 rounded-lg hover:bg-rose-100 text-slate-500 hover:text-rose-600 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#f4f7fb]">
      {/* Desktop Collapsible Left Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 sticky top-0 h-screen overflow-hidden transition-all duration-200 ease-out ${
          sidebarCollapsed ? "w-0 opacity-0 pointer-events-none" : "w-[238px] opacity-100"
        }`}
      >
        <div className="w-[238px] h-full">{sidebarContent}</div>
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-slate-900/40 backdrop-blur-[2px] flex"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileMenuOpen(false);
          }}
        >
          <div className="w-[260px] h-full shadow-2xl">{sidebarContent}</div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Minimal, Crisp Top Bar (56px) */}
        <header className="sticky top-0 z-30 h-16 bg-white/90 backdrop-blur-md border-b border-slate-200/90 px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-xl bg-slate-100 text-slate-700 cursor-pointer"
              title="Mở menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <button
              onClick={toggleSidebar}
              title={sidebarCollapsed ? "Mở thanh bên (Ctrl+B)" : "Ẩn thanh bên (Ctrl+B)"}
              aria-label={sidebarCollapsed ? "Mở thanh bên" : "Ẩn thanh bên"}
              className={`hidden lg:inline-flex items-center justify-center p-2 rounded-xl border transition cursor-pointer shrink-0 ${
                sidebarCollapsed
                  ? "bg-sky-50 border-sky-200 text-sky-700 hover:bg-sky-100"
                  : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              }`}
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-sm sm:text-base font-extrabold text-slate-900 truncate">
                  {meta.title}
                </h1>
                <span
                  className={`hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold ${
                    sseConnected
                      ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                      : "bg-amber-50 text-amber-700 border border-amber-200"
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      sseConnected ? "bg-emerald-500 animate-pulse-dot" : "bg-amber-500"
                    }`}
                  />
                  {sseConnected ? "Live" : "Connecting"}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 truncate hidden sm:block">
                {meta.subtitle}
                {lastUpdated && <span className="ml-2 font-mono text-slate-400">· {lastUpdated}</span>}
              </p>
            </div>
          </div>

          {/* Center Quick Add Room Bar (for Admin/Operator) */}
          {canOperate && (
            <div className="hidden md:flex items-center gap-1.5 flex-1 max-w-md mx-2">
              <input
                value={quickLink}
                onChange={(e) => setQuickLink(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleQuickAddLink();
                }}
                placeholder="⚡ Dán nhanh 1 link TikTok LIVE rồi Enter..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 placeholder-slate-400 outline-none focus:bg-white focus:border-sky-500 focus:ring-2 focus:ring-sky-500/15"
              />
              <button
                onClick={handleQuickAddLink}
                title="Thêm phòng nóng"
                className="p-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white cursor-pointer shrink-0"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Right Compact Controls */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Whale Alert Popover */}
            <div className="relative">
              <button
                onClick={() => setWhaleMenuOpen((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-bold cursor-pointer ${
                  whaleThreshold > 0
                    ? "bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100"
                    : "bg-slate-100 border-slate-200 text-slate-500"
                }`}
                title="Cài đặt thông báo nổ đơn to"
              >
                {alertSound ? <Bell className="w-3.5 h-3.5" /> : <BellOff className="w-3.5 h-3.5" />}
                <span className="hidden sm:inline">
                  {whaleThreshold > 0 ? `≥ ${formatNumber(whaleThreshold)} xu` : "Tắt báo"}
                </span>
              </button>

              {whaleMenuOpen && (
                <div className="absolute right-0 mt-2 w-60 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xl z-40 space-y-3">
                  <div className="text-xs font-extrabold text-slate-900">🔔 Thông báo nổ đơn to</div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      Mốc xu kích hoạt popup
                    </label>
                    <select
                      value={whaleThreshold}
                      onChange={(e) => setWhaleThreshold(Number(e.target.value))}
                      className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 font-semibold"
                    >
                      <option value={100}>≥ 100 xu</option>
                      <option value={500}>≥ 500 xu</option>
                      <option value={1000}>≥ 1,000 xu</option>
                      <option value={5000}>≥ 5,000 xu</option>
                      <option value={0}>Tắt thông báo</option>
                    </select>
                  </div>
                  <label className="flex items-center justify-between text-xs text-slate-700 font-medium cursor-pointer">
                    <span>Âm thanh ting-ting</span>
                    <input
                      type="checkbox"
                      checked={alertSound}
                      onChange={(e) => setAlertSound(e.target.checked)}
                      className="accent-amber-500 w-4 h-4"
                    />
                  </label>
                  <button
                    onClick={triggerDemoWhale}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-xs font-bold text-amber-800 cursor-pointer"
                  >
                    <Flame className="w-3.5 h-3.5" /> Xem thử thông báo
                  </button>
                </div>
              )}
            </div>

            <ThemeToggle />

            <button
              onClick={loadState}
              title="Làm mới số liệu"
              className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>
        </header>

        {/* Workspace Body */}
        <main className="flex-1 p-4 sm:p-5 space-y-4 max-w-[1520px] w-full mx-auto">
          {/* Live Gift Ticker (only when live drops arrive) */}
          {ticker.length > 0 && (
            <div className="flex items-center gap-2.5 px-3.5 py-2 rounded-2xl bg-white border border-slate-200 shadow-sm overflow-x-auto">
              <span className="shrink-0 px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 text-[10.5px] font-extrabold">
                ⚡ Vừa thả
              </span>
              <div className="flex items-center gap-2">
                {ticker.map((item, i) => (
                  <button
                    key={`${item.user_id}-${item.sent_at}-${i}`}
                    onClick={() => setSelectedUserId(item.user_id)}
                    className="shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-50 border border-slate-200 hover:border-sky-400 text-xs cursor-pointer"
                  >
                    <UserAvatar username={item.username} avatarUrl={item.avatar_url} size="sm" />
                    <span className="font-bold text-slate-900">@{item.username}</span>
                    <span className="text-amber-700 font-semibold">
                      {item.gift_name} ×{item.repeat_count}
                    </span>
                    <span className="font-mono text-emerald-700 font-bold">
                      {formatNumber(item.total_coins)} xu
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Slim 4-Card Summary Strip (always crisp, never pushes tables off screen) */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-2xl bg-white border border-slate-200/90 px-4 py-3 shadow-sm flex items-center justify-between">
              <div>
                <div className="text-[11px] font-semibold text-slate-500">Tổng Xu ghi nhận</div>
                <div className="text-xl font-extrabold font-mono text-amber-600 mt-0.5">
                  {formatNumber(s.total_gift_coins)}
                </div>
                <div className="text-[11px] text-slate-400">
                  ~${((s.total_gift_coins || 0) * 0.005).toFixed(2)} · {formatNumber(s.unique_gifters)} đại gia
                </div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-amber-50 flex items-center justify-center text-lg">🪙</div>
            </div>

            <div className="rounded-2xl bg-white border border-slate-200/90 px-4 py-3 shadow-sm flex items-center justify-between">
              <div>
                <div className="text-[11px] font-semibold text-slate-500">User công khai Lv.18–50</div>
                <div className="text-xl font-extrabold font-mono text-emerald-600 mt-0.5">
                  {formatNumber(s.db_total)}
                </div>
                <div className="text-[11px] text-slate-400">
                  Hôm nay +{formatNumber(s.today_count)} · Có Bio: {formatNumber(s.has_contact_count)}
                </div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-emerald-50 flex items-center justify-center text-lg">👤</div>
            </div>

            <div className="rounded-2xl bg-white border border-slate-200/90 px-4 py-3 shadow-sm flex items-center justify-between">
              <div>
                <div className="text-[11px] font-semibold text-slate-500">Chưa nhắn tin (CRM)</div>
                <div className="text-xl font-extrabold font-mono text-sky-600 mt-0.5">
                  {formatNumber(s.uncontacted_count)}
                </div>
                <div className="text-[11px] text-slate-400">
                  Đã nhắn: {formatNumber(s.contacted_count)} người
                </div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-sky-50 flex items-center justify-center text-lg">📩</div>
            </div>

            <div
              onClick={() => canOperate && setActiveNav("crawl")}
              className={`rounded-2xl bg-white border border-slate-200/90 px-4 py-3 shadow-sm flex items-center justify-between ${
                canOperate ? "cursor-pointer hover:border-sky-300 transition" : ""
              }`}
            >
              <div>
                <div className="text-[11px] font-semibold text-slate-500">Phòng đang theo dõi</div>
                <div className="text-xl font-extrabold font-mono text-[#fe2c55] mt-0.5">
                  {state.active_idols.length}{" "}
                  <span className="text-xs font-semibold text-slate-400">/ bể {state.pool_size}</span>
                </div>
                <div className="text-[11px] text-slate-400">
                  Đã quét {formatNumber(s.total_events)} sự kiện
                </div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-rose-50 flex items-center justify-center">
                <Radio className={`w-5 h-5 ${state.running ? "text-emerald-500 animate-pulse" : "text-rose-500"}`} />
              </div>
            </div>
          </div>

          {/* Quick Live Room Filter Strip (1-Click filter by any currently LIVE room!) */}
          {(state.active_idols.length > 0 || roomFilter) &&
            activeNav !== "crawl" &&
            activeNav !== "solo" &&
            activeNav !== "radar" && (
            <div className="flex flex-wrap items-center gap-1.5 px-3.5 py-2 rounded-2xl bg-white border border-slate-200 shadow-sm text-xs">
              <span className="font-extrabold text-slate-600 mr-1">📺 Lọc nhanh Room đang LIVE:</span>
              <button
                type="button"
                onClick={() => setRoomFilter("")}
                className={`px-2.5 py-1 rounded-full font-bold border transition cursor-pointer ${
                  !roomFilter
                    ? "bg-slate-900 text-white border-slate-900"
                    : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                }`}
              >
                Tất cả
              </button>
              {state.active_idols.map((room) => {
                const isSelected = roomFilter.toLowerCase() === room.toLowerCase();
                const vc = state.active_room_viewers?.[room.toLowerCase()] || 0;
                return (
                  <button
                    key={room}
                    type="button"
                    onClick={() => setRoomFilter(isSelected ? "" : room)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-bold border transition cursor-pointer ${
                      isSelected
                        ? "bg-rose-600 text-white border-rose-600 shadow-xs"
                        : "bg-emerald-50/70 text-emerald-800 border-emerald-200 hover:bg-emerald-100"
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        isSelected ? "bg-white" : "bg-emerald-500 animate-pulse"
                      }`}
                    />
                    @{room}
                    {vc > 0 && (
                      <span
                        className={`font-mono text-[10.5px] ${
                          isSelected ? "text-rose-100" : "text-emerald-600"
                        }`}
                      >
                        · 👥 {formatNumber(vc)}
                      </span>
                    )}
                  </button>
                );
              })}
              {roomFilter &&
                !state.active_idols.some((a) => a.toLowerCase() === roomFilter.toLowerCase()) && (
                  <button
                    type="button"
                    onClick={() => setRoomFilter("")}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-bold bg-rose-600 text-white border border-rose-600 cursor-pointer"
                    title="Bấm để bỏ lọc phòng"
                  >
                    @{roomFilter} ✕
                  </button>
                )}
            </div>
          )}

          {/* Active Workspace View */}
          {activeNav === "gifts" && (
            <GiftsTab
              liveGiftSignal={liveGiftSignal}
              roomFilter={roomFilter}
              onRoomFilterChange={setRoomFilter}
              onSelectGifter={setSelectedUserId}
              onCopy={copyText}
              onNotify={notify}
              onCountChange={handleGiftsCount}
            />
          )}
          {activeNav === "leads" && (
            <LeadsTab
              canOperate={canOperate}
              roomFilter={roomFilter}
              onRoomFilterChange={setRoomFilter}
              onSelectGifter={setSelectedUserId}
              onCopy={copyText}
              onNotify={notify}
              onCountChange={handleLeadsCount}
            />
          )}
          {activeNav === "users" && (
            <UsersTab
              isAdmin={isAdmin}
              roomFilter={roomFilter}
              onRoomFilterChange={setRoomFilter}
              onSelectGifter={setSelectedUserId}
              onCopy={copyText}
              onNotify={notify}
              onCountChange={handleUsersCount}
            />
          )}
          {activeNav === "contacted" && (
            <ContactedTab
              roomFilter={roomFilter}
              onRoomFilterChange={setRoomFilter}
              onSelectGifter={setSelectedUserId}
              onCopy={copyText}
              onNotify={notify}
              onChanged={loadState}
            />
          )}
          {activeNav === "idols" && (
            <IdolsTab
              roomFilter={roomFilter}
              onRoomFilterChange={setRoomFilter}
              onJumpToRoomLeads={(room) => {
                setRoomFilter(room);
                setActiveNav("leads");
              }}
              onSelectGifter={setSelectedUserId}
            />
          )}
          {activeNav === "radar" && (
            <LiveRadarTab
              canOperate={canOperate}
              onCrawlSoloRoom={(u) => {
                setSoloJumpRoom(u);
                setActiveNav("solo");
              }}
              onCopy={copyText}
              onNotify={notify}
              onPoolUpdated={(newLinks) => {
                if (typeof newLinks === "string" && newLinks) setLinksText(newLinks);
                loadState(false);
              }}
            />
          )}
          {activeNav === "solo" && (
            <SoloRoomTab
              canOperate={canOperate}
              initialRoom={soloJumpRoom}
              onClearInitialRoom={() => setSoloJumpRoom("")}
              activePoolRooms={state.active_idols}
              liveGiftSignal={liveGiftSignal}
              onSelectGifter={setSelectedUserId}
              onCopy={copyText}
              onNotify={notify}
              onSoloBadgeChange={setSoloBadge}
              onRefreshMainState={() => loadState(false)}
            />
          )}
          {activeNav === "crawl" && canOperate && (
            <ControlPanel
              state={state}
              linksText={linksText}
              setLinksText={setLinksText}
              onRefreshState={loadState}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      {/* Modals & Drawers */}
      <ProfileModal
        userId={selectedUserId}
        onClose={() => setSelectedUserId(null)}
        onCopy={copyText}
        onNotify={notify}
        onUpdated={() => loadState(false)}
      />
      <AdminModal
        open={adminOpen}
        onClose={() => setAdminOpen(false)}
        currentUser={user}
        onNotify={notify}
        onAccountsChanged={loadState}
      />
      <ChangePasswordModal
        open={changePwOpen}
        onClose={() => setChangePwOpen(false)}
        onNotify={notify}
      />

      {/* Whale Alert Popups */}
      <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2.5 max-w-sm">
        {whaleAlerts.map(({ id, gift, isDemo }) => (
          <div
            key={id}
            onClick={() =>
              isDemo
                ? notify("Đây là thông báo mẫu — khi có đơn thật bấm sẽ mở hồ sơ đại gia!")
                : setSelectedUserId(gift.user_id)
            }
            className="rounded-2xl border-2 border-amber-400 bg-white p-4 shadow-2xl cursor-pointer hover:scale-[1.01] transition"
          >
            <div className="flex items-center justify-between text-[11px] font-extrabold text-amber-600 mb-2">
              <span>{gift.total_coins >= 2000 ? "👑 SIÊU ĐẠI GIA NỔ ĐƠN!" : "🔥 NỔ ĐƠN TO!"}</span>
              {isDemo && <span className="text-slate-400">DEMO</span>}
            </div>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <UserAvatar username={gift.username} avatarUrl={gift.avatar_url} />
                <div className="min-w-0">
                  <div className="text-sm font-extrabold text-slate-900 truncate">@{gift.username}</div>
                  <div className="text-xs text-slate-600">
                    {gift.gift_name} ×{gift.repeat_count} → @{gift.idol_username}
                  </div>
                  <div className="text-xs font-mono font-extrabold text-amber-600 mt-0.5">
                    {formatNumber(gift.total_coins)} xu (~${Number(gift.est_usd || 0).toFixed(2)})
                  </div>
                </div>
              </div>
              {!isDemo && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    launchVipOutreach(
                      {
                        uid: gift.user_id,
                        u: gift.username,
                        n: gift.nickname,
                        lv: gift.gifter_level,
                        coins: gift.total_coins,
                        gift: `${gift.gift_name} x${gift.repeat_count}`,
                        idols: gift.idol_username,
                        cc: gift.detected_country,
                        gender: gift.gender,
                        bio: "",
                        note: "",
                      },
                      { onNotify: notify, onMarked: () => loadState(false) }
                    );
                  }}
                  className="shrink-0 px-2.5 py-1.5 rounded-xl bg-gradient-to-r from-[#fe2c55] to-purple-600 text-white text-[11px] font-extrabold shadow-sm hover:brightness-110 cursor-pointer"
                >
                  ⚡ Nhắn ngay
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Toast */}
      {toastMsg && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-slate-900 text-xs font-semibold text-white shadow-2xl">
          {toastMsg}
        </div>
      )}
    </div>
  );
}
