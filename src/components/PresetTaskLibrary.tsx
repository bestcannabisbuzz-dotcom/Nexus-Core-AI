import React, {
  useState,
  useEffect,
  useRef,
  useImperativeHandle,
  forwardRef,
} from "react";
import {
  ArrowLeft,
  CheckCircle,
  Copy,
  Edit3,
  Eye,
  FileText,
  Globe,
  Mail,
  MessageCircle,
  Mic,
  MicOff,
  RotateCcw,
  Search,
  Share2,
  Sparkles,
  Trash2,
  Volume2,
  Calendar,
  Repeat,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  X,
} from "lucide-react";
import {
  AIProviderConfig,
  callAIModel,
  getAlternateConfiguredProvider,
  getProviderLabel,
} from "../aiProvider";
import {
  PRESET_CATEGORIES,
  PRESET_TASKS,
  PresetCategory,
  PresetDraftRecord,
  PresetTask,
  buildPresetPrompt,
  fetchPageWithPuter,
  getInitialFieldValues,
  getPresetSystemPrompt,
} from "../presets";

export interface PresetLibraryHandle {
  handleVoiceCommand: (rawCommand: string) => boolean;
  openPresetById: (presetId: string) => void;
  getActivePresetName: () => string | null;
}

interface PresetTaskLibraryProps {
  aiConfig: AIProviderConfig;
  flirtingEnabled: boolean;
  isOnline: boolean;
  savedDrafts: PresetDraftRecord[];
  customPrompts: Record<string, string>;
  onSaveDrafts: React.Dispatch<React.SetStateAction<PresetDraftRecord[]>>;
  onSaveCustomPrompts: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  onSwitchToPuter: () => void;
  onSwitchProvider: (nextConfig: AIProviderConfig) => void;
  onSpeak: (text: string) => void;
  onLog: (actionName: string, status: string) => void;
  onPauseWakeListening: () => boolean;
  onResumeWakeListening: () => void;
}

function getPresetIcon(id: string) {
  switch (id) {
    case "social-post-pack":
      return Sparkles;
    case "repurpose-content":
      return Repeat;
    case "content-calendar":
      return Calendar;
    case "seo-page-check":
      return Globe;
    case "keyword-ideas":
      return Search;
    case "comment-replies":
      return MessageCircle;
    case "email-draft":
      return Mail;
    default:
      return FileText;
  }
}

