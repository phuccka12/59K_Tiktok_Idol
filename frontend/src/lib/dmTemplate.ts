const STORAGE_KEY = "tt_studio_dm_template_v1";

export const DEFAULT_DM_TEMPLATE =
  "Hi {name}! Saw you supporting TikTok LIVE — nice to meet you! Would love to connect ✨";

export function loadDmTemplate(): string {
  if (typeof window === "undefined") return DEFAULT_DM_TEMPLATE;
  return window.localStorage.getItem(STORAGE_KEY) || DEFAULT_DM_TEMPLATE;
}

export function saveDmTemplate(tpl: string): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, tpl.trim() || DEFAULT_DM_TEMPLATE);
}

export function renderDmMessage(template: string, username: string, nickname?: string): string {
  const cleanName = (nickname || username || "friend").trim();
  return (template || DEFAULT_DM_TEMPLATE)
    .replaceAll("{name}", cleanName)
    .replaceAll("{username}", `@${username.replace(/^@/, "")}`);
}
