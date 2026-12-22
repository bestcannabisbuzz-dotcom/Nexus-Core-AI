// Safe MacroDroid .macro template parser, validator, secret scrubber,
// and plain-language summary builder for the Macro Writer.
//
// Security guarantees:
// - Blocks shell script / terminal / ADB / arbitrary command actions everywhere.
// - Never copies or emits API keys, passwords, tokens, bearer headers, or the user's
//   device-only webhook base URL into templates, AI prompts, or generated .macro files.
// - Generated drafts may ONLY use trigger and action m_classType values that exist
//   inside the user's imported example .macro templates.

export interface MacroComponentTemplate {
  classType: string; // e.g. "com.arlosoft.macrodroid.triggers.WebHookTrigger"
  shortName: string; // e.g. "WebHookTrigger"
  friendlyName: string; // e.g. "WebHook Trigger"
  sampleObject: Record<string, unknown>; // Sanitized template object for safe cloning
  sampleKeys: string[];
  sourceTemplateName: string;
}

export interface ImportedMacroTemplate {
  id: string;
  name: string;
  fileName: string;
  importedAt: string;
  triggers: MacroComponentTemplate[];
  actions: MacroComponentTemplate[];
  rawSanitizedMacro: Record<string, unknown>;
}

export interface MacroSummaryItem {
  classType: string;
  shortName: string;
  friendlyName: string;
  detail: string;
}

export interface MacroPlainSummary {
  name: string;
  description: string;
  triggers: MacroSummaryItem[];
  actions: MacroSummaryItem[];
  urls: string[];
  likelyPermissions: string[];
  spokenText: string;
}

export interface MacroDraft {
  id: string;
  name: string;
  description: string;
  status: "Draft" | "Approved";
  macroObject: Record<string, unknown>;
  summary: MacroPlainSummary;
  createdAt: string;
  updatedAt: string;
}

export interface SecretScanResult {
  hasIssue: boolean;
  reasons: string[];
}

const SHELL_BLOCK_PATTERNS = [
  /shell/i,
  /scriptaction/i,
  /adb/i,
  /termux/i,
  /terminal/i,
  /commandline/i,
  /executeshell/i,
  /bash/i,
  /shscript/i,
  /rootcommand/i,
  /runcommand/i,
  /javaaction/i,
  /javascript/i,
];

const SENSITIVE_KEY_PATTERN =
  /(password|passwd|pwd|api[_-]?key|apikey|secret|client[_-]?secret|access[_-]?token|auth[_-]?token|refresh[_-]?token|bearer|authorization|credential|private[_-]?key)/i;

