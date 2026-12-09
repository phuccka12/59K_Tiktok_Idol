"use client";

import { useEffect, useState } from "react";
import { X, Send, Copy, Check, FileSpreadsheet, ChevronDown, ChevronUp } from "lucide-react";
import { apiFetch, ApiError } from "@/lib/api";

export type SheetDataset = "leads" | "users" | "top_gifters";

interface GoogleSheetModalProps {
  open: boolean;
  onClose: () => void;
  dataset: SheetDataset;
  filters: Record<string, unknown>;
  onNotify: (msg: string) => void;
}

const DEFAULT_SHEET_NAMES: Record<SheetDataset, string> = {
  leads: "Khach_Tiem_Nang",
  users: "User_Loc",
  top_gifters: "Top_Dap_Qua",
};

const DATASET_LABELS: Record<SheetDataset, string> = {
  leads: "Khách hàng tiềm năng (đang lọc)",
  users: "Danh sách User lọc & CRM (đang lọc)",
  top_gifters: "Top Người Đập Quà (đang lọc)",
};

export function GoogleSheetModal({
  open,
  onClose,
  dataset,
  filters,
  onNotify,
}: GoogleSheetModalProps) {
  const [webhookUrl, setWebhookUrl] = useState("");
  const [sheetName, setSheetName] = useState(DEFAULT_SHEET_NAMES[dataset]);
  const [appsScriptCode, setAppsScriptCode] = useState("");
  const [showGuide, setShowGuide] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);
  const [sending, setSending] = useState(false);
  const [copyingTsv, setCopyingTsv] = useState(false);
  const [resultMsg, setResultMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    if (!open) return;
    setSheetName(DEFAULT_SHEET_NAMES[dataset]);
    setResultMsg("");
    setErrorMsg("");
    apiFetch<{ configured: boolean; webhook_url: string; apps_script_code: string }>(
      "/api/google-sheet/config"
    )
      .then((cfg) => {
        if (cfg.webhook_url) setWebhookUrl(cfg.webhook_url);
        setAppsScriptCode(cfg.apps_script_code || "");
        if (!cfg.configured) setShowGuide(true);
      })
      .catch(() => {});
  }, [open, dataset]);

  if (!open) return null;

  async function handlePush() {
    setSending(true);
    setErrorMsg("");
    setResultMsg("");
    try {
      const res = await apiFetch<{
        ok: boolean;
        sent: number;
        added?: number;
        updated?: number;
        sheet_name: string;
        message?: string;
      }>("/api/export/google-sheet", {
        method: "POST",
        body: JSON.stringify({
          webhook_url: webhookUrl.trim(),
          dataset,
          sheet_name: sheetName.trim() || DEFAULT_SHEET_NAMES[dataset],
          filters,
          copy_only: false,
        }),
      });
      const msg =
        res.message ||
        `✅ Đã đẩy ${res.sent} dòng vào tab "${res.sheet_name}" (Thêm mới: ${res.added ?? 0}, Cập nhật: ${res.updated ?? 0})!`;
      setResultMsg(msg);
      onNotify(msg);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Không đẩy được sang Google Sheet";
      setErrorMsg(msg);
    } finally {
      setSending(false);
    }
  }

  async function handleCopyTsv() {
    setCopyingTsv(true);
    setErrorMsg("");
    try {
      const res = await apiFetch<{ ok: boolean; sent: number; tsv: string }>(
        "/api/export/google-sheet",
        {
          method: "POST",
          body: JSON.stringify({
            dataset,
            sheet_name: sheetName.trim() || DEFAULT_SHEET_NAMES[dataset],
            filters,
            copy_only: true,
          }),
        }
      );
      await navigator.clipboard.writeText(res.tsv || "");
      const msg = `📋 Đã copy ${res.sent} dòng dạng bảng — mở Google Sheet bấm Ctrl+V vào ô A1 là xong!`;
      setResultMsg(msg);
      onNotify(msg);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Không copy được dữ liệu");
    } finally {
      setCopyingTsv(false);
    }
  }

  function copyAppsScript() {
    navigator.clipboard.writeText(appsScriptCode);
    setCopiedScript(true);
    onNotify("📋 Đã copy mã Google Apps Script!");
    setTimeout(() => setCopiedScript(false), 2000);
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 bg-emerald-50/60 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-sm">
              <FileSpreadsheet className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">Đẩy dữ liệu sang Google Sheet</h2>
              <div className="text-[11.5px] text-slate-500">Nguồn: {DATASET_LABELS[dataset]}</div>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Link Google Apps Script Webhook (tự lưu cho lần sau)
              </label>
              <input
                type="url"
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                placeholder="https://script.google.com/macros/s/.../exec"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 font-mono outline-none focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/10"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Tên Tab Sheet</label>
              <input
                type="text"
                value={sheetName}
                onChange={(e) => setSheetName(e.target.value)}
                placeholder="Khach_Tiem_Nang"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 font-semibold outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700 font-medium">
              ⚠️ {errorMsg}
            </div>
          )}
          {resultMsg && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-800 font-bold">
              {resultMsg}
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex flex-wrap gap-2.5">
            <button
              disabled={sending}
              onClick={handlePush}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm cursor-pointer disabled:opacity-60"
            >
              <Send className="w-3.5 h-3.5" />
              {sending ? "Đang đẩy sang Google Sheet..." : "Đẩy trực tiếp sang Google Sheet"}
            </button>
            <button
              disabled={copyingTsv}
              onClick={handleCopyTsv}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-800 text-xs font-bold cursor-pointer disabled:opacity-60"
              title="Copy dạng bảng chuẩn để Ctrl+V thẳng vào Google Sheet không cần cài đặt"
            >
              <Copy className="w-3.5 h-3.5" />
              {copyingTsv ? "Đang copy..." : "Copy dán nhanh (Ctrl+V)"}
            </button>
          </div>

          {/* Collapsible 30-second Setup Guide */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 overflow-hidden">
            <button
              onClick={() => setShowGuide((v) => !v)}
              className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <span>📖 Hướng dẫn tạo link Webhook miễn phí trong 30 giây (tự chống trùng dòng)</span>
              {showGuide ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
            {showGuide && (
              <div className="px-3.5 pb-3.5 pt-1 space-y-2.5 border-t border-slate-200 text-xs text-slate-600">
                <ol className="list-decimal list-inside space-y-1">
                  <li>
                    Mở file Google Sheet của bạn → chọn menu <b>Tiện ích mở rộng (Extensions)</b> →{" "}
                    <b>Apps Script</b>.
                  </li>
                  <li>Xóa code cũ, dán đoạn mã bên dưới vào rồi bấm <b>Lưu (Ctrl+S)</b>.</li>
                  <li>
                    Bấm <b>Triển khai (Deploy)</b> → <b>Tùy chọn triển khai mới (New deployment)</b> → chọn loại{" "}
                    <b>Ứng dụng web (Web app)</b>.
                  </li>
                  <li>
                    Mục <b>Ai có quyền truy cập (Who has access)</b> chọn <b>Bất kỳ ai (Anyone)</b> → bấm{" "}
                    <b>Triển khai</b> và copy link <code>https://script.google.com/macros/s/.../exec</code> dán lên ô trên!
                  </li>
                </ol>
                <div className="relative">
                  <button
                    onClick={copyAppsScript}
                    className="absolute top-2 right-2 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-[11px] font-bold cursor-pointer"
                  >
                    {copiedScript ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                    {copiedScript ? "Đã copy" : "Copy mã Script"}
                  </button>
                  <pre className="rounded-xl bg-slate-950 text-slate-200 p-3 pr-28 text-[11px] font-mono overflow-x-auto max-h-48 leading-relaxed">
                    {appsScriptCode}
                  </pre>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

