// Storage helpers for Nexus Core PWA.
// - Puter.js KV stores non-sensitive app data (actions, logs, chat history) when online,
//   mirrored to localStorage so cached content opens immediately and offline.
// - Device-only secrets (custom AI API keys, personal MacroDroid webhook base URL)
//   are stored strictly in localStorage and are never sent to Puter.js or logged.

const DEVICE_KEYS = {
  aiConfig: 'nexus_ai_config',
  macrodroidWebhookBaseUrl: 'nexus_macrodroid_webhook_url',
  flirting: 'nexus_flirting',
} as const;

export const PUTER_KEYS = {
  actions: 'nexus_android_actions',
  logs: 'nexus_android_logs',
  messages: 'nexus_chat_history',
  presetDrafts: 'nexus_preset_drafts',
  presetPrompts: 'nexus_preset_prompts',
  macroTemplates: 'nexus_macro_templates',
  macroDrafts: 'nexus_macro_drafts',
} as const;

interface PuterKV {
  get: (key: string) => Promise<string | null | undefined>;
  set: (key: string, value: string) => Promise<unknown>;
}

function getPuterKV(): PuterKV | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { puter?: { kv?: PuterKV } };
  if (w.puter?.kv && typeof w.puter.kv.get === 'function' && typeof w.puter.kv.set === 'function') {
    return w.puter.kv;
  }
  return null;
}

export function isPuterAvailable(): boolean {
  return getPuterKV() !== null;
}

export function readLocalJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeLocalJSON(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors silently
  }
}

/**
 * Loads non-sensitive data from Puter.js KV when online and available.
 * Never throws or logs sensitive values.
 */
export async function loadFromPuterKV<T>(key: string): Promise<T | null> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return null;
  const kv = getPuterKV();
  if (!kv) return null;
  try {
    const raw = await kv.get(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as T;
    writeLocalJSON(key, parsed);
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Persists non-sensitive data to localStorage immediately, and to Puter.js KV
 * when online and available. Returns whether Puter sync succeeded.
 */
export async function saveToStorage(key: string, value: unknown): Promise<boolean> {
  writeLocalJSON(key, value);
  if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
  const kv = getPuterKV();
  if (!kv) return false;
  try {
    await kv.set(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

// Device-only MacroDroid webhook base URL helpers (never synced to Puter, never logged)
export function readMacroDroidWebhookUrl(): string {
  try {
    return localStorage.getItem(DEVICE_KEYS.macrodroidWebhookBaseUrl) || '';
  } catch {
    return '';
  }
}

export function saveMacroDroidWebhookUrl(url: string): void {
  try {
    const trimmed = url.trim();
    if (!trimmed) {
      localStorage.removeItem(DEVICE_KEYS.macrodroidWebhookBaseUrl);
    } else {
      localStorage.setItem(DEVICE_KEYS.macrodroidWebhookBaseUrl, trimmed);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function deleteMacroDroidWebhookUrl(): void {
  try {
    localStorage.removeItem(DEVICE_KEYS.macrodroidWebhookBaseUrl);
  } catch {
    // Ignore storage errors
  }
}

export function isValidWebhookBaseUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export { DEVICE_KEYS };