const SECRET_VALUE_PATTERNS: { label: string; regex: RegExp }[] = [
  { label: "OpenAI-style API key", regex: /\bsk-[A-Za-z0-9_-]{12,}\b/ },
  { label: "Google API key", regex: /\bAIza[0-9A-Za-z_-]{20,}\b/ },
  { label: "Anthropic-style API key", regex: /\bsk-ant-[A-Za-z0-9_-]{12,}\b/ },
  { label: "Bearer authorization header", regex: /\bbearer\s+[A-Za-z0-9._\-]{12,}/i },
  { label: "Private key block", regex: /-----BEGIN\s+[A-Z ]*PRIVATE KEY-----/ },
  { label: "Inline password assignment", regex: /\b(?:password|passwd|api_?key|secret)\s*[:=]\s*["']?[^\s"',}]{4,}/i },
];

export function isBlockedShellOrCodeType(classType: string, extraText = ""): boolean {
  const combined = `${classType} ${extraText}`;
  return SHELL_BLOCK_PATTERNS.some((re) => re.test(combined));
}

export function getShortClassName(classType: string): string {
  if (!classType) return "Unknown";
  const parts = classType.split(".");
  return parts[parts.length - 1] || classType;
}

export function toFriendlyLabel(classType: string): string {
  const shortName = getShortClassName(classType);
  return shortName
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function sanitizeValueForSecrets(
  value: unknown,
  knownSecrets: string[] = [],
  keyName = ""
): unknown {
  if (keyName && SENSITIVE_KEY_PATTERN.test(keyName)) {
    return "[REMOVED_SECRET]";
  }
  if (typeof value === "string") {
    let cleaned = value;
    for (const secret of knownSecrets) {
      const trimmed = secret.trim();
      if (trimmed.length >= 6 && cleaned.includes(trimmed)) {
        cleaned = cleaned.split(trimmed).join("[REMOVED_SECRET]");
      }
    }
    for (const pattern of SECRET_VALUE_PATTERNS) {
      if (pattern.regex.test(cleaned)) {
        cleaned = cleaned.replace(new RegExp(pattern.regex.source, pattern.regex.flags + (pattern.regex.flags.includes("g") ? "" : "g")), "[REMOVED_SECRET]");
      }
    }
    return cleaned;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValueForSecrets(item, knownSecrets));
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = sanitizeValueForSecrets(v, knownSecrets, k);
    }
    return out;
  }
  return value;
}

export function scanForSecrets(
  obj: unknown,
  knownSecrets: string[] = []
): SecretScanResult {
  const reasons = new Set<string>();

  const walk = (node: unknown, key = "") => {
    if (key && SENSITIVE_KEY_PATTERN.test(key) && typeof node === "string" && node.trim() && node !== "[REMOVED_SECRET]") {
      reasons.add(`Contains sensitive field "${key}"`);
    }
    if (typeof node === "string") {
      if (node.includes("[REMOVED_SECRET]")) {
        // Placeholder only — safe, don't flag
        return;
      }
      for (const secret of knownSecrets) {
        const trimmed = secret.trim();
        if (trimmed.length >= 6 && node.includes(trimmed)) {
          reasons.add("Contains one of your saved API keys or webhook addresses");
        }
      }
      for (const p of SECRET_VALUE_PATTERNS) {
        if (p.regex.test(node)) {
          reasons.add(`Detected ${p.label}`);
        }
      }
      return;
    }
    if (Array.isArray(node)) {
      node.forEach((item) => walk(item));
      return;
    }
    if (node && typeof node === "object") {
      for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
        walk(v, k);
      }
    }
  };

  walk(obj);
  return { hasIssue: reasons.size > 0, reasons: Array.from(reasons) };
}

