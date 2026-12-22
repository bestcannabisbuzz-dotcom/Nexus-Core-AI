import React, {
  useState,
  useRef,
  useEffect,
  useImperativeHandle,
  forwardRef,
} from "react";
import {
  Upload,
  Sparkles,
  CheckCircle,
  Download,
  Trash2,
  Volume2,
  Edit3,
  AlertTriangle,
  ShieldCheck,
  FileCode,
  Globe,
  Lock,
  Mic,
  MicOff,
  X,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import {
  AIProviderConfig,
  callAIModel,
  getAlternateConfiguredProvider,
  getProviderLabel,
} from "../aiProvider";
import {
  ImportedMacroTemplate,
  MacroDraft,
  buildMacroExportJson,
  buildMacroPlainSummary,
  buildValidatedMacroDraft,
  collectTemplateCatalog,
  isBlockedShellOrCodeType,
  parseImportedMacroFile,
  scanForSecrets,
} from "../macroWriter";

export interface MacroWriterHandle {
  handleVoiceCommand: (rawCommand: string) => boolean;
}

interface MacroWriterProps {
  aiConfig: AIProviderConfig;
  webhookBaseUrl: string;
  isOnline: boolean;
  templates: ImportedMacroTemplate[];
  savedDrafts: MacroDraft[];
  onSaveTemplates: React.Dispatch<React.SetStateAction<ImportedMacroTemplate[]>>;
  onSaveDrafts: React.Dispatch<React.SetStateAction<MacroDraft[]>>;
  onSwitchProvider: (nextConfig: AIProviderConfig) => void;
  onSpeak: (text: string) => void;
  onLog: (actionName: string, status: string) => void;
  onPauseWakeListening: () => boolean;
  onResumeWakeListening: () => void;
}

export const MacroWriter = forwardRef<MacroWriterHandle, MacroWriterProps>(
  function MacroWriter(
    {
      aiConfig,
      webhookBaseUrl,
      isOnline,
      templates,
      savedDrafts,
      onSaveTemplates,
      onSaveDrafts,
      onSwitchProvider,
      onSpeak,
      onLog,
      onPauseWakeListening,
      onResumeWakeListening,
    },
    ref
  ) {
    const [description, setDescription] = useState("");
    const [isGenerating, setIsGenerating] = useState(false);
    const [showJsonPreview, setShowJsonPreview] = useState(false);
    const [activeDraft, setActiveDraft] = useState<MacroDraft | null>(null);
    const [isEditingDraft, setIsEditingDraft] = useState(false);
    const [editName, setEditName] = useState("");
    const [editDescription, setEditDescription] = useState("");

    const [notice, setNotice] = useState<{
      tone: "info" | "success" | "warning" | "error";
      text: string;
    } | null>(null);

    // Ask-before-sending fallback state when the current AI provider fails
    const [providerFailure, setProviderFailure] = useState<{
      errorText: string;
      altConfig: AIProviderConfig;
      pendingDescription: string;
    } | null>(null);

    const [isDictating, setIsDictating] = useState(false);
    const dictateRecRef = useRef<any>(null);
    const shouldResumeWakeRef = useRef(false);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const draftCardRef = useRef<HTMLDivElement>(null);

    const templatesRef = useRef(templates);
    const descriptionRef = useRef(description);
    const activeDraftRef = useRef(activeDraft);
    const aiConfigRef = useRef(aiConfig);
    const webhookRef = useRef(webhookBaseUrl);

    useEffect(() => {
      templatesRef.current = templates;
    }, [templates]);
    useEffect(() => {
      descriptionRef.current = description;
    }, [description]);
    useEffect(() => {
      activeDraftRef.current = activeDraft;
    }, [activeDraft]);
    useEffect(() => {
      aiConfigRef.current = aiConfig;
    }, [aiConfig]);
    useEffect(() => {
      webhookRef.current = webhookBaseUrl;
    }, [webhookBaseUrl]);

    useEffect(() => {
      return () => {
        try {
          dictateRecRef.current?.stop();
        } catch {}
        if (shouldResumeWakeRef.current) {
          shouldResumeWakeRef.current = false;
          onResumeWakeListening();
        }
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const getKnownSecrets = (): string[] => {
      const list: string[] = [];
      if (aiConfigRef.current.apiKey) list.push(aiConfigRef.current.apiKey);
      if (aiConfigRef.current.savedCustomProvider?.apiKey) {
        list.push(aiConfigRef.current.savedCustomProvider.apiKey);
      }
      if (webhookRef.current) list.push(webhookRef.current);
      return list.filter((s) => s.trim().length >= 6);
    };

    const catalog = collectTemplateCatalog(templates);

    const stopDictation = () => {
      try {
        dictateRecRef.current?.stop();
      } catch {}
      dictateRecRef.current = null;
      setIsDictating(false);
      if (shouldResumeWakeRef.current) {
        shouldResumeWakeRef.current = false;
        window.setTimeout(() => onResumeWakeListening(), 250);
      }
    };

    const startDictation = () => {
      const SpeechRecognition =
        typeof window !== "undefined"
          ? (window as any).SpeechRecognition ||
            (window as any).webkitSpeechRecognition
          : null;

      if (!SpeechRecognition) {
        setNotice({
          tone: "error",
          text: "Voice dictation is not supported in this browser.",
        });
        return;
      }
      if (isDictating) {
        stopDictation();
        return;
      }

      const wasListening = onPauseWakeListening();
      shouldResumeWakeRef.current = wasListening;

      const rec = new SpeechRecognition();
      dictateRecRef.current = rec;
      rec.continuous = false;
      rec.interimResults = false;
      rec.lang = "en-US";
      setIsDictating(true);
      setNotice({ tone: "info", text: "Describe your macro... listening now." });

      rec.onresult = (event: any) => {
        const spoken = event.results?.[0]?.[0]?.transcript?.trim();
        if (spoken) {
          setDescription((prev) => (prev ? `${prev} ${spoken}` : spoken));
          setNotice({ tone: "success", text: "Added your spoken description." });
        }
      };

      rec.onerror = (event: any) => {
        if (event.error !== "aborted" && event.error !== "no-speech") {
          setNotice({
            tone: "error",
            text: `Dictation stopped (${event.error}).`,
          });
        }
      };

      rec.onend = () => {
        dictateRecRef.current = null;
        setIsDictating(false);
        if (shouldResumeWakeRef.current) {
          shouldResumeWakeRef.current = false;
          window.setTimeout(() => onResumeWakeListening(), 250);
        }
      };

      window.setTimeout(() => {
        try {
          rec.start();
        } catch {
          setIsDictating(false);
          if (shouldResumeWakeRef.current) {
            shouldResumeWakeRef.current = false;
            onResumeWakeListening();
          }
        }
      }, 150);
    };

    const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
      const files: File[] = e.target.files ? Array.from(e.target.files) : [];
      e.target.value = "";
      if (files.length === 0) return;

      const knownSecrets = getKnownSecrets();
      const added: ImportedMacroTemplate[] = [];
      let totalSkippedShell = 0;
      const errors: string[] = [];

      for (const file of files) {
        try {
          const text = await file.text();
          const result = parseImportedMacroFile(text, file.name, knownSecrets);
          if ("error" in result) {
            errors.push(result.error);
          } else {
            added.push(...result.templates);
            totalSkippedShell += result.skippedShellCount;
          }
        } catch {
          errors.push(`Could not read "${file.name}".`);
        }
      }

      if (added.length > 0) {
        onSaveTemplates((prev) => [...added, ...prev].slice(0, 40));
        onLog(
          `Macro Template Import (${added.length})`,
          totalSkippedShell > 0
            ? `Imported (skipped ${totalSkippedShell} shell/script items)`
            : "Imported safely"
        );
      }

      if (errors.length > 0) {
        setNotice({ tone: "error", text: errors.join(" ") });
        onSpeak(errors[0]);
      } else if (added.length > 0) {
        const msg =
          totalSkippedShell > 0
            ? `Imported ${added.length} template(s). Skipped ${totalSkippedShell} shell/script item(s) and scrubbed any secret fields.`
            : `Imported ${added.length} template(s). Any secret fields were scrubbed automatically.`;
        setNotice({ tone: "success", text: msg });
        onSpeak(`Imported ${added.length} macro template${added.length === 1 ? "" : "s"}.`);
      }
    };

    const handleRemoveTemplate = (id: string) => {
      const tpl = templates.find((t) => t.id === id);
      onSaveTemplates((prev) => prev.filter((t) => t.id !== id));
      if (tpl) {
        setNotice({ tone: "info", text: `Removed template "${tpl.name}".` });
      }
    };

    const persistDraft = (draft: MacroDraft) => {
      onSaveDrafts((prev) => {
        const rest = prev.filter((d) => d.id !== draft.id);
        return [draft, ...rest].slice(0, 30);
      });
    };

    const runMacroGeneration = async (
      descText: string,
      providerToUse: AIProviderConfig
    ) => {
      const trimmed = descText.trim();
      if (!trimmed) {
        setNotice({
          tone: "warning",
          text: "Describe the macro you want first.",
        });
        return;
      }

      const currentTemplates = templatesRef.current;
      const currentCatalog = collectTemplateCatalog(currentTemplates);

      if (currentTemplates.length === 0) {
        const msg =
          "No .macro templates imported yet. Export an example macro from MacroDroid and import it above so I only use real trigger and action types from your templates.";
        setNotice({ tone: "warning", text: msg });
        onSpeak(msg);
        return;
      }

      if (currentCatalog.triggers.length === 0 || currentCatalog.actions.length === 0) {
        const msg =
          "Your imported templates are missing either a usable trigger or a usable action (shell scripts are blocked). Import another example .macro file first.";
        setNotice({ tone: "warning", text: msg });
        onSpeak(msg);
        return;
      }

      if (!navigator.onLine) {
        const msg =
          "You're offline right now, so I can't generate a macro draft. Nothing was sent or queued for later.";
        setNotice({ tone: "error", text: msg });
        onLog("Macro Writer", "Blocked (Offline — not queued)");
        onSpeak(msg);
        return;
      }

      setProviderFailure(null);
      setNotice(null);
      setIsGenerating(true);

      // Build sanitized schema listing ONLY classType, friendlyName, and safe field keys
      const catalogSummary = {
        allowedTriggers: currentCatalog.triggers.map((t) => ({
          classType: t.classType,
          friendlyName: t.friendlyName,
          fields: t.sampleKeys,
        })),
        allowedActions: currentCatalog.actions.map((a) => ({
          classType: a.classType,
          friendlyName: a.friendlyName,
          fields: a.sampleKeys,
        })),
      };

      const systemPrompt = `You are a MacroDroid macro draft builder.
Respond with ONLY a valid JSON object (no markdown, no explanation).

STRICT RULES:
1. You may ONLY use trigger classType values listed in allowedTriggers and action classType values listed in allowedActions.
2. If the user asks for ANY trigger or action type that is NOT in those lists, do NOT invent one. Return ONLY:
   { "missingTemplate": true, "missingReason": "Plain-language explanation of which trigger/action template is missing and needs to be imported from MacroDroid." }
3. NEVER include shell scripts, ADB commands, terminal commands, API keys, passwords, tokens, or secrets.
4. Otherwise return:
   {
     "name": "Short macro name",
     "description": "One-sentence plain-language summary",
     "triggers": [ { "classType": "exact.classType.from.allowedTriggers", "overrides": { "optionalFieldName": "safeValue" } } ],
     "actions": [ { "classType": "exact.classType.from.allowedActions", "overrides": { "optionalFieldName": "safeValue" } } ]
   }
Only override keys that already exist in that item's "fields" array.`;

      const userPrompt = `User macro request: ${trimmed}\n\nImported template catalog:\n${JSON.stringify(
        catalogSummary,
        null,
        2
      )}`;

      const { text, error } = await callAIModel(
        [{ role: "user", text: userPrompt }],
        systemPrompt,
        providerToUse
      );

      setIsGenerating(false);

      if (error || !text) {
        const errMsg =
          error || `${getProviderLabel(providerToUse.provider)} returned an empty reply.`;
        const alt = getAlternateConfiguredProvider(providerToUse);
        if (alt) {
          setProviderFailure({
            errorText: errMsg,
            altConfig: alt,
            pendingDescription: trimmed,
          });
          onSpeak(
            `${getProviderLabel(providerToUse.provider)} failed. Would you like to switch to ${getProviderLabel(alt.provider)} and send this macro request there? Nothing has been sent yet.`
          );
        } else {
          setNotice({ tone: "error", text: errMsg });
          onSpeak(errMsg);
        }
        onLog("Macro Writer", "Draft failed (AI error)");
        return;
      }

      const validated = buildValidatedMacroDraft(
        text,
        trimmed,
        currentTemplates,
        getKnownSecrets()
      );

      if ("error" in validated) {
        setNotice({
          tone: validated.missingTemplateMessage ? "warning" : "error",
          text: validated.error,
        });
        onLog(
          "Macro Writer",
          validated.missingTemplateMessage
            ? "Blocked (Missing template)"
            : "Blocked (Validation/safety)"
        );
        onSpeak(validated.error);
        return;
      }

      setActiveDraft(validated.draft);
      setIsEditingDraft(false);
      setEditName(validated.draft.name);
      setEditDescription(validated.draft.description);
      setShowJsonPreview(false);
      persistDraft(validated.draft);
      onLog(validated.draft.name, "Macro draft created (awaiting approval)");
      setNotice({
        tone: "info",
        text: "Draft ready. Review the plain-language summary below and tap Approve before downloading the .macro file.",
      });
      onSpeak(validated.draft.summary.spokenText);

      window.setTimeout(() => {
        draftCardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 120);
    };

    const handleApprove = () => {
      const current = activeDraftRef.current;
      if (!current) return;

      const scan = scanForSecrets(current.macroObject, getKnownSecrets());
      if (scan.hasIssue) {
        setNotice({
          tone: "error",
          text: `Cannot approve: ${scan.reasons.join("; ")}.`,
        });
        onSpeak("Cannot approve this macro because it appears to contain sensitive information.");
        return;
      }

      const approved: MacroDraft = {
        ...current,
        status: "Approved",
        updatedAt: new Date().toLocaleString(),
      };
      setActiveDraft(approved);
      setIsEditingDraft(false);
      persistDraft(approved);
      onLog(approved.name, "Macro draft approved by user");
      setNotice({
        tone: "success",
        text: `Approved "${approved.name}". You can now download it as a .macro file.`,
      });
      onSpeak(`${approved.name} approved. You can now download the macro file.`);
    };

    const handleSaveEdit = () => {
      const current = activeDraftRef.current;
      if (!current) return;
      const nextName = editName.trim() || current.name;
      const nextDesc = editDescription.trim() || current.description;
      const updatedMacro: Record<string, unknown> = {
        ...current.macroObject,
        m_name: nextName,
        m_description: nextDesc,
      };
      const summary = buildMacroPlainSummary(nextName, nextDesc, updatedMacro);
      const updated: MacroDraft = {
        ...current,
        name: nextName,
        description: nextDesc,
        status: "Draft", // Always reset to Draft on any edit
        macroObject: updatedMacro,
        summary,
        updatedAt: new Date().toLocaleString(),
      };
      setActiveDraft(updated);
      setIsEditingDraft(false);
      persistDraft(updated);
      onLog(updated.name, "Macro draft edited (returned to Draft)");
      setNotice({
        tone: "info",
        text: "Changes saved. Status returned to Draft until you approve it again.",
      });
      onSpeak("Macro updated and returned to Draft.");
    };

    const handleDiscard = () => {
      const current = activeDraftRef.current;
      if (!current) return;
      onSaveDrafts((prev) => prev.filter((d) => d.id !== current.id));
      onLog(current.name, "Macro draft discarded");
      setActiveDraft(null);
      setIsEditingDraft(false);
      setNotice({ tone: "info", text: "Macro draft discarded." });
      onSpeak("Macro draft discarded.");
    };

    const handleDownload = () => {
      const current = activeDraftRef.current;
      if (!current || current.status !== "Approved") {
        setNotice({
          tone: "warning",
          text: "Approve the macro draft before downloading it.",
        });
        onSpeak("Please approve the macro draft first.");
        return;
      }

      // Final safety gate before exporting
      const scan = scanForSecrets(current.macroObject, getKnownSecrets());
      if (scan.hasIssue) {
        setNotice({
          tone: "error",
          text: `Download blocked: ${scan.reasons.join("; ")}.`,
        });
        return;
      }
      const actions = Array.isArray(current.macroObject.m_actionList)
        ? current.macroObject.m_actionList
        : [];
      for (const a of actions) {
        if (
          a &&
          typeof a === "object" &&
          typeof (a as Record<string, unknown>).m_classType === "string" &&
          isBlockedShellOrCodeType((a as Record<string, unknown>).m_classType as string)
        ) {
          setNotice({
            tone: "error",
            text: "Download blocked: shell scripts are not allowed.",
          });
          return;
        }
      }

      const json = buildMacroExportJson(current);
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const safeFile =
        current.name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "_")
          .replace(/^_|_$/g, "") || "nexus_macro";
      const a = document.createElement("a");
      a.href = url;
      a.download = `${safeFile}.macro`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);

      onLog(current.name, "Downloaded .macro file");
      setNotice({
        tone: "success",
        text: `Downloaded "${safeFile}.macro". It starts disabled inside MacroDroid so you can double-check it before enabling.`,
      });
      onSpeak(`Downloaded ${safeFile}.macro.`);
    };

    useImperativeHandle(ref, () => ({
      handleVoiceCommand: (rawCommand: string) => {
        const trimmed = rawCommand.trim();
        const lower = trimmed.toLowerCase().replace(/[.!?]+$/g, "").trim();

        const createMatch = trimmed.match(
          /^(?:create|write|generate|draft)\s+macro\s+(.+)$/i
        );
        if (createMatch) {
          setDescription(createMatch[1].trim());
          void runMacroGeneration(createMatch[1].trim(), aiConfigRef.current);
          return true;
        }
        if (lower === "dictate macro") {
          startDictation();
          return true;
        }
        if (lower === "generate macro" || lower === "create macro draft") {
          void runMacroGeneration(descriptionRef.current, aiConfigRef.current);
          return true;
        }
        if (activeDraftRef.current) {
          if (lower === "read summary" || lower === "read macro" || lower === "read draft") {
            onSpeak(activeDraftRef.current.summary.spokenText);
            return true;
          }
          if (lower === "approve macro" || lower === "approve") {
            handleApprove();
            return true;
          }
          if (lower === "discard macro" || lower === "discard") {
            handleDiscard();
            return true;
          }
          if (lower === "download macro" || lower === "download") {
            handleDownload();
            return true;
          }
        }
        return false;
      },
    }));

    return (
      <div className="space-y-6">
        <div className="bg-white/5 backdrop-blur-xl rounded-3xl border border-white/15 p-6 space-y-4 shadow-xl">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold text-white flex items-center gap-2">
                <FileCode className="w-6 h-6 text-[#ff4e00]" />
                Macro Writer
              </h2>
              <p className="text-base text-gray-300 mt-1">
                Import example <span className="font-mono text-gray-100">.macro</span> files exported from MacroDroid. AI drafts use <strong>only</strong> trigger and action types found in your templates — never shell scripts, API keys, or passwords.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <input
              ref={fileInputRef}
              type="file"
              accept=".macro,.json,application/json"
              multiple
              onChange={(e) => void handleFileImport(e)}
              className="hidden"
              aria-label="Choose MacroDroid .macro template files"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-6 py-3.5 rounded-xl bg-[#ff4e00] hover:bg-[#ff6321] text-white font-bold text-base min-h-[52px] flex items-center gap-2 cursor-pointer"
            >
              <Upload className="w-5 h-5" /> Import .macro Template
            </button>
            <span className="text-base text-gray-300">
              {templates.length} template{templates.length === 1 ? "" : "s"} imported (
              {catalog.triggers.length} trigger type{catalog.triggers.length === 1 ? "" : "s"},{" "}
              {catalog.actions.length} action type{catalog.actions.length === 1 ? "" : "s"})
            </span>
          </div>

          {templates.length === 0 ? (
            <div className="rounded-2xl bg-amber-950/60 border border-amber-400/40 p-4 text-base text-amber-100">
              No templates imported yet. In MacroDroid, export an example macro (<span className="font-mono">.macro</span>) and import it here first.
            </div>
          ) : (
            <div className="space-y-2.5">
              {templates.map((tpl) => (
                <div
                  key={tpl.id}
                  className="bg-black/40 border border-white/10 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="text-base font-bold text-white">{tpl.name}</p>
                    <p className="text-sm text-gray-300">
                      Triggers:{" "}
                      {tpl.triggers.length
                        ? tpl.triggers.map((t) => t.friendlyName).join(", ")
                        : "none"}
                    </p>
                    <p className="text-sm text-gray-300">
                      Actions:{" "}
                      {tpl.actions.length
                        ? tpl.actions.map((a) => a.friendlyName).join(", ")
                        : "none"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveTemplate(tpl.id)}
                    aria-label={`Remove template ${tpl.name}`}
                    className="p-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/30 text-rose-200 min-h-[46px] min-w-[46px] flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-5 h-5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Describe & Generate */}
        <div className="bg-white/5 backdrop-blur-xl rounded-3xl border border-white/15 p-6 space-y-4 shadow-xl">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="macro-writer-description"
              className="text-lg font-bold text-white"
            >
              Describe the macro you want
            </label>
            <button
              type="button"
              onClick={startDictation}
              className={`px-4 py-2.5 rounded-xl text-base font-bold min-h-[46px] flex items-center gap-2 cursor-pointer ${
                isDictating
                  ? "bg-[#ff4e00] text-white"
                  : "bg-white/10 text-gray-100 hover:bg-white/20"
              }`}
            >
              {isDictating ? (
                <>
                  <MicOff className="w-4 h-4" /> Listening...
                </>
              ) : (
                <>
                  <Mic className="w-4 h-4 text-[#ff8a5b]" /> Dictate
                </>
              )}
            </button>
          </div>

          <textarea
            id="macro-writer-description"
            rows={4}
            placeholder="e.g. When my webhook triggers, speak a greeting and show a notification."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full bg-black/50 border border-white/20 rounded-2xl p-4 text-base text-white placeholder-gray-400 focus:outline-none focus:border-[#ff4e00] leading-relaxed"
          />

          <button
            type="button"
            onClick={() => void runMacroGeneration(description, aiConfig)}
            disabled={isGenerating}
            className="w-full py-4 px-6 rounded-2xl bg-[#ff4e00] hover:bg-[#ff6321] disabled:opacity-60 text-white font-bold text-lg min-h-[56px] flex items-center justify-center gap-2 cursor-pointer"
          >
            <Sparkles className="w-5 h-5" />
            {isGenerating
              ? "Creating macro draft..."
              : isOnline
              ? "Create Macro Draft"
              : "Create Macro Draft (Offline)"}
          </button>

          {notice && (
            <div
              role="status"
              aria-live="polite"
              className={`flex items-start justify-between gap-3 rounded-2xl px-5 py-4 border text-base ${
                notice.tone === "error"
                  ? "bg-rose-950/85 border-rose-400/60 text-rose-100"
                  : notice.tone === "warning"
                  ? "bg-amber-950/85 border-amber-400/60 text-amber-100"
                  : notice.tone === "success"
                  ? "bg-emerald-950/80 border-emerald-400/50 text-emerald-100"
                  : "bg-white/10 border-white/20 text-white"
              }`}
            >
              <p className="leading-snug">{notice.text}</p>
              <button
                type="button"
                onClick={() => setNotice(null)}
                aria-label="Dismiss notice"
                className="p-1.5 rounded-lg hover:bg-white/10 shrink-0 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          )}

          {/* Ask before sending to alternate configured AI provider */}
          {providerFailure && (
            <div
              role="alertdialog"
              aria-label="Switch AI provider confirmation"
              className="rounded-2xl bg-rose-950/90 border border-rose-400/60 p-5 space-y-3 text-rose-100"
            >
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-6 h-6 shrink-0 text-rose-300 mt-0.5" />
                <p className="text-base leading-relaxed">{providerFailure.errorText}</p>
              </div>
              <p className="text-base text-white font-semibold">
                Nothing has been sent to{" "}
                {getProviderLabel(providerFailure.altConfig.provider)} yet. Switch to{" "}
                {getProviderLabel(providerFailure.altConfig.provider)} and send your macro request now?
              </p>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => {
                    const next = providerFailure.altConfig;
                    const pending = providerFailure.pendingDescription;
                    setProviderFailure(null);
                    onSwitchProvider(next);
                    void runMacroGeneration(pending, next);
                  }}
                  className="px-5 py-3 rounded-xl bg-[#ff4e00] hover:bg-[#ff6321] text-white font-bold text-base min-h-[48px] cursor-pointer"
                >
                  Yes, Switch to {getProviderLabel(providerFailure.altConfig.provider)} &amp; Send
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSwitchProvider(providerFailure.altConfig);
                    setProviderFailure(null);
                    setNotice({
                      tone: "info",
                      text: `Switched to ${getProviderLabel(providerFailure.altConfig.provider)}. Nothing was sent automatically.`,
                    });
                  }}
                  className="px-5 py-3 rounded-xl bg-white/15 hover:bg-white/25 text-white font-bold text-base min-h-[48px] cursor-pointer"
                >
                  Switch Only
                </button>
                <button
                  type="button"
                  onClick={() => setProviderFailure(null)}
                  className="px-5 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-base min-h-[48px] cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Active Macro Draft Summary & Approval */}
        {activeDraft && (
          <div
            ref={draftCardRef}
            className={`backdrop-blur-xl rounded-3xl border p-6 space-y-5 shadow-2xl ${
              activeDraft.status === "Approved"
                ? "bg-emerald-950/35 border-emerald-400/50"
                : "bg-white/5 border-amber-400/50"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <h3 className="text-xl font-bold text-white">{activeDraft.name}</h3>
                <span
                  className={`inline-block text-sm font-bold px-3 py-1 rounded-full ${
                    activeDraft.status === "Approved"
                      ? "bg-emerald-500/20 text-emerald-200 border border-emerald-400/40"
                      : "bg-amber-500/20 text-amber-200 border border-amber-400/40"
                  }`}
                >
                  {activeDraft.status === "Approved"
                    ? "Approved — Ready to Download .macro"
                    : "Draft — Waiting for your approval"}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onSpeak(activeDraft.summary.spokenText)}
                className="px-4 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-base min-h-[48px] flex items-center gap-2 cursor-pointer"
              >
                <Volume2 className="w-5 h-5 text-[#ff8a5b]" /> Read Summary Aloud
              </button>
            </div>

            {isEditingDraft ? (
              <div className="space-y-3 bg-black/40 border border-white/15 rounded-2xl p-4">
                <div>
                  <label
                    htmlFor="macro-draft-name"
                    className="block text-base font-semibold text-gray-200 mb-1"
                  >
                    Macro Name
                  </label>
                  <input
                    id="macro-draft-name"
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full bg-black/50 border border-white/20 rounded-xl p-3.5 text-base text-white min-h-[50px]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="macro-draft-desc"
                    className="block text-base font-semibold text-gray-200 mb-1"
                  >
                    Description
                  </label>
                  <textarea
                    id="macro-draft-desc"
                    rows={3}
                    value={editDescription}
                    onChange={(e) => setEditDescription(e.target.value)}
                    className="w-full bg-black/50 border border-white/20 rounded-xl p-3.5 text-base text-white"
                  />
                </div>
                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={handleSaveEdit}
                    className="flex-1 py-3.5 px-5 rounded-xl bg-[#ff4e00] hover:bg-[#ff6321] text-white font-bold text-base min-h-[50px] cursor-pointer"
                  >
                    Save Edit (as Draft)
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsEditingDraft(false)}
                    className="px-5 py-3.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-base min-h-[50px] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <p className="text-base text-gray-200 leading-relaxed">
                  {activeDraft.description}
                </p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="bg-black/40 border border-white/10 rounded-2xl p-4 space-y-2">
                    <h4 className="text-base font-bold text-white">Triggers</h4>
                    <ul className="space-y-2 text-base text-gray-200">
                      {activeDraft.summary.triggers.map((t, i) => (
                        <li key={i}>
                          <span className="font-semibold text-white">{t.friendlyName}</span>
                          <span className="block text-sm text-gray-300">{t.detail}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="bg-black/40 border border-white/10 rounded-2xl p-4 space-y-2">
                    <h4 className="text-base font-bold text-white">Actions</h4>
                    <ul className="space-y-2 text-base text-gray-200">
                      {activeDraft.summary.actions.map((a, i) => (
                        <li key={i}>
                          <span className="font-semibold text-white">{a.friendlyName}</span>
                          <span className="block text-sm text-gray-300">{a.detail}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="bg-black/40 border border-white/10 rounded-2xl p-4 space-y-2">
                    <h4 className="text-base font-bold text-white flex items-center gap-2">
                      <Globe className="w-4 h-4 text-[#ff8a5b]" /> Web Addresses
                    </h4>
                    {activeDraft.summary.urls.length === 0 ? (
                      <p className="text-base text-gray-300">None in this macro.</p>
                    ) : (
                      <ul className="space-y-1 text-sm font-mono text-gray-200 break-all">
                        {activeDraft.summary.urls.map((u, i) => (
                          <li key={i}>{u}</li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="bg-black/40 border border-white/10 rounded-2xl p-4 space-y-2">
                    <h4 className="text-base font-bold text-white flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-emerald-300" /> Permissions Likely Needed
                    </h4>
                    <ul className="space-y-1 text-base text-gray-200 list-disc list-inside">
                      {activeDraft.summary.likelyPermissions.map((p, i) => (
                        <li key={i}>{p}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                <p className="text-sm text-gray-300 flex items-center gap-2">
                  <Lock className="w-4 h-4 text-gray-300 shrink-0" />
                  Exported macros start disabled in MacroDroid and contain no API keys, passwords, or shell scripts.
                </p>

                <button
                  type="button"
                  onClick={() => setShowJsonPreview((v) => !v)}
                  className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-base min-h-[44px] flex items-center gap-2 cursor-pointer"
                >
                  {showJsonPreview ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  {showJsonPreview ? "Hide .macro JSON" : "Inspect .macro JSON"}
                </button>

                {showJsonPreview && (
                  <pre className="bg-black/60 border border-white/15 rounded-2xl p-4 text-sm font-mono text-gray-200 whitespace-pre-wrap max-h-72 overflow-y-auto">
                    {buildMacroExportJson(activeDraft)}
                  </pre>
                )}

                {activeDraft.status === "Draft" ? (
                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={handleApprove}
                      className="flex-1 py-4 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-base min-h-[54px] flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <CheckCircle className="w-5 h-5" /> Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditName(activeDraft.name);
                        setEditDescription(activeDraft.description);
                        setIsEditingDraft(true);
                      }}
                      className="flex-1 py-4 px-5 rounded-xl bg-white/15 hover:bg-white/25 text-white font-bold text-base min-h-[54px] flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Edit3 className="w-5 h-5" /> Edit
                    </button>
                    <button
                      type="button"
                      onClick={handleDiscard}
                      className="flex-1 py-4 px-5 rounded-xl bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/40 text-rose-100 font-bold text-base min-h-[54px] flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Trash2 className="w-5 h-5" /> Discard
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={handleDownload}
                      className="flex-1 py-4 px-5 rounded-xl bg-[#ff4e00] hover:bg-[#ff6321] text-white font-bold text-base min-h-[54px] flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Download className="w-5 h-5" /> Download .macro File
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditName(activeDraft.name);
                        setEditDescription(activeDraft.description);
                        setIsEditingDraft(true);
                      }}
                      className="px-5 py-4 rounded-xl bg-white/15 hover:bg-white/25 text-white font-bold text-base min-h-[54px] flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Edit3 className="w-5 h-5" /> Edit
                    </button>
                    <button
                      type="button"
                      onClick={handleDiscard}
                      className="px-5 py-4 rounded-xl bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/40 text-rose-100 font-bold text-base min-h-[54px] flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Trash2 className="w-5 h-5" /> Discard
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Saved Macro Drafts */}
        {savedDrafts.length > 0 && (
          <div className="space-y-3">
            <h3 className="text-lg font-bold text-white">
              Saved Macro Drafts ({savedDrafts.length})
            </h3>
            {savedDrafts.slice(0, 10).map((draft) => (
              <div
                key={draft.id}
                className="bg-black/40 border border-white/10 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-bold text-white">{draft.name}</span>
                    <span
                      className={`text-sm font-bold px-2.5 py-0.5 rounded-full ${
                        draft.status === "Approved"
                          ? "bg-emerald-500/20 text-emerald-200 border border-emerald-400/40"
                          : "bg-amber-500/20 text-amber-200 border border-amber-400/40"
                      }`}
                    >
                      {draft.status}
                    </span>
                  </div>
                  <p className="text-sm text-gray-300">{draft.updatedAt}</p>
                </div>
                <div className="flex gap-2 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveDraft(draft);
                      setIsEditingDraft(false);
                      setShowJsonPreview(false);
                      window.setTimeout(() => {
                        draftCardRef.current?.scrollIntoView({ behavior: "smooth" });
                      }, 80);
                    }}
                    className="flex-1 sm:flex-initial px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-base min-h-[46px] cursor-pointer"
                  >
                    Open
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onSaveDrafts((prev) => prev.filter((d) => d.id !== draft.id));
                      if (activeDraft?.id === draft.id) setActiveDraft(null);
                    }}
                    aria-label={`Delete macro draft ${draft.name}`}
                    className="p-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/30 text-rose-200 min-h-[46px] min-w-[46px] flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-5 h-5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }
);