export const PresetTaskLibrary = forwardRef<PresetLibraryHandle, PresetTaskLibraryProps>(
  function PresetTaskLibrary(
    {
      aiConfig,
      flirtingEnabled,
      isOnline,
      savedDrafts,
      customPrompts,
      onSaveDrafts,
      onSaveCustomPrompts,
      onSwitchToPuter,
      onSwitchProvider,
      onSpeak,
      onLog,
      onPauseWakeListening,
      onResumeWakeListening,
    },
    ref
  ) {
    const [selectedCategory, setSelectedCategory] = useState<"All" | PresetCategory>("All");
    const [activePresetId, setActivePresetId] = useState<string | null>(null);
    const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
    const [promptText, setPromptText] = useState("");
    const [showPromptPreview, setShowPromptPreview] = useState(false);
    const [showVoiceHelp, setShowVoiceHelp] = useState(false);

    // SEO page fetch state
    const [isFetchingPage, setIsFetchingPage] = useState(false);
    const [fetchedSummary, setFetchedSummary] = useState("");
    const [fetchNotice, setFetchNotice] = useState<{
      tone: "success" | "error";
      text: string;
    } | null>(null);

    // AI generation & draft review state
    const [isGenerating, setIsGenerating] = useState(false);
    const [genError, setGenError] = useState<{
      text: string;
      altConfig?: AIProviderConfig | null;
      presetId?: string;
    } | null>(null);

    const [activeDraft, setActiveDraft] = useState<PresetDraftRecord | null>(null);
    const [isEditingDraft, setIsEditingDraft] = useState(false);
    const [draftEditText, setDraftEditText] = useState("");
    const [notice, setNotice] = useState<{
      tone: "info" | "success" | "warning" | "error";
      text: string;
    } | null>(null);

    // Direct field dictation (pauses global wake-word listener while active)
    const [dictatingTarget, setDictatingTarget] = useState<string | null>(null);
    const dictateRecRef = useRef<any>(null);
    const shouldResumeWakeRef = useRef(false);

    const draftPanelRef = useRef<HTMLDivElement>(null);
    const pageTextAreaRef = useRef<HTMLTextAreaElement>(null);

    // Keep latest refs for voice command routing
    const activePresetIdRef = useRef(activePresetId);
    const fieldValuesRef = useRef(fieldValues);
    const promptTextRef = useRef(promptText);
    const fetchedSummaryRef = useRef(fetchedSummary);
    const activeDraftRef = useRef(activeDraft);
    const isEditingDraftRef = useRef(isEditingDraft);
    const draftEditTextRef = useRef(draftEditText);
    const aiConfigRef = useRef(aiConfig);
    const flirtingRef = useRef(flirtingEnabled);

    useEffect(() => {
      activePresetIdRef.current = activePresetId;
    }, [activePresetId]);
    useEffect(() => {
      fieldValuesRef.current = fieldValues;
    }, [fieldValues]);
    useEffect(() => {
      promptTextRef.current = promptText;
    }, [promptText]);
    useEffect(() => {
      fetchedSummaryRef.current = fetchedSummary;
    }, [fetchedSummary]);
    useEffect(() => {
      activeDraftRef.current = activeDraft;
    }, [activeDraft]);
    useEffect(() => {
      isEditingDraftRef.current = isEditingDraft;
    }, [isEditingDraft]);
    useEffect(() => {
      draftEditTextRef.current = draftEditText;
    }, [draftEditText]);
    useEffect(() => {
      aiConfigRef.current = aiConfig;
    }, [aiConfig]);
    useEffect(() => {
      flirtingRef.current = flirtingEnabled;
    }, [flirtingEnabled]);

    // Cleanup dictation recognizer on unmount
    useEffect(() => {
      return () => {
        try {
          dictateRecRef.current?.stop();
        } catch {
          // Ignore cleanup errors
        }
        if (shouldResumeWakeRef.current) {
          shouldResumeWakeRef.current = false;
          onResumeWakeListening();
        }
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const activePreset: PresetTask | null =
      PRESET_TASKS.find((p) => p.id === activePresetId) || null;

    const filteredPresets =
      selectedCategory === "All"
        ? PRESET_TASKS
        : PRESET_TASKS.filter((p) => p.category === selectedCategory);

    const stopDictation = () => {
      try {
        dictateRecRef.current?.stop();
      } catch {
        // Ignore stop race
      }
      dictateRecRef.current = null;
      setDictatingTarget(null);
      if (shouldResumeWakeRef.current) {
        shouldResumeWakeRef.current = false;
        window.setTimeout(() => onResumeWakeListening(), 250);
      }
    };

    const startDictation = (
      targetId: string,
      label: string,
      onText: (spoken: string) => void
    ) => {
      const SpeechRecognition =
        typeof window !== "undefined"
          ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
          : null;

      if (!SpeechRecognition) {
        setNotice({
          tone: "error",
          text: "Voice dictation is not supported in this browser.",
        });
        return;
      }

      if (dictatingTarget === targetId) {
        stopDictation();
        return;
      }

      if (dictateRecRef.current) {
        stopDictation();
      }

      // Pause global wake-word listener so microphones do not conflict
      const wasListening = onPauseWakeListening();
      shouldResumeWakeRef.current = wasListening;

      const rec = new SpeechRecognition();
      dictateRecRef.current = rec;
      rec.continuous = false;
      rec.interimResults = false;
      rec.lang = "en-US";

      setDictatingTarget(targetId);
      setNotice({ tone: "info", text: `Listening for ${label}... speak now.` });

      rec.onresult = (event: any) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) {
          onText(transcript);
          setNotice({
            tone: "success",
            text: `Added your spoken text to ${label}.`,
          });
        }
      };

      rec.onerror = (event: any) => {
        if (event.error === "not-allowed") {
          setNotice({
            tone: "error",
            text: "Microphone permission was denied. Enable it in your browser settings.",
          });
        } else if (event.error === "network") {
          setNotice({
            tone: "error",
            text: "Voice dictation needs an internet connection in this browser.",
          });
        } else if (event.error !== "aborted" && event.error !== "no-speech") {
          setNotice({
            tone: "warning",
            text: `Dictation stopped (${event.error}). Try again.`,
          });
        }
      };

      rec.onend = () => {
        dictateRecRef.current = null;
        setDictatingTarget(null);
        if (shouldResumeWakeRef.current) {
          shouldResumeWakeRef.current = false;
          window.setTimeout(() => onResumeWakeListening(), 250);
        }
      };

      window.setTimeout(() => {
        try {
          rec.start();
        } catch {
          setDictatingTarget(null);
          setNotice({
            tone: "error",
            text: "Couldn't start voice dictation. Tap Dictate again.",
          });
          if (shouldResumeWakeRef.current) {
            shouldResumeWakeRef.current = false;
            onResumeWakeListening();
          }
        }
      }, 150);
    };

    const openPreset = (preset: PresetTask, preserveDraft?: PresetDraftRecord | null) => {
      stopDictation();
      setActivePresetId(preset.id);
      setFieldValues(getInitialFieldValues(preset));
      setPromptText(customPrompts[preset.id] || preset.defaultPrompt);
      setShowPromptPreview(false);
      setFetchedSummary("");
      setFetchNotice(null);
      setGenError(null);
      setActiveDraft(preserveDraft || null);
      setIsEditingDraft(false);
      setDraftEditText(preserveDraft?.content || "");
      setNotice(null);
      window.scrollTo({ top: 0, behavior: "smooth" });
    };

    const goBackToLibrary = () => {
      stopDictation();
      setActivePresetId(null);
      setActiveDraft(null);
      setIsEditingDraft(false);
      setGenError(null);
      setFetchNotice(null);
      setNotice(null);
    };

    const updateField = (key: string, value: string) => {
      setFieldValues((prev) => ({ ...prev, [key]: value }));
    };

    const updatePrompt = (presetId: string, nextPrompt: string) => {
      setPromptText(nextPrompt);
      onSaveCustomPrompts((prev) => ({ ...prev, [presetId]: nextPrompt }));
    };

    const resetPrompt = (preset: PresetTask) => {
      setPromptText(preset.defaultPrompt);
      onSaveCustomPrompts((prev) => {
        const copy = { ...prev };
        delete copy[preset.id];
        return copy;
      });
      setNotice({ tone: "info", text: `Reset prompt for "${preset.name}".` });
      onSpeak("Prompt reset to default.");
    };

    const handleFetchPage = async (urlOverride?: string) => {
      const targetUrl = (urlOverride ?? fieldValuesRef.current.pageUrl ?? "").trim();
      if (urlOverride !== undefined) {
        updateField("pageUrl", targetUrl);
      }

      setFetchNotice(null);
      setIsFetchingPage(true);

      const result = await fetchPageWithPuter(targetUrl);
      setIsFetchingPage(false);

      if (!result.ok || !result.text) {
        const errText =
          result.error ||
          "Could not fetch that webpage. Please paste the page text manually below.";
        setFetchedSummary("");
        setFetchNotice({ tone: "error", text: errText });
        onLog("SEO Page Check (Fetch)", "Failed — manual paste offered");
        onSpeak("Fetch failed. Please paste the page text below.");
        pageTextAreaRef.current?.focus();
        return;
      }

      updateField("pageUrl", result.sourceUrl || targetUrl);
      updateField("pageText", result.text);
      setFetchedSummary(result.summary || "");
      setFetchNotice({
        tone: "success",
        text: "Page loaded with puter.net.fetch. Review the extracted text below, then tap Generate Draft.",
      });
      onLog("SEO Page Check (Fetch)", "Page fetched with puter.net.fetch");
      onSpeak("Page fetched. You can now say generate draft.");
    };

    const persistDraft = (draft: PresetDraftRecord) => {
      onSaveDrafts((prev) => {
        const without = prev.filter((item) => item.id !== draft.id);
        return [draft, ...without].slice(0, 30);
      });
    };

    const handleGenerateDraft = async (
      presetOverride?: PresetTask,
      providerOverride?: AIProviderConfig
    ) => {
      const preset =
        presetOverride ||
        PRESET_TASKS.find((p) => p.id === activePresetIdRef.current) ||
        null;
      if (!preset) return;

      const providerToUse = providerOverride || aiConfigRef.current;

      setGenError(null);
      setNotice(null);

      // Check required fields cleanly
      const currentValues = fieldValuesRef.current;
      const missingField = preset.fields.find(
        (f) => f.required && !(currentValues[f.key] || "").trim()
      );
      if (missingField) {
        const msg = `Please fill in "${missingField.label}" before generating a draft.`;
        setNotice({ tone: "warning", text: msg });
        onSpeak(msg);
        return;
      }

      if (!navigator.onLine) {
        const msg =
          "You're offline right now, so I can't generate a draft. Nothing was sent or queued for later. Try again when you're back online.";
        setGenError({ text: msg, altConfig: null });
        onLog(preset.name, "Blocked (Offline — not queued)");
        onSpeak(msg);
        return;
      }

      const finalPrompt = buildPresetPrompt(
        promptTextRef.current || preset.defaultPrompt,
        currentValues,
        { fetchedSummary: fetchedSummaryRef.current }
      );

      setIsGenerating(true);

      const systemPrompt = getPresetSystemPrompt(preset, flirtingRef.current);
      const { text, error } = await callAIModel(
        [{ role: "user", text: finalPrompt }],
        systemPrompt,
        providerToUse
      );

      setIsGenerating(false);

      if (error) {
        const alt = getAlternateConfiguredProvider(providerToUse);
        setGenError({ text: error, altConfig: alt, presetId: preset.id });
        onLog(preset.name, "Draft failed (AI error)");
        onSpeak(
          alt
            ? `${getProviderLabel(providerToUse.provider)} failed. Would you like to switch to ${getProviderLabel(alt.provider)} and send this request there? Nothing has been sent yet.`
            : error
        );
        return;
      }

      const now = new Date().toLocaleString();
      const newDraft: PresetDraftRecord = {
        id: `${preset.id}-${Date.now()}`,
        presetId: preset.id,
        presetName: preset.name,
        category: preset.category,
        promptUsed: finalPrompt,
        content: text || "",
        status: "Draft",
        createdAt: now,
        updatedAt: now,
        sourceLabel:
          preset.id === "seo-page-check" && currentValues.pageUrl
            ? currentValues.pageUrl
            : undefined,
      };

      setActiveDraft(newDraft);
      setIsEditingDraft(false);
      setDraftEditText(newDraft.content);
      persistDraft(newDraft);
      onLog(preset.name, "Draft created (awaiting approval)");
      setNotice({
        tone: "info",
        text: "Draft ready. Review it below and choose Approve, Edit, or Discard. Nothing is posted or sent automatically.",
      });
      onSpeak(
        `${preset.name} draft is ready. Say read draft, approve, edit draft, or discard.`
      );

      window.setTimeout(() => {
        draftPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 120);
    };

    const handleApproveDraft = () => {
      const current = activeDraftRef.current;
      if (!current) return;

      const updated: PresetDraftRecord = {
        ...current,
        content: isEditingDraftRef.current ? draftEditTextRef.current : current.content,
        status: "Approved",
        updatedAt: new Date().toLocaleString(),
      };
      setActiveDraft(updated);
      setIsEditingDraft(false);
      setDraftEditText(updated.content);
      persistDraft(updated);
      onLog(updated.presetName, "Draft approved by user");
      setNotice({
        tone: "success",
        text: "Approved! You can now Copy or Share this text. Nothing was posted or sent automatically.",
      });
      onSpeak("Draft approved. You can now say copy or share.");
    };

    const handleStartEditDraft = () => {
      const current = activeDraftRef.current;
      if (!current) return;
      setDraftEditText(current.content);
      setIsEditingDraft(true);
      setNotice({
        tone: "info",
        text:
          current.status === "Approved"
            ? "Editing returns this item to Draft until you approve it again."
            : "Make your changes below, then tap Save Edit.",
      });
    };

    const handleSaveDraftEdit = (overrideContent?: string) => {
      const current = activeDraftRef.current;
      if (!current) return;
      const nextContent = overrideContent ?? draftEditTextRef.current;
      const updated: PresetDraftRecord = {
        ...current,
        content: nextContent,
        status: "Draft",
        updatedAt: new Date().toLocaleString(),
      };
      setActiveDraft(updated);
      setDraftEditText(nextContent);
      setIsEditingDraft(false);
      persistDraft(updated);
      onLog(updated.presetName, "Draft edited (returned to Draft)");
      setNotice({
        tone: "info",
        text: "Changes saved. Status is Draft until you approve it.",
      });
      onSpeak("Draft updated. Say approve when you're ready.");
    };

    const handleDiscardDraft = () => {
      const current = activeDraftRef.current;
      if (!current) return;
      onSaveDrafts((prev) => prev.filter((item) => item.id !== current.id));
      onLog(current.presetName, "Draft discarded");
      setActiveDraft(null);
      setIsEditingDraft(false);
      setDraftEditText("");
      setNotice({ tone: "info", text: "Draft discarded." });
      onSpeak("Draft discarded.");
    };

    const handleDeleteSavedDraft = (draft: PresetDraftRecord) => {
      onSaveDrafts((prev) => prev.filter((item) => item.id !== draft.id));
      if (activeDraftRef.current?.id === draft.id) {
        setActiveDraft(null);
        setIsEditingDraft(false);
      }
      onLog(draft.presetName, "Saved draft deleted");
      setNotice({ tone: "info", text: `Deleted saved "${draft.presetName}" draft.` });
    };

    const handleCopyDraft = async () => {
      const current = activeDraftRef.current;
      if (!current || current.status !== "Approved") {
        setNotice({
          tone: "warning",
          text: "Approve the draft first before copying it.",
        });
        onSpeak("Please approve the draft before copying.");
        return;
      }

      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
          await navigator.clipboard.writeText(current.content);
        } else {
          const temp = document.createElement("textarea");
          temp.value = current.content;
          temp.style.position = "fixed";
          temp.style.opacity = "0";
          document.body.appendChild(temp);
          temp.select();
          document.execCommand("copy");
          document.body.removeChild(temp);
        }
        onLog(current.presetName, "Approved draft copied");
        setNotice({ tone: "success", text: "Copied approved text to your clipboard." });
        onSpeak("Copied to clipboard.");
      } catch {
        setNotice({
          tone: "error",
          text: "Could not copy automatically in this browser. Select the text below to copy it manually.",
        });
        onSpeak("Couldn't copy automatically. Please select the text manually.");
      }
    };

    const handleShareDraft = async () => {
      const current = activeDraftRef.current;
      if (!current || current.status !== "Approved") {
        setNotice({
          tone: "warning",
          text: "Approve the draft first before sharing it.",
        });
        onSpeak("Please approve the draft before sharing.");
        return;
      }

      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        try {
          await navigator.share({
            title: current.presetName,
            text: current.content,
          });
          onLog(current.presetName, "Approved draft shared");
          setNotice({ tone: "success", text: "Opened your device share sheet." });
          onSpeak("Share sheet opened.");
        } catch (err: unknown) {
          if (err instanceof Error && err.name === "AbortError") {
            setNotice({ tone: "info", text: "Sharing cancelled." });
          } else {
            setNotice({
              tone: "warning",
              text: "Sharing could not open on this device. Tap Copy to paste it wherever you want.",
            });
            onSpeak("Sharing isn't available here. Say copy to copy the draft.");
          }
        }
      } else {
        setNotice({
          tone: "info",
          text: "Your browser doesn't support direct sharing. Tap Copy instead and paste it anywhere.",
        });
        onSpeak("Direct sharing isn't supported here. Say copy to copy the draft.");
      }
    };

    // Voice command router exposed to App.tsx
    useImperativeHandle(ref, () => ({
      openPresetById: (presetId: string) => {
        const match = PRESET_TASKS.find((p) => p.id === presetId);
        if (match) openPreset(match);
      },
      getActivePresetName: () => {
        return PRESET_TASKS.find((p) => p.id === activePresetIdRef.current)?.name || null;
      },
      handleVoiceCommand: (rawCommand: string) => {
        const trimmed = rawCommand.trim();
        const lower = trimmed.toLowerCase().replace(/[.!?]+$/g, "").trim();
        if (!lower) return false;

        // Category filtering
        if (
          lower === "show social" ||
          lower === "social category" ||
          lower === "filter social" ||
          lower === "social presets"
        ) {
          setActivePresetId(null);
          setSelectedCategory("Social");
          onSpeak("Showing Social presets.");
          return true;
        }
        if (
          lower === "show seo" ||
          lower === "seo category" ||
          lower === "filter seo" ||
          lower === "seo presets"
        ) {
          setActivePresetId(null);
          setSelectedCategory("SEO");
          onSpeak("Showing SEO presets.");
          return true;
        }
        if (
          lower === "show everyday" ||
          lower === "everyday category" ||
          lower === "filter everyday" ||
          lower === "everyday presets"
        ) {
          setActivePresetId(null);
          setSelectedCategory("Everyday");
          onSpeak("Showing Everyday presets.");
          return true;
        }
        if (
          lower === "show all presets" ||
          lower === "all categories" ||
          lower === "show all" ||
          lower === "all presets"
        ) {
          setActivePresetId(null);
          setSelectedCategory("All");
          onSpeak("Showing all presets.");
          return true;
        }

        // Open a specific preset by name or alias
        const strippedOpen = lower
          .replace(/^(open|select|start|choose|launch|show)\s+/, "")
          .trim();
        const matchedPreset = PRESET_TASKS.find(
          (p) =>
            p.name.toLowerCase() === strippedOpen ||
            p.voiceAliases.some(
              (alias) =>
                strippedOpen === alias ||
                lower === `open ${alias}` ||
                lower === `select ${alias}` ||
                lower === `start ${alias}` ||
                lower === `choose ${alias}` ||
                lower === `show ${alias}`
            )
        );
        if (matchedPreset) {
          openPreset(matchedPreset);
          onSpeak(
            `Opened ${matchedPreset.name}. Fill in the fields by speaking, like set topic to, or say generate draft.`
          );
          return true;
        }

        // Switch AI back to Puter
        if (
          lower.includes("switch to puter") ||
          lower.includes("switch back to puter") ||
          lower === "use puter"
        ) {
          onSwitchToPuter();
          return true;
        }

        // Commands below require an active preset
        const preset =
          PRESET_TASKS.find((p) => p.id === activePresetIdRef.current) || null;
        if (!preset) return false;

        // Back to library
        if (
          lower === "back" ||
          lower === "back to presets" ||
          lower === "close preset" ||
          lower === "preset library" ||
          lower === "go back"
        ) {
          goBackToLibrary();
          onSpeak("Back to preset library.");
          return true;
        }

        // Prompt voice controls
        if (lower === "reset prompt") {
          resetPrompt(preset);
          return true;
        }
        if (lower === "preview prompt" || lower === "show final prompt") {
          setShowPromptPreview((v) => !v);
          onSpeak("Toggled final prompt preview.");
          return true;
        }
        const setPromptMatch = trimmed.match(/^(?:set|replace|change)\s+prompt\s+(?:to|with)\s+(.+)$/i);
        if (setPromptMatch) {
          updatePrompt(preset.id, setPromptMatch[1].trim());
          setNotice({ tone: "success", text: "Prompt updated." });
          onSpeak("Prompt updated.");
          return true;
        }
        const appendPromptMatch = trimmed.match(/^(?:append|add)\s+(?:to\s+)?prompt\s+(.+)$/i);
        if (appendPromptMatch) {
          const next = `${promptTextRef.current}\n${appendPromptMatch[1].trim()}`;
          updatePrompt(preset.id, next);
          setNotice({ tone: "success", text: "Added to prompt." });
          onSpeak("Added to prompt.");
          return true;
        }
        if (lower === "dictate prompt" || lower === "edit prompt") {
          startDictation("prompt", "Prompt", (spoken) =>
            updatePrompt(preset.id, `${promptTextRef.current}\n${spoken}`)
          );
          return true;
        }

        // SEO page fetch & manual paste focus
        if (
          preset.supportsPageFetch &&
          (lower === "fetch page" ||
            lower === "fetch url" ||
            lower === "load page" ||
            lower === "check page" ||
            lower.startsWith("fetch "))
        ) {
          const spokenUrl = lower.startsWith("fetch ")
            ? trimmed.replace(/^fetch\s+(?:page\s+|url\s+)?/i, "").trim()
            : "";
          void handleFetchPage(spokenUrl || undefined);
          return true;
        }
        if (
          preset.supportsPageFetch &&
          (lower === "paste page text" || lower === "paste text")
        ) {
          pageTextAreaRef.current?.focus();
          setNotice({
            tone: "info",
            text: "Ready for your page text — paste it into the Page Text box, or say set page text to ...",
          });
          onSpeak("Page text box selected. You can paste now.");
          return true;
        }

        // Fill any field by voice: "set <field> to <value>" / "fill <field> with <value>"
        const setFieldMatch = trimmed.match(
          /^(?:set|fill|change|update|enter)\s+([a-z0-9\s]+?)\s+(?:to|with|as)\s+(.+)$/i
        );
        if (setFieldMatch) {
          const requestedField = setFieldMatch[1].toLowerCase().trim();
          const spokenValue = setFieldMatch[2].trim();
          const matchedField = preset.fields.find(
            (f) =>
              f.label.toLowerCase() === requestedField ||
              f.key.toLowerCase() === requestedField ||
              f.voiceAliases.some((a) => a === requestedField)
          );
          if (matchedField) {
            updateField(matchedField.key, spokenValue);
            setNotice({
              tone: "success",
              text: `Set "${matchedField.label}" to "${spokenValue}".`,
            });
            onSpeak(`Set ${matchedField.label}.`);
            return true;
          }
        }

        // Direct field dictation: "dictate <field>"
        if (lower.startsWith("dictate ")) {
          const req = lower.replace(/^dictate\s+/, "").trim();
          if (req === "draft" && activeDraftRef.current) {
            setIsEditingDraft(true);
            startDictation("draft-edit", "Draft Edit", (spoken) =>
              setDraftEditText((prev) => (prev ? `${prev}\n${spoken}` : spoken))
            );
            return true;
          }
          const matchedField = preset.fields.find(
            (f) =>
              f.label.toLowerCase() === req ||
              f.key.toLowerCase() === req ||
              f.voiceAliases.some((a) => a === req)
          );
          if (matchedField) {
            startDictation(matchedField.key, matchedField.label, (spoken) =>
              updateField(matchedField.key, spoken)
            );
            return true;
          }
        }

        // Generate draft
        if (
          lower === "generate draft" ||
          lower === "create draft" ||
          lower === "run preset" ||
          lower === "generate" ||
          lower === "run it" ||
          lower === "run" ||
          lower === "make draft"
        ) {
          void handleGenerateDraft(preset);
          return true;
        }

        // Draft review commands
        if (activeDraftRef.current) {
          if (lower === "read draft" || lower === "read it" || lower === "read aloud") {
            onSpeak(activeDraftRef.current.content);
            return true;
          }
          if (
            lower === "approve draft" ||
            lower === "approve" ||
            lower === "looks good" ||
            lower === "accept draft"
          ) {
            handleApproveDraft();
            return true;
          }
          if (lower === "edit draft" || lower === "revise draft") {
            handleStartEditDraft();
            onSpeak(
              "Draft edit box is open. You can say replace draft with, append to draft, or dictate draft."
            );
            return true;
          }
          const replaceDraftMatch = trimmed.match(
            /^(?:replace|set)\s+draft\s+(?:with|to)\s+(.+)$/i
          );
          if (replaceDraftMatch) {
            handleSaveDraftEdit(replaceDraftMatch[1].trim());
            return true;
          }
          const appendDraftMatch = trimmed.match(
            /^(?:append|add)\s+(?:to\s+)?draft\s+(.+)$/i
          );
          if (appendDraftMatch) {
            const combined = `${activeDraftRef.current.content}\n\n${appendDraftMatch[1].trim()}`;
            handleSaveDraftEdit(combined);
            return true;
          }
          if (lower === "save edit" || lower === "save draft") {
            handleSaveDraftEdit();
            return true;
          }
          if (lower === "cancel edit") {
            setIsEditingDraft(false);
            setDraftEditText(activeDraftRef.current.content);
            onSpeak("Edit cancelled.");
            return true;
          }
          if (
            lower === "discard draft" ||
            lower === "discard" ||
            lower === "delete draft" ||
            lower === "clear draft" ||
            lower === "cancel draft"
          ) {
            handleDiscardDraft();
            return true;
          }
          if (lower === "copy draft" || lower === "copy text" || lower === "copy") {
            void handleCopyDraft();
            return true;
          }
          if (lower === "share draft" || lower === "share it" || lower === "share") {
            void handleShareDraft();
            return true;
          }
        }

        return false;
      },
    }));

    const finalPromptPreview = activePreset
      ? buildPresetPrompt(promptText, fieldValues, {
          fetchedSummary,
        })
      : "";

    // VIEW 1: Preset Library Grid
    if (!activePreset) {
      return (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold text-white">Preset Task Library</h2>
              <p className="text-base text-gray-300 mt-1">
                Every task creates a draft first. Nothing is ever posted or sent automatically.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowVoiceHelp((v) => !v)}
              aria-expanded={showVoiceHelp}
              className="px-4 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-white text-base font-bold min-h-[48px] flex items-center gap-2 cursor-pointer"
            >
              <Mic className="w-5 h-5 text-[#ff4e00]" />
              Voice Guide
              {showVoiceHelp ? (
                <ChevronUp className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
            </button>
          </div>

          {showVoiceHelp && (
            <div className="bg-black/45 border border-white/15 rounded-2xl p-5 space-y-2 text-base text-gray-200">
              <p className="font-bold text-white">Say “Hey Nexus…” followed by:</p>
              <ul className="grid grid-cols-1 md:grid-cols-2 gap-2 list-disc list-inside">
                <li>“Show Social” / “Show SEO” / “Show Everyday”</li>
                <li>“Open Social Post Pack” / “Open Email Draft”</li>
                <li>“Open SEO Page Check” / “Open Keyword Ideas”</li>
                <li>“Set topic to …” / “Dictate topic”</li>
                <li>“Fetch page” (for SEO Page Check)</li>
                <li>“Generate draft” / “Read draft”</li>
                <li>“Approve” / “Edit draft” / “Discard”</li>
                <li>“Copy” / “Share” / “Back to presets”</li>
              </ul>
            </div>
          )}

          {/* Category Filter */}
          <div
            role="tablist"
            aria-label="Preset categories"
            className="flex flex-wrap gap-2"
          >
            {(["All", ...PRESET_CATEGORIES] as const).map((category) => {
              const count =
                category === "All"
                  ? PRESET_TASKS.length
                  : PRESET_TASKS.filter((p) => p.category === category).length;
              const isActive = selectedCategory === category;
              return (
                <button
                  key={category}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setSelectedCategory(category)}
                  className={`px-5 py-3 rounded-xl text-base font-bold min-h-[50px] transition-all cursor-pointer ${
                    isActive
                      ? "bg-[#ff4e00] text-white shadow-lg"
                      : "bg-white/10 text-gray-200 hover:bg-white/20"
                  }`}
                >
                  {category} ({count})
                </button>
              );
            })}
          </div>

          {/* Preset Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredPresets.map((preset) => {
              const Icon = getPresetIcon(preset.id);
              return (
                <article
                  key={preset.id}
                  className="bg-white/5 backdrop-blur-xl rounded-3xl border border-white/10 p-5 flex flex-col justify-between gap-4 shadow-lg"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="w-12 h-12 shrink-0 rounded-2xl bg-[#ff4e00]/20 border border-[#ff4e00]/40 flex items-center justify-center">
                        <Icon className="w-6 h-6 text-[#ff8a5b]" />
                      </div>
                      <span className="text-sm font-bold text-gray-200 bg-white/10 border border-white/15 px-3 py-1 rounded-full">
                        {preset.category}
                      </span>
                    </div>
                    <div>
                      <h3 className="text-xl font-bold text-white">{preset.name}</h3>
                      <p className="text-base text-gray-300 mt-1 leading-relaxed">
                        {preset.description}
                      </p>
                    </div>
                    {preset.noFabricatedSeoMetrics && (
                      <p className="text-sm text-amber-200 font-medium">
                        No invented search volumes or rankings.
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => openPreset(preset)}
                    aria-label={`Open ${preset.name}`}
                    className="w-full py-3.5 px-5 rounded-xl bg-[#ff4e00] hover:bg-[#ff6321] text-white font-bold text-base min-h-[52px] transition-all cursor-pointer"
                  >
                    Open {preset.name}
                  </button>
                </article>
              );
            })}
          </div>

          {/* Saved Drafts & Approved Items */}
          {savedDrafts.length > 0 && (
            <section className="pt-4 border-t border-white/10 space-y-3">
              <h3 className="text-lg font-bold text-white">
                Saved Drafts &amp; Approved ({savedDrafts.length})
              </h3>
              <div className="space-y-3">
                {savedDrafts.slice(0, 10).map((item) => {
                  const preset = PRESET_TASKS.find((p) => p.id === item.presetId);
                  return (
                    <div
                      key={item.id}
                      className="bg-black/40 border border-white/10 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-base font-bold text-white">
                            {item.presetName}
                          </span>
                          <span
                            className={`text-sm font-bold px-2.5 py-0.5 rounded-full ${
                              item.status === "Approved"
                                ? "bg-emerald-500/20 text-emerald-200 border border-emerald-400/40"
                                : "bg-amber-500/20 text-amber-200 border border-amber-400/40"
                            }`}
                          >
                            {item.status}
                          </span>
                        </div>
                        <p className="text-sm text-gray-300 truncate max-w-md">
                          {item.content.slice(0, 90)}
                          {item.content.length > 90 ? "..." : ""}
                        </p>
                        <p className="text-sm text-gray-400">{item.updatedAt}</p>
                      </div>
                      <div className="flex flex-wrap gap-2 w-full sm:w-auto">
                        {preset && (
                          <button
                            type="button"
                            onClick={() => openPreset(preset, item)}
                            className="flex-1 sm:flex-initial px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-base min-h-[46px] cursor-pointer"
                          >
                            Open
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeleteSavedDraft(item)}
                          aria-label={`Delete saved ${item.presetName} draft`}
                          className="p-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/30 text-rose-200 min-h-[46px] min-w-[46px] flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-5 h-5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      );
    }

    // VIEW 2: Active Preset Workspace
    const ActiveIcon = getPresetIcon(activePreset.id);

    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={goBackToLibrary}
            aria-label="Back to preset library"
            className="px-4 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-base min-h-[48px] flex items-center gap-2 cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" /> All Presets
          </button>

          <button
            type="button"
            onClick={() => setShowVoiceHelp((v) => !v)}
            aria-expanded={showVoiceHelp}
            className="px-4 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-base min-h-[48px] flex items-center gap-2 cursor-pointer"
          >
            <Mic className="w-5 h-5 text-[#ff4e00]" />
            Voice Guide
          </button>
        </div>

        {showVoiceHelp && (
          <div className="bg-black/45 border border-white/15 rounded-2xl p-5 space-y-2 text-base text-gray-200">
            <p className="font-bold text-white">Say “Hey Nexus…” followed by:</p>
            <ul className="grid grid-cols-1 md:grid-cols-2 gap-2 list-disc list-inside">
              <li>
                “Set {activePreset.fields[0].voiceAliases[0]} to …” / “Dictate{" "}
                {activePreset.fields[0].voiceAliases[0]}”
              </li>
              <li>“Set prompt to …” / “Append to prompt …” / “Reset prompt”</li>
              {activePreset.supportsPageFetch && (
                <li>“Fetch page” / “Paste page text”</li>
              )}
              <li>“Generate draft” / “Read draft”</li>
              <li>“Approve” / “Edit draft” / “Discard”</li>
              <li>“Replace draft with …” / “Append to draft …”</li>
              <li>“Copy” / “Share” / “Back to presets”</li>
            </ul>
          </div>
        )}

        {/* Preset Header Card */}
        <div className="bg-white/5 backdrop-blur-xl rounded-3xl border border-white/15 p-6 space-y-3 shadow-xl">
          <div className="flex items-start gap-3">
            <div className="w-12 h-12 shrink-0 rounded-2xl bg-[#ff4e00]/20 border border-[#ff4e00]/40 flex items-center justify-center">
              <ActiveIcon className="w-6 h-6 text-[#ff8a5b]" />
            </div>
            <div className="min-w-0">
              <span className="text-sm font-bold text-[#ff9366] uppercase tracking-wide">
                {activePreset.category}
              </span>
              <h2 className="text-2xl font-bold text-white">{activePreset.name}</h2>
              <p className="text-base text-gray-300 mt-1">{activePreset.description}</p>
            </div>
          </div>

          <p className="text-base text-gray-200 bg-black/35 border border-white/10 rounded-xl px-4 py-3">
            Draft only — review before copying or sharing. Nexus never posts or sends anything by itself.
          </p>

          {activePreset.noFabricatedSeoMetrics && (
            <p className="text-base text-amber-100 bg-amber-950/70 border border-amber-400/50 rounded-xl px-4 py-3">
              Accuracy rule: Nexus will never invent search volumes, difficulty scores, or rankings. Use a live SEO tool for real numbers.
            </p>
          )}
        </div>

        {/* Inline Feedback Notice */}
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

        {/* Fill-in Fields */}
        <div className="bg-white/5 backdrop-blur-xl rounded-3xl border border-white/15 p-6 space-y-5 shadow-xl">
          <h3 className="text-lg font-bold text-white">1. Fill in the details</h3>

          {activePreset.fields.map((field) => {
            const isDictatingHere = dictatingTarget === field.key;
            const inputId = `preset-field-${field.key}`;
            return (
              <div key={field.key} className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor={inputId}
                    className="text-base font-semibold text-white"
                  >
                    {field.label}
                    {field.required && (
                      <span className="text-[#ff8a5b] ml-1">(required)</span>
                    )}
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      startDictation(field.key, field.label, (spoken) =>
                        updateField(
                          field.key,
                          field.type === "textarea" && fieldValues[field.key]
                            ? `${fieldValues[field.key]}\n${spoken}`
                            : spoken
                        )
                      )
                    }
                    aria-label={
                      isDictatingHere
                        ? `Stop dictating ${field.label}`
                        : `Dictate ${field.label}`
                    }
                    className={`px-3.5 py-2 rounded-xl text-base font-bold min-h-[44px] flex items-center gap-2 transition-all cursor-pointer ${
                      isDictatingHere
                        ? "bg-[#ff4e00] text-white"
                        : "bg-white/10 text-gray-100 hover:bg-white/20"
                    }`}
                  >
                    {isDictatingHere ? (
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

                {field.type === "textarea" ? (
                  <textarea
                    id={inputId}
                    ref={field.key === "pageText" ? pageTextAreaRef : undefined}
                    rows={field.key === "pageText" ? 7 : 4}
                    placeholder={field.placeholder}
                    value={fieldValues[field.key] || ""}
                    onChange={(e) => updateField(field.key, e.target.value)}
                    className="w-full bg-black/50 border border-white/20 rounded-xl p-4 text-base text-white placeholder-gray-400 focus:outline-none focus:border-[#ff4e00] leading-relaxed"
                  />
                ) : (
                  <input
                    id={inputId}
                    type={field.type}
                    placeholder={field.placeholder}
                    value={fieldValues[field.key] || ""}
                    onChange={(e) => updateField(field.key, e.target.value)}
                    className="w-full bg-black/50 border border-white/20 rounded-xl p-4 text-base text-white placeholder-gray-400 focus:outline-none focus:border-[#ff4e00] min-h-[52px]"
                  />
                )}

                {field.helperText && (
                  <p className="text-sm text-gray-300">{field.helperText}</p>
                )}

                {/* SEO Fetch Page button right under Page URL */}
                {activePreset.supportsPageFetch && field.key === "pageUrl" && (
                  <div className="pt-1 space-y-3">
                    <button
                      type="button"
                      onClick={() => void handleFetchPage()}
                      disabled={isFetchingPage}
                      aria-label="Fetch webpage with puter.net.fetch"
                      className="px-5 py-3.5 rounded-xl bg-white/15 hover:bg-white/25 disabled:opacity-60 border border-white/20 text-white font-bold text-base min-h-[52px] flex items-center gap-2 cursor-pointer"
                    >
                      <Globe className="w-5 h-5 text-[#ff8a5b]" />
                      {isFetchingPage
                        ? "Fetching page with Puter..."
                        : "Fetch Page with Puter"}
                    </button>

                    {fetchNotice && (
                      <div
                        role="status"
                        className={`rounded-xl px-4 py-3 border text-base ${
                          fetchNotice.tone === "success"
                            ? "bg-emerald-950/75 border-emerald-400/50 text-emerald-100"
                            : "bg-rose-950/80 border-rose-400/60 text-rose-100"
                        }`}
                      >
                        {fetchNotice.text}
                      </div>
                    )}

                    {fetchedSummary && (
                      <div className="bg-black/45 border border-white/15 rounded-xl p-4 space-y-1">
                        <p className="text-sm font-bold text-emerald-300">
                          Actual data extracted from page HTML:
                        </p>
                        <pre className="text-sm text-gray-200 whitespace-pre-wrap font-mono leading-relaxed">
                          {fetchedSummary}
                        </pre>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Editable Prompt */}
        <div className="bg-white/5 backdrop-blur-xl rounded-3xl border border-white/15 p-6 space-y-4 shadow-xl">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="preset-prompt-editor"
              className="text-lg font-bold text-white"
            >
              2. Editable Prompt
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  startDictation("prompt", "Prompt", (spoken) =>
                    updatePrompt(activePreset.id, `${promptText}\n${spoken}`)
                  )
                }
                className={`px-3.5 py-2 rounded-xl text-base font-bold min-h-[44px] flex items-center gap-2 cursor-pointer ${
                  dictatingTarget === "prompt"
                    ? "bg-[#ff4e00] text-white"
                    : "bg-white/10 text-gray-100 hover:bg-white/20"
                }`}
              >
                <Mic className="w-4 h-4 text-[#ff8a5b]" />
                {dictatingTarget === "prompt" ? "Listening..." : "Dictate"}
              </button>
              <button
                type="button"
                onClick={() => setShowPromptPreview((v) => !v)}
                className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-base min-h-[44px] flex items-center gap-2 cursor-pointer"
              >
                <Eye className="w-4 h-4" />
                {showPromptPreview ? "Hide Preview" : "Preview"}
              </button>
              <button
                type="button"
                onClick={() => resetPrompt(activePreset)}
                className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-base min-h-[44px] flex items-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" /> Reset
              </button>
            </div>
          </div>

          <textarea
            id="preset-prompt-editor"
            rows={7}
            value={promptText}
            onChange={(e) => updatePrompt(activePreset.id, e.target.value)}
            className="w-full bg-black/50 border border-white/20 rounded-xl p-4 text-base text-white focus:outline-none focus:border-[#ff4e00] font-mono leading-relaxed"
          />

          <p className="text-sm text-gray-300">
            Placeholders like <span className="font-mono text-gray-100">{"{{topic}}"}</span> are filled in automatically with your fields above. Edits to this prompt are saved for next time.
          </p>

          {showPromptPreview && (
            <div className="bg-black/50 border border-white/15 rounded-xl p-4 space-y-1">
              <p className="text-sm font-bold text-white">
                Exact prompt that will be sent to{" "}
                {aiConfig.provider === "puter"
                  ? "Puter.js"
                  : aiConfig.provider.toUpperCase()}
                :
              </p>
              <pre className="text-sm text-gray-200 whitespace-pre-wrap leading-relaxed">
                {finalPromptPreview}
              </pre>
            </div>
          )}

          <button
            type="button"
            onClick={() => void handleGenerateDraft(activePreset)}
            disabled={isGenerating}
            aria-label={`Generate draft for ${activePreset.name}`}
            className="w-full py-4 px-6 rounded-2xl bg-[#ff4e00] hover:bg-[#ff6321] disabled:opacity-60 text-white font-bold text-lg min-h-[58px] shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            <Sparkles className="w-5 h-5" />
            {isGenerating
              ? "Generating draft..."
              : isOnline
              ? "Generate Draft"
              : "Generate Draft (Offline)"}
          </button>

          {genError && (
            <div
              role="alertdialog"
              aria-label="AI provider error"
              className="rounded-2xl bg-rose-950/85 border border-rose-400/60 p-5 space-y-3 text-rose-100"
            >
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-6 h-6 shrink-0 text-rose-300 mt-0.5" />
                <p className="text-base leading-relaxed">{genError.text}</p>
              </div>
              {genError.altConfig && (
                <div className="space-y-2.5">
                  <p className="text-base font-semibold text-white">
                    Nothing has been sent to {getProviderLabel(genError.altConfig.provider)} yet. Switch to {getProviderLabel(genError.altConfig.provider)} and send this draft request now?
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const next = genError.altConfig!;
                        const targetPreset = PRESET_TASKS.find(
                          (p) => p.id === genError.presetId
                        );
                        setGenError(null);
                        onSwitchProvider(next);
                        void handleGenerateDraft(targetPreset, next);
                      }}
                      className="px-5 py-3 rounded-xl bg-[#ff4e00] hover:bg-[#ff6321] text-white font-bold text-base min-h-[48px] cursor-pointer"
                    >
                      Yes, Switch to {getProviderLabel(genError.altConfig.provider)} &amp; Send
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const next = genError.altConfig!;
                        setGenError(null);
                        onSwitchProvider(next);
                        if (next.provider === "puter") onSwitchToPuter();
                      }}
                      className="px-5 py-3 rounded-xl bg-white/15 hover:bg-white/25 text-white font-bold text-base min-h-[48px] cursor-pointer"
                    >
                      Switch Only
                    </button>
                    <button
                      type="button"
                      onClick={() => setGenError(null)}
                      className="px-5 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-base min-h-[48px] cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Draft Review & Approval Panel */}
        {activeDraft && (
          <div
            ref={draftPanelRef}
            className={`backdrop-blur-xl rounded-3xl border p-6 space-y-5 shadow-2xl ${
              activeDraft.status === "Approved"
                ? "bg-emerald-950/35 border-emerald-400/50"
                : "bg-white/5 border-amber-400/50"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <h3 className="text-xl font-bold text-white">3. Review Draft</h3>
                <span
                  className={`inline-block text-sm font-bold px-3 py-1 rounded-full ${
                    activeDraft.status === "Approved"
                      ? "bg-emerald-500/20 text-emerald-200 border border-emerald-400/40"
                      : "bg-amber-500/20 text-amber-200 border border-amber-400/40"
                  }`}
                >
                  {activeDraft.status === "Approved"
                    ? "Approved — Ready to Copy or Share"
                    : "Draft — Waiting for your approval"}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onSpeak(activeDraft.content)}
                aria-label="Read draft aloud"
                className="px-4 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-base min-h-[48px] flex items-center gap-2 cursor-pointer"
              >
                <Volume2 className="w-5 h-5 text-[#ff8a5b]" /> Read Aloud
              </button>
            </div>

            {isEditingDraft ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="preset-draft-editor"
                    className="text-base font-semibold text-white"
                  >
                    Edit Draft Text
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      startDictation("draft-edit", "Draft Edit", (spoken) =>
                        setDraftEditText((prev) =>
                          prev ? `${prev}\n${spoken}` : spoken
                        )
                      )
                    }
                    className={`px-3.5 py-2 rounded-xl text-base font-bold min-h-[44px] flex items-center gap-2 cursor-pointer ${
                      dictatingTarget === "draft-edit"
                        ? "bg-[#ff4e00] text-white"
                        : "bg-white/10 text-gray-100 hover:bg-white/20"
                    }`}
                  >
                    <Mic className="w-4 h-4 text-[#ff8a5b]" />
                    {dictatingTarget === "draft-edit" ? "Listening..." : "Dictate"}
                  </button>
                </div>
                <textarea
                  id="preset-draft-editor"
                  rows={10}
                  value={draftEditText}
                  onChange={(e) => setDraftEditText(e.target.value)}
                  className="w-full bg-black/55 border border-white/25 rounded-2xl p-4 text-base text-white focus:outline-none focus:border-[#ff4e00] leading-relaxed"
                />
                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => handleSaveDraftEdit()}
                    className="flex-1 py-3.5 px-5 rounded-xl bg-[#ff4e00] hover:bg-[#ff6321] text-white font-bold text-base min-h-[52px] cursor-pointer"
                  >
                    Save Edit (as Draft)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsEditingDraft(false);
                      setDraftEditText(activeDraft.content);
                    }}
                    className="px-5 py-3.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-base min-h-[52px] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="bg-black/45 border border-white/15 rounded-2xl p-5 max-h-[55vh] overflow-y-auto">
                  <pre className="text-base text-gray-100 whitespace-pre-wrap font-sans leading-relaxed">
                    {activeDraft.content}
                  </pre>
                </div>

                {activeDraft.status === "Draft" ? (
                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={handleApproveDraft}
                      aria-label="Approve draft"
                      className="flex-1 py-4 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-base min-h-[54px] flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <CheckCircle className="w-5 h-5" /> Approve
                    </button>
                    <button
                      type="button"
                      onClick={handleStartEditDraft}
                      aria-label="Edit draft"
                      className="flex-1 py-4 px-5 rounded-xl bg-white/15 hover:bg-white/25 text-white font-bold text-base min-h-[54px] flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Edit3 className="w-5 h-5" /> Edit
                    </button>
                    <button
                      type="button"
                      onClick={handleDiscardDraft}
                      aria-label="Discard draft"
                      className="flex-1 py-4 px-5 rounded-xl bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/40 text-rose-100 font-bold text-base min-h-[54px] flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Trash2 className="w-5 h-5" /> Discard
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <p className="text-base text-emerald-200">
                      Approved. Copy or share this yourself — Nexus will never post or send it automatically.
                    </p>
                    <div className="flex flex-wrap gap-3">
                      <button
                        type="button"
                        onClick={() => void handleCopyDraft()}
                        aria-label="Copy approved draft"
                        className="flex-1 py-4 px-5 rounded-xl bg-[#ff4e00] hover:bg-[#ff6321] text-white font-bold text-base min-h-[54px] flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Copy className="w-5 h-5" /> Copy
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleShareDraft()}
                        aria-label="Share approved draft"
                        className="flex-1 py-4 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-base min-h-[54px] flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Share2 className="w-5 h-5" /> Share
                      </button>
                      <button
                        type="button"
                        onClick={handleStartEditDraft}
                        aria-label="Edit approved draft (returns to Draft)"
                        className="px-5 py-4 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-base min-h-[54px] flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Edit3 className="w-5 h-5" /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={handleDiscardDraft}
                        aria-label="Discard draft"
                        className="px-5 py-4 rounded-xl bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/40 text-rose-100 font-bold text-base min-h-[54px] flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Trash2 className="w-5 h-5" /> Discard
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    );
  }
);