export function extractUrlsFromObject(obj: unknown): string[] {
  const urls = new Set<string>();
  const urlRegex = /https?:\/\/[^\s"'<>\\)]+/gi;
  const walk = (node: unknown) => {
    if (typeof node === "string") {
      const matches = node.match(urlRegex);
      if (matches) {
        matches.forEach((m) => urls.add(m.replace(/[.,;]+$/, "")));
      }
      return;
    }
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    if (node && typeof node === "object") {
      Object.values(node as Record<string, unknown>).forEach(walk);
    }
  };
  walk(obj);
  return Array.from(urls);
}

export function inferLikelyPermissions(
  triggers: MacroSummaryItem[],
  actions: MacroSummaryItem[],
  urls: string[]
): string[] {
  const perms = new Set<string>();
  const all = [...triggers, ...actions]
    .map((item) => `${item.classType} ${item.friendlyName} ${item.detail}`)
    .join(" ")
    .toLowerCase();

  if (
    urls.length > 0 ||
    /webhook|http|openwebsite|browser|url|network|wifi|download|upload|web/.test(all)
  ) {
    perms.add("Internet / Network access");
  }
  if (/notif/.test(all)) {
    perms.add("Notifications (post or read notifications)");
  }
  if (/location|gps|geofence|zone|celltower/.test(all)) {
    perms.add("Location access");
  }
  if (/bluetooth/.test(all)) {
    perms.add("Bluetooth / Nearby devices");
  }
  if (/sms|textmessage|mms/.test(all)) {
    perms.add("SMS / Text messages");
  }
  if (/call|phone|dial|ring|contact/.test(all)) {
    perms.add("Phone / Contacts");
  }
  if (/camera|torch|flashlight|photo/.test(all)) {
    perms.add("Camera / Flashlight");
  }
  if (/micro|recordaudio|voice|speech|listen/.test(all)) {
    perms.add("Microphone / Audio");
  }
  if (/speak|tts|saytext|volume|media|music|audio/.test(all)) {
    perms.add("Audio / Media / Text-to-Speech");
  }
  if (/launch|openapp|activity|shortcut/.test(all)) {
    perms.add("Open apps / Display over other apps (on some Android versions)");
  }
  if (/calendar|event/.test(all)) {
    perms.add("Calendar access");
  }
  if (/alarm|timer|clock/.test(all)) {
    perms.add("Alarms & reminders");
  }
  if (/clipboard/.test(all)) {
    perms.add("Clipboard access");
  }
  if (/file|storage|folder|write.*file|read.*file/.test(all)) {
    perms.add("Files / Storage access");
  }
  if (/accessibility|uiclick|gesture|screen/.test(all)) {
    perms.add("Accessibility Service");
  }
  if (/brightness|dnd|donotdisturb|settings|airplane|hotspot|nfc/.test(all)) {
    perms.add("Modify system settings / Do Not Disturb");
  }
  if (perms.size === 0) {
    perms.add("Standard MacroDroid permissions (review inside MacroDroid after import)");
  }
  return Array.from(perms);
}

function summarizeComponentObject(obj: Record<string, unknown>): MacroSummaryItem {
  const classType =
    typeof obj.m_classType === "string"
      ? obj.m_classType
      : typeof obj.classType === "string"
      ? obj.classType
      : "UnknownType";
  const shortName = getShortClassName(classType);
  const friendlyName = toFriendlyLabel(classType);

  const detailParts: string[] = [];
  const candidateKeys = [
    "m_text",
    "m_message",
    "m_url",
    "m_webhookName",
    "m_identifier",
    "m_name",
    "m_applicationName",
    "m_packageToLaunch",
    "m_notificationText",
    "m_title",
    "m_comment",
    "m_userPrompt",
  ];
  for (const key of candidateKeys) {
    const val = obj[key];
    if (typeof val === "string" && val.trim()) {
      detailParts.push(val.trim().slice(0, 120));
      if (detailParts.length >= 2) break;
    }
  }
  if (detailParts.length === 0) {
    // Pick up to 1 readable string field
    for (const [k, v] of Object.entries(obj)) {
      if (
        k !== "m_classType" &&
        k !== "m_SIGUID" &&
        k !== "m_constraintList" &&
        typeof v === "string" &&
        v.trim().length > 0 &&
        v.trim().length < 100
      ) {
        detailParts.push(v.trim());
        break;
      }
    }
  }

  return {
    classType,
    shortName,
    friendlyName,
    detail: detailParts.join(" — ") || "Configured from your imported template",
  };
}

export function parseImportedMacroFile(
  rawContent: string,
  fileName: string,
  knownSecrets: string[] = []
): { ok: true; templates: ImportedMacroTemplate[]; skippedShellCount: number } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawContent);
  } catch {
    return {
      ok: false,
      error: `"${fileName}" is not valid JSON. Export a single macro from MacroDroid as a .macro file and try again.`,
    };
  }

  // MacroDroid exports either { macro: {...} }, a bare macro object with m_triggerList/m_actionList,
  // or a backup/collection containing an array under `macros` or root array.
  const rawMacros: Record<string, unknown>[] = [];
  if (Array.isArray(parsed)) {
    for (const item of parsed) {
      if (item && typeof item === "object") {
        const rec = item as Record<string, unknown>;
        if (rec.macro && typeof rec.macro === "object") {
          rawMacros.push(rec.macro as Record<string, unknown>);
        } else {
          rawMacros.push(rec);
        }
      }
    }
  } else if (parsed && typeof parsed === "object") {
    const rec = parsed as Record<string, unknown>;
    if (rec.macro && typeof rec.macro === "object") {
      rawMacros.push(rec.macro as Record<string, unknown>);
    } else if (Array.isArray(rec.macros)) {
      for (const m of rec.macros) {
        if (m && typeof m === "object") rawMacros.push(m as Record<string, unknown>);
      }
    } else if (Array.isArray(rec.m_triggerList) || Array.isArray(rec.m_actionList)) {
      rawMacros.push(rec);
    }
  }

  if (rawMacros.length === 0) {
    return {
      ok: false,
      error: `No MacroDroid macro structure (triggers/actions) was found inside "${fileName}".`,
    };
  }

  let skippedShellCount = 0;
  const templates: ImportedMacroTemplate[] = [];

  for (const macroObj of rawMacros) {
    const sanitized = sanitizeValueForSecrets(macroObj, knownSecrets) as Record<
      string,
      unknown
    >;
    const macroName =
      (typeof sanitized.m_name === "string" && sanitized.m_name.trim()) ||
      fileName.replace(/\.macro$/i, "").trim() ||
      "Imported Macro";

    const rawTriggers = Array.isArray(sanitized.m_triggerList)
      ? sanitized.m_triggerList
      : [];
    const rawActions = Array.isArray(sanitized.m_actionList)
      ? sanitized.m_actionList
      : [];

    const triggers: MacroComponentTemplate[] = [];
    for (const t of rawTriggers) {
      if (!t || typeof t !== "object") continue;
      const tRec = t as Record<string, unknown>;
      const classType =
        typeof tRec.m_classType === "string" ? tRec.m_classType : "";
      if (!classType) continue;
      if (isBlockedShellOrCodeType(classType)) {
        skippedShellCount += 1;
        continue;
      }
      triggers.push({
        classType,
        shortName: getShortClassName(classType),
        friendlyName: toFriendlyLabel(classType),
        sampleObject: tRec,
        sampleKeys: Object.keys(tRec).filter(
          (k) => k !== "m_SIGUID" && k !== "m_constraintList"
        ),
        sourceTemplateName: macroName,
      });
    }

    const actions: MacroComponentTemplate[] = [];
    for (const a of rawActions) {
      if (!a || typeof a !== "object") continue;
      const aRec = a as Record<string, unknown>;
      const classType =
        typeof aRec.m_classType === "string" ? aRec.m_classType : "";
      if (!classType) continue;
      if (isBlockedShellOrCodeType(classType)) {
        skippedShellCount += 1;
        continue;
      }
      actions.push({
        classType,
        shortName: getShortClassName(classType),
        friendlyName: toFriendlyLabel(classType),
        sampleObject: aRec,
        sampleKeys: Object.keys(aRec).filter(
          (k) => k !== "m_SIGUID" && k !== "m_constraintList"
        ),
        sourceTemplateName: macroName,
      });
    }

    templates.push({
      id: `tpl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: macroName,
      fileName,
      importedAt: new Date().toLocaleString(),
      triggers,
      actions,
      rawSanitizedMacro: sanitized,
    });
  }

  return { ok: true, templates, skippedShellCount };
}

export function collectTemplateCatalog(templates: ImportedMacroTemplate[]): {
  triggers: MacroComponentTemplate[];
  actions: MacroComponentTemplate[];
} {
  const triggerMap = new Map<string, MacroComponentTemplate>();
  const actionMap = new Map<string, MacroComponentTemplate>();

  for (const tpl of templates) {
    for (const t of tpl.triggers) {
      if (!triggerMap.has(t.classType) && !isBlockedShellOrCodeType(t.classType)) {
        triggerMap.set(t.classType, t);
      }
    }
    for (const a of tpl.actions) {
      if (!actionMap.has(a.classType) && !isBlockedShellOrCodeType(a.classType)) {
        actionMap.set(a.classType, a);
      }
    }
  }

  return {
    triggers: Array.from(triggerMap.values()),
    actions: Array.from(actionMap.values()),
  };
}

export function buildMacroPlainSummary(
  name: string,
  description: string,
  macroObject: Record<string, unknown>
): MacroPlainSummary {
  const rawTriggers = Array.isArray(macroObject.m_triggerList)
    ? macroObject.m_triggerList
    : [];
  const rawActions = Array.isArray(macroObject.m_actionList)
    ? macroObject.m_actionList
    : [];

  const triggers = rawTriggers
    .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === "object"))
    .map(summarizeComponentObject);
  const actions = rawActions
    .filter((a): a is Record<string, unknown> => Boolean(a && typeof a === "object"))
    .map(summarizeComponentObject);

  const urls = extractUrlsFromObject(macroObject);
  const likelyPermissions = inferLikelyPermissions(triggers, actions, urls);

  const triggerText = triggers.length
    ? triggers.map((t) => `${t.friendlyName} (${t.detail})`).join("; ")
    : "none";
  const actionText = actions.length
    ? actions.map((a) => `${a.friendlyName} (${a.detail})`).join("; ")
    : "none";
  const urlText = urls.length
    ? `Web addresses: ${urls.join(", ")}.`
    : "No web addresses inside this macro.";
  const permText = `Permissions likely needed: ${likelyPermissions.join(", ")}.`;

  const spokenText = `Macro draft ready: ${name}. Triggers: ${triggerText}. Actions: ${actionText}. ${urlText} ${permText} Review it and approve before downloading.`;

  return {
    name,
    description,
    triggers,
    actions,
    urls,
    likelyPermissions,
    spokenText,
  };
}

function generateNegativeGuid(): number {
  // MacroDroid stores GUIDs as signed 64-bit-ish integers; keep safe JS integer range
  return -Math.floor(100000000000 + Math.random() * 899999999999);
}

/**
 * Validates AI output strictly against imported template trigger & action classTypes,
 * blocks shell scripts, strips/rejects secrets, and returns a safe MacroDraft object.
 */
export function buildValidatedMacroDraft(
  aiText: string,
  userDescription: string,
  templates: ImportedMacroTemplate[],
  knownSecrets: string[] = []
):
  | { ok: true; draft: MacroDraft }
  | { ok: false; missingTemplateMessage?: string; error: string } {
  const catalog = collectTemplateCatalog(templates);
  if (catalog.triggers.length === 0 || catalog.actions.length === 0) {
    return {
      ok: false,
      missingTemplateMessage:
        "You need imported .macro templates containing at least one trigger and one action before creating a macro draft.",
      error:
        "Missing template: import example .macro files exported from MacroDroid first.",
    };
  }

  let parsed: {
    missingTemplate?: boolean;
    missingReason?: string;
    name?: unknown;
    description?: unknown;
    triggers?: unknown;
    actions?: unknown;
  };

  try {
    const cleaned = aiText
      .trim()
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();
    const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
    parsed = JSON.parse(jsonMatch ? jsonMatch[0] : cleaned);
  } catch {
    return {
      ok: false,
      error:
        "AI did not return valid macro draft data. Please try describing the macro again.",
    };
  }

  if (parsed.missingTemplate) {
    const reason =
      typeof parsed.missingReason === "string" && parsed.missingReason.trim()
        ? parsed.missingReason.trim()
        : "One or more trigger or action types you asked for are not present in your imported .macro templates.";
    return {
      ok: false,
      missingTemplateMessage: reason,
      error: reason,
    };
  }

  const requestedTriggers = Array.isArray(parsed.triggers) ? parsed.triggers : [];
  const requestedActions = Array.isArray(parsed.actions) ? parsed.actions : [];

  if (requestedTriggers.length === 0 || requestedActions.length === 0) {
    return {
      ok: false,
      error:
        "A MacroDroid draft needs at least one trigger and one action from your imported templates.",
    };
  }

  const triggerMap = new Map(catalog.triggers.map((t) => [t.classType, t]));
  const actionMap = new Map(catalog.actions.map((a) => [a.classType, a]));

  const builtTriggers: Record<string, unknown>[] = [];
  for (const item of requestedTriggers) {
    if (!item || typeof item !== "object") continue;
    const rec = item as { classType?: unknown; overrides?: unknown };
    const classType = typeof rec.classType === "string" ? rec.classType.trim() : "";
    if (isBlockedShellOrCodeType(classType)) {
      return {
        ok: false,
        error: "Shell scripts and code actions are not allowed in Macro Writer.",
      };
    }
    const tpl = triggerMap.get(classType);
    if (!tpl) {
      const msg = `Missing template for trigger "${toFriendlyLabel(classType || "unknown")}". Import an example .macro file containing that trigger first.`;
      return { ok: false, missingTemplateMessage: msg, error: msg };
    }
    const cloned = JSON.parse(JSON.stringify(tpl.sampleObject)) as Record<
      string,
      unknown
    >;
    if (rec.overrides && typeof rec.overrides === "object") {
      for (const [k, v] of Object.entries(rec.overrides as Record<string, unknown>)) {
        if (k === "m_classType" || k === "m_SIGUID" || SENSITIVE_KEY_PATTERN.test(k)) {
          continue;
        }
        if (k in cloned) {
          cloned[k] = v;
        }
      }
    }
    cloned.m_classType = tpl.classType;
    cloned.m_SIGUID = generateNegativeGuid();
    builtTriggers.push(cloned);
  }

  const builtActions: Record<string, unknown>[] = [];
  for (const item of requestedActions) {
    if (!item || typeof item !== "object") continue;
    const rec = item as { classType?: unknown; overrides?: unknown };
    const classType = typeof rec.classType === "string" ? rec.classType.trim() : "";
    if (isBlockedShellOrCodeType(classType)) {
      return {
        ok: false,
        error: "Shell scripts and code actions are not allowed in Macro Writer.",
      };
    }
    const tpl = actionMap.get(classType);
    if (!tpl) {
      const msg = `Missing template for action "${toFriendlyLabel(classType || "unknown")}". Import an example .macro file containing that action first.`;
      return { ok: false, missingTemplateMessage: msg, error: msg };
    }
    const cloned = JSON.parse(JSON.stringify(tpl.sampleObject)) as Record<
      string,
      unknown
    >;
    if (rec.overrides && typeof rec.overrides === "object") {
      for (const [k, v] of Object.entries(rec.overrides as Record<string, unknown>)) {
        if (k === "m_classType" || k === "m_SIGUID" || SENSITIVE_KEY_PATTERN.test(k)) {
          continue;
        }
        if (typeof v === "string" && isBlockedShellOrCodeType("", v) && /sh\s+-c|adb\s+shell|termux|bash\s+-c/i.test(v)) {
          return {
            ok: false,
            error: "Shell scripts and command execution are not allowed in Macro Writer.",
          };
        }
        if (k in cloned) {
          cloned[k] = v;
        }
      }
    }
    cloned.m_classType = tpl.classType;
    cloned.m_SIGUID = generateNegativeGuid();
    builtActions.push(cloned);
  }

  const draftName =
    (typeof parsed.name === "string" && parsed.name.trim()) ||
    userDescription.slice(0, 48).trim() ||
    "New Macro Draft";
  const draftDesc =
    (typeof parsed.description === "string" && parsed.description.trim()) ||
    userDescription.trim();

  const macroObjectRaw: Record<string, unknown> = {
    m_GUID: generateNegativeGuid(),
    m_name: draftName,
    m_description: draftDesc,
    m_enabled: false, // Always exported disabled until user checks it in MacroDroid
    m_category: "Nexus Drafts",
    m_triggerList: builtTriggers,
    m_actionList: builtActions,
    m_constraintList: [],
    m_localVariables: [],
  };

  // Check for secrets BEFORE exporting; scrub any accidental matches
  const preScan = scanForSecrets(macroObjectRaw, knownSecrets);
  if (preScan.hasIssue) {
    return {
      ok: false,
      error: `Blocked draft because it appeared to contain sensitive data: ${preScan.reasons.join("; ")}. Never put API keys or passwords inside macros.`,
    };
  }

  const sanitizedMacro = sanitizeValueForSecrets(
    macroObjectRaw,
    knownSecrets
  ) as Record<string, unknown>;

  const summary = buildMacroPlainSummary(draftName, draftDesc, sanitizedMacro);
  const now = new Date().toLocaleString();

  return {
    ok: true,
    draft: {
      id: `macro-${Date.now()}`,
      name: draftName,
      description: draftDesc,
      status: "Draft",
      macroObject: sanitizedMacro,
      summary,
      createdAt: now,
      updatedAt: now,
    },
  };
}

export function buildMacroExportJson(draft: MacroDraft): string {
  // Standard MacroDroid .macro export wrapper
  return JSON.stringify(
    {
      macro: draft.macroObject,
      macroExportVersion: 1,
    },
    null,
    2
  );
}
