import React, { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  Mic,
  MicOff,
  Play,
  History,
  Settings,
  MessageSquare,
  ChevronRight,
  CheckCircle,
  Smartphone,
  Plus,
  Trash2,
  Eye,
  EyeOff,
  Webhook,
  Bell,
  X,
  AlertTriangle,
} from "lucide-react";
import { callAIModel, AIProviderConfig } from "./aiProvider";
import { useOnlineStatus } from "./hooks/useOnlineStatus";
import { PWAInstallButton } from "./components/PWAInstallButton";
import { OfflineIndicator } from "./components/OfflineIndicator";
import {
  PresetTaskLibrary,
  PresetLibraryHandle,
} from "./components/PresetTaskLibrary";
import { PRESET_TASKS, PresetDraftRecord } from "./presets";
import {
  DEVICE_KEYS,
  PUTER_KEYS,
  isPuterAvailable,
  readLocalJSON,
  loadFromPuterKV,
  saveToStorage,
  readMacroDroidWebhookUrl,
  saveMacroDroidWebhookUrl,
  deleteMacroDroidWebhookUrl,
  isValidWebhookBaseUrl,
} from "./storage";

type ActionType =
  | "open_app"
  | "open_link"
  | "set_reminder"
  | "speak_text"
  | "macrodroid_webhook";

interface AutomationAction {
  id: string;
  name: string;
  type: ActionType;
  target: string;
  status: "Draft" | "Approved";
}

interface ChatMessage {
  role: "user" | "nexus";
  text: string;
  canSwitchToPuter?: boolean;
}

interface AuditLogEntry {
  id: string;
  actionName: string;
  status: string;
  time: string;
}

const DEFAULT_ACTIONS: AutomationAction[] = [
  {
    id: "1",
    name: "Welcome Greeting",
    type: "speak_text",
    target: "Welcome to Nexus Core.",
    status: "Approved",
  },
  {
    id: "2",
    name: "Open Google",
    type: "open_link",
    target: "https://www.google.com",
    status: "Draft",
  },
];

const DEFAULT_MESSAGES: ChatMessage[] = [
  {
    role: "nexus",
    text: "Hello! I'm Nexus, an AI assistant for hands-free automation. I run right on your device with Puter.js for AI and storage. How can I help you today?",
  },
];

const ACTION_TYPE_LABELS: Record<ActionType, string> = {
  open_app: "Open App",
  open_link: "Open Link",
  set_reminder: "Set Reminder",
  speak_text: "Speak Text",
  macrodroid_webhook: "MacroDroid Webhook",
};

const ACTION_TARGET_HINTS: Record<ActionType, string> = {
  open_app: "App link or package name (e.g. com.android.chrome)",
  open_link: "Full website address (e.g. https://www.google.com)",
  set_reminder: "Reminder text (e.g. Take evening medication)",
  speak_text: "Sentence to read aloud",
  macrodroid_webhook: "Webhook trigger name (e.g. lights_on)",
};

export default function App() {
  const isOnline = useOnlineStatus();
  const [isListening, setIsListening] = useState(false);
  const [isHandsFree, setIsHandsFree] = useState(false);
  const [systemAlert, setSystemAlert] = useState<string | null>(null);
  const [activeReminder, setActiveReminder] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<{
    tone: "info" | "success" | "warning" | "error";
    text: string;
  } | null>(null);
  const [liveTranscript, setLiveTranscript] = useState("");
  const isHandsFreeRef = useRef(false);
  const retryCountRef = useRef(0);

  // Device-only settings (never sent to Puter.js, never logged)
  const [aiConfig, setAiConfig] = useState<AIProviderConfig>(() =>
    readLocalJSON<AIProviderConfig>(DEVICE_KEYS.aiConfig, { provider: "puter" })
  );
  const [showApiKey, setShowApiKey] = useState(false);

  const [webhookBaseUrl, setWebhookBaseUrl] = useState<string>(() =>
    readMacroDroidWebhookUrl()
  );
  const [webhookInput, setWebhookInput] = useState<string>(() =>
    readMacroDroidWebhookUrl()
  );
  const [showWebhookUrl, setShowWebhookUrl] = useState(false);
  const [webhookNotice, setWebhookNotice] = useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);

  const [flirtingEnabled, setFlirtingEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem(DEVICE_KEYS.flirting) === "true";
    } catch {
      return false;
    }
  });

  // App data (mirrored locally for instant offline load + synced to Puter.js KV when online)
  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    readLocalJSON<ChatMessage[]>(PUTER_KEYS.messages, DEFAULT_MESSAGES)
  );
  const [actions, setActions] = useState<AutomationAction[]>(() =>
    readLocalJSON<AutomationAction[]>(PUTER_KEYS.actions, DEFAULT_ACTIONS)
  );
  const [logs, setLogs] = useState<AuditLogEntry[]>(() =>
    readLocalJSON<AuditLogEntry[]>(PUTER_KEYS.logs, [])
  );
  const [presetDrafts, setPresetDrafts] = useState<PresetDraftRecord[]>(() =>
    readLocalJSON<PresetDraftRecord[]>(PUTER_KEYS.presetDrafts, [])
  );
  const [presetPrompts, setPresetPrompts] = useState<Record<string, string>>(() =>
    readLocalJSON<Record<string, string>>(PUTER_KEYS.presetPrompts, {})
  );
  const [puterSynced, setPuterSynced] = useState(false);

  const [input, setInput] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);
  const [activeTab, setActiveTab] = useState<
    "actions" | "presets" | "chat" | "logs" | "settings"
  >("actions");

  const [isCreating, setIsCreating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formName, setFormName] = useState("");
  const [formType, setFormType] = useState<ActionType>("open_app");
  const [formTarget, setFormTarget] = useState("");

  const messagesRef = useRef(messages);
  const actionsRef = useRef(actions);
  const activeTabRef = useRef(activeTab);
  const aiConfigRef = useRef(aiConfig);
  const flirtingRef = useRef(flirtingEnabled);
  const webhookBaseUrlRef = useRef(webhookBaseUrl);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<any>(null);
  const isStartedRef = useRef(false);
  const pausedForDictationRef = useRef(false);
  const presetLibraryRef = useRef<PresetLibraryHandle>(null);
  const handleVoiceCommandRef = useRef<(cmd: string) => void>(() => {});
  const puterHydratedRef = useRef(false);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    actionsRef.current = actions;
  }, [actions]);

  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  useEffect(() => {
    aiConfigRef.current = aiConfig;
    try {
      localStorage.setItem(DEVICE_KEYS.aiConfig, JSON.stringify(aiConfig));
    } catch {
      // Ignore quota errors
    }
  }, [aiConfig]);

  useEffect(() => {
    flirtingRef.current = flirtingEnabled;
    try {
      localStorage.setItem(DEVICE_KEYS.flirting, String(flirtingEnabled));
    } catch {
      // Ignore quota errors
    }
  }, [flirtingEnabled]);

  useEffect(() => {
    webhookBaseUrlRef.current = webhookBaseUrl;
  }, [webhookBaseUrl]);

  // Persist non-sensitive data locally and to Puter.js KV when online
  useEffect(() => {
    if (!puterHydratedRef.current) {
      try {
        localStorage.setItem(PUTER_KEYS.actions, JSON.stringify(actions));
      } catch {}
      return;
    }
    void saveToStorage(PUTER_KEYS.actions, actions).then((ok) => {
      if (ok) setPuterSynced(true);
    });
  }, [actions]);

  useEffect(() => {
    if (!puterHydratedRef.current) {
      try {
        localStorage.setItem(PUTER_KEYS.logs, JSON.stringify(logs));
      } catch {}
      return;
    }
    void saveToStorage(PUTER_KEYS.logs, logs);
  }, [logs]);

  useEffect(() => {
    if (!puterHydratedRef.current) {
      try {
        localStorage.setItem(PUTER_KEYS.messages, JSON.stringify(messages));
      } catch {}
      return;
    }
    void saveToStorage(PUTER_KEYS.messages, messages);
  }, [messages]);

  useEffect(() => {
    if (!puterHydratedRef.current) {
      try {
        localStorage.setItem(PUTER_KEYS.presetDrafts, JSON.stringify(presetDrafts));
      } catch {}
      return;
    }
    void saveToStorage(PUTER_KEYS.presetDrafts, presetDrafts);
  }, [presetDrafts]);

  useEffect(() => {
    if (!puterHydratedRef.current) {
      try {
        localStorage.setItem(PUTER_KEYS.presetPrompts, JSON.stringify(presetPrompts));
      } catch {}
      return;
    }
    void saveToStorage(PUTER_KEYS.presetPrompts, presetPrompts);
  }, [presetPrompts]);

  // Hydrate saved actions, logs, messages, and presets from Puter.js KV when online
  useEffect(() => {
    let cancelled = false;
    const hydrate = async () => {
      if (!navigator.onLine || !isPuterAvailable()) return false;
      const [
        remoteActions,
        remoteLogs,
        remoteMessages,
        remoteDrafts,
        remotePrompts,
      ] = await Promise.all([
        loadFromPuterKV<AutomationAction[]>(PUTER_KEYS.actions),
        loadFromPuterKV<AuditLogEntry[]>(PUTER_KEYS.logs),
        loadFromPuterKV<ChatMessage[]>(PUTER_KEYS.messages),
        loadFromPuterKV<PresetDraftRecord[]>(PUTER_KEYS.presetDrafts),
        loadFromPuterKV<Record<string, string>>(PUTER_KEYS.presetPrompts),
      ]);
      if (cancelled) return true;
      if (remoteActions && Array.isArray(remoteActions) && remoteActions.length > 0) {
        setActions(remoteActions);
      }
      if (remoteLogs && Array.isArray(remoteLogs)) {
        setLogs(remoteLogs);
      }
      if (remoteMessages && Array.isArray(remoteMessages) && remoteMessages.length > 0) {
        setMessages(remoteMessages);
      }
      if (remoteDrafts && Array.isArray(remoteDrafts)) {
        setPresetDrafts(remoteDrafts);
      }
      if (remotePrompts && typeof remotePrompts === "object") {
        setPresetPrompts(remotePrompts);
      }
      puterHydratedRef.current = true;
      setPuterSynced(true);
      return true;
    };

    const timer = window.setInterval(async () => {
      const done = await hydrate();
      if (done) window.clearInterval(timer);
    }, 600);

    // Ensure local writes persist cleanly even if user stays offline
    const fallbackTimer = window.setTimeout(() => {
      puterHydratedRef.current = true;
    }, 2500);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.clearTimeout(fallbackTimer);
    };
  }, [isOnline]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isProcessing]);

  useEffect(() => {
    isHandsFreeRef.current = isHandsFree;
  }, [isHandsFree]);

  // Voice Recognition Setup
  useEffect(() => {
    const SpeechRecognition =
      typeof window !== "undefined"
        ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
        : null;

    if (!SpeechRecognition) return;

    const recognition = new SpeechRecognition();
    recognitionRef.current = recognition;
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = "en-US";

    recognition.onstart = () => {
      isStartedRef.current = true;
      setIsListening(true);
      retryCountRef.current = 0;
      setSystemAlert(null);
    };

    recognition.onresult = (event: any) => {
      let interimOrFinal = "";
      for (let i = 0; i < event.results.length; i++) {
        interimOrFinal += event.results[i][0].transcript;
      }
      setLiveTranscript(interimOrFinal.trim());

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        if (result.isFinal) {
          const transcript = result[0].transcript.toLowerCase();
          const wakePhrases = ["nexus core", "hey nexus", "okay nexus"];
          const foundPhrase = wakePhrases.find((p) => transcript.includes(p));

          if (foundPhrase) {
            const parts = transcript.split(foundPhrase);
            const command = parts[parts.length - 1]?.trim();
            if (command) {
              handleVoiceCommandRef.current(command);
            }
          }
        }
      }
    };

    recognition.onerror = (event: any) => {
      isStartedRef.current = false;
      if (event.error === "not-allowed") {
        setIsListening(false);
        setIsHandsFree(false);
        setSystemAlert("Microphone permission was denied. Enable it in your browser settings.");
      } else if (event.error === "network") {
        retryCountRef.current += 1;
        setSystemAlert("Voice recognition needs an internet connection on this browser.");
      } else if (event.error !== "aborted" && event.error !== "no-speech") {
        setSystemAlert(`Voice input stopped (${event.error}).`);
      }
    };

    recognition.onend = () => {
      isStartedRef.current = false;
      setIsListening(false);
      if (
        isHandsFreeRef.current &&
        !pausedForDictationRef.current &&
        retryCountRef.current < 5
      ) {
        const backoff = Math.min(800 * Math.pow(1.5, retryCountRef.current), 6000);
        window.setTimeout(() => {
          if (
            isHandsFreeRef.current &&
            !pausedForDictationRef.current &&
            !isStartedRef.current
          ) {
            try {
              recognition.start();
            } catch {
              // Ignore start race errors
            }
          }
        }, backoff);
      }
    };

    return () => {
      try {
        recognition.stop();
      } catch {
        // Ignore cleanup errors
      }
    };
  }, []);

  const pauseWakeListening = (): boolean => {
    const wasActive = isHandsFreeRef.current || isStartedRef.current;
    pausedForDictationRef.current = true;
    if (isStartedRef.current && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {}
    }
    setIsListening(false);
    return wasActive;
  };

  const resumeWakeListening = () => {
    pausedForDictationRef.current = false;
    if (isHandsFreeRef.current && !isStartedRef.current && recognitionRef.current) {
      try {
        recognitionRef.current.start();
      } catch {}
    }
  };

  const speak = (text: string) => {
    if (typeof window === "undefined" || !window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    if (isStartedRef.current && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {}
    }

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.pitch = 1.05;
    utterance.rate = 0.92;

    utterance.onend = () => {
      if (
        isHandsFreeRef.current &&
        !pausedForDictationRef.current &&
        !isStartedRef.current &&
        recognitionRef.current
      ) {
        try {
          recognitionRef.current.start();
        } catch {}
      }
    };

    utterance.onerror = () => {
      if (
        isHandsFreeRef.current &&
        !pausedForDictationRef.current &&
        !isStartedRef.current &&
        recognitionRef.current
      ) {
        try {
          recognitionRef.current.start();
        } catch {}
      }
    };

    window.speechSynthesis.speak(utterance);
  };

  const logRun = (actionName: string, status: string) => {
    const newLog: AuditLogEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      actionName,
      status,
      time: new Date().toLocaleString(),
    };
    setLogs((prev) => [newLog, ...prev].slice(0, 100));
  };

  const executeAction = async (action: AutomationAction) => {
    if (action.status !== "Approved") {
      const msg = `"${action.name}" is still a Draft. Review and tap Approve before running it.`;
      setActionFeedback({ tone: "warning", text: msg });
      speak(msg);
      logRun(action.name, "Denied (Draft)");
      return;
    }

    // Strict offline checks — NEVER queue actions to run later automatically
    if (action.type === "macrodroid_webhook") {
      if (!navigator.onLine) {
        const msg = `Cannot run "${action.name}" while offline. It was not queued and will not run later automatically. Please run it again when you're back online.`;
        setActionFeedback({ tone: "error", text: msg });
        speak(msg);
        logRun(action.name, "Blocked (Offline — not queued)");
        return;
      }

      const base = webhookBaseUrlRef.current.trim();
      if (!base || !isValidWebhookBaseUrl(base)) {
        const msg = `Add your MacroDroid webhook base address in Settings before running "${action.name}".`;
        setActionFeedback({ tone: "error", text: msg });
        setActiveTab("settings");
        speak(msg);
        logRun(action.name, "Blocked (No webhook address set)");
        return;
      }

      const cleanBase = base.replace(/\/+$/, "");
      const cleanId = action.target.trim().replace(/^\/+/, "");
      if (!cleanId) {
        const msg = `"${action.name}" is missing a webhook trigger name.`;
        setActionFeedback({ tone: "error", text: msg });
        speak(msg);
        logRun(action.name, "Failed (Missing trigger name)");
        return;
      }

      setActionFeedback({ tone: "info", text: `Sending "${action.name}" to MacroDroid...` });
      try {
        const response = await fetch(`${cleanBase}/${encodeURIComponent(cleanId)}`, {
          method: "GET",
          mode: "no-cors",
        });
        // Note: MacroDroid webhooks often omit CORS headers, returning an opaque response
        // when triggered from a static browser app. Report honestly rather than claiming confirmation.
        if (response.type === "opaque") {
          const msg = `Sent "${action.name}" to your MacroDroid webhook. Because browsers hide cross-site responses, please check MacroDroid to confirm it ran.`;
          setActionFeedback({ tone: "info", text: msg });
          speak(`Request sent for ${action.name}. Please check MacroDroid to confirm.`);
          logRun(action.name, "Request sent (unconfirmed)");
        } else if (response.ok) {
          const msg = `MacroDroid confirmed "${action.name}".`;
          setActionFeedback({ tone: "success", text: msg });
          speak(msg);
          logRun(action.name, "Ran successfully");
        } else {
          const msg = `MacroDroid returned an error (HTTP ${response.status}) for "${action.name}".`;
          setActionFeedback({ tone: "error", text: msg });
          speak(msg);
          logRun(action.name, `Failed (HTTP ${response.status})`);
        }
      } catch {
        const msg = `Couldn't reach your MacroDroid webhook for "${action.name}". Check your internet connection and webhook address. Nothing was queued for later.`;
        setActionFeedback({ tone: "error", text: msg });
        speak(msg);
        logRun(action.name, "Failed (Network error — not queued)");
      }
      return;
    }

    if (action.type === "open_link") {
      if (!navigator.onLine) {
        const msg = `Cannot open web link "${action.name}" while offline. It was not queued for later.`;
        setActionFeedback({ tone: "error", text: msg });
        speak(msg);
        logRun(action.name, "Blocked (Offline — not queued)");
        return;
      }
      try {
        const parsed = new URL(action.target);
        if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
          throw new Error("Invalid link protocol");
        }
        window.open(parsed.toString(), "_blank", "noopener,noreferrer");
        const msg = `Opened link for "${action.name}".`;
        setActionFeedback({ tone: "success", text: msg });
        speak(msg);
        logRun(action.name, "Opened link");
      } catch {
        const msg = `"${action.name}" does not have a valid http or https web address.`;
        setActionFeedback({ tone: "error", text: msg });
        speak(msg);
        logRun(action.name, "Failed (Invalid URL)");
      }
      return;
    }

    if (action.type === "speak_text") {
      logRun(action.name, "Spoke text");
      setActionFeedback({ tone: "success", text: `Speaking "${action.name}".` });
      speak(action.target);
      return;
    }

    if (action.type === "open_app") {
      const target = action.target.trim();
      if (!target) {
        setActionFeedback({ tone: "error", text: `"${action.name}" has no app identifier.` });
        logRun(action.name, "Failed (Empty target)");
        return;
      }
      window.open(`intent://${target}#Intent;end`, "_blank", "noopener,noreferrer");
      const msg = `Asked Android to open "${action.name}".`;
      setActionFeedback({ tone: "info", text: msg });
      speak(msg);
      logRun(action.name, "Launch requested");
      return;
    }

    if (action.type === "set_reminder") {
      setActiveReminder(action.target);
      const msg = `Reminder shown: ${action.target}`;
      setActionFeedback({ tone: "success", text: msg });
      speak(`Reminder: ${action.target}`);
      logRun(action.name, "Reminder displayed");
    }
  };

  const handleSendMessage = async (text: string = input) => {
    const trimmed = text.trim();
    if (!trimmed) return;

    const newMessages: ChatMessage[] = [
      ...messagesRef.current,
      { role: "user", text: trimmed },
    ];
    setMessages(newMessages);
    setInput("");

    if (!navigator.onLine) {
      const offlineReply =
        "You're offline right now, so I can't reach the AI service. Your message was saved locally, and nothing will be sent or run automatically later.";
      setMessages([...newMessages, { role: "nexus", text: offlineReply }]);
      speak(offlineReply);
      return;
    }

    setIsProcessing(true);

    const toneInstruction = flirtingRef.current
      ? "You are warm, supportive, and playfully flirty."
      : "You are a warm, honest, helpful AI assistant. Flirting is disabled.";

    const systemPrompt = `You are Nexus, an AI assistant for hands-free automation.
${toneInstruction}
You are strictly honest that you are an AI. You never claim to have executed actions, opened apps, triggered webhooks, or saved settings yourself.
Actions currently saved on the user's device: ${JSON.stringify(
      actionsRef.current.map(({ name, type, status }) => ({ name, type, status }))
    )}`;

    const { text: responseText, error, canSwitchToPuter } = await callAIModel(
      newMessages,
      systemPrompt,
      aiConfigRef.current
    );

    if (error) {
      setMessages([
        ...newMessages,
        {
          role: "nexus",
          text: error,
          canSwitchToPuter,
        },
      ]);
      speak(error);
      setIsProcessing(false);
      return;
    }

    const nexusText = responseText || "I'm here to help.";
    setMessages([...newMessages, { role: "nexus", text: nexusText }]);
    speak(nexusText);
    setIsProcessing(false);
  };

  const handleVoiceCommand = (cmd: string) => {
    const lower = cmd.toLowerCase().trim().replace(/[.!?]+$/g, "").trim();
    if (lower.includes("stop talking") || lower.includes("be quiet")) {
      window.speechSynthesis?.cancel();
      return;
    }
    if (lower.includes("stop listening") || lower.includes("go offline")) {
      setIsHandsFree(false);
      try {
        recognitionRef.current?.stop();
      } catch {}
      setIsListening(false);
      speak("Microphone paused.");
      return;
    }
    // Voice scrolling anywhere in the app
    if (lower === "scroll down") {
      window.scrollBy({ top: 420, behavior: "smooth" });
      return;
    }
    if (lower === "scroll up") {
      window.scrollBy({ top: -420, behavior: "smooth" });
      return;
    }
    if (lower === "scroll to top" || lower === "go to top") {
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    if (lower === "scroll to bottom" || lower === "go to bottom") {
      window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" });
      return;
    }
    if (
      lower.includes("presets tab") ||
      lower.includes("open presets") ||
      lower.includes("show presets") ||
      lower.includes("task library") ||
      lower.includes("open tasks") ||
      lower.includes("show tasks")
    ) {
      setActiveTab("presets");
      speak("Opened presets library.");
      return;
    }
    if (lower.includes("actions tab") || lower.includes("open actions") || lower.includes("show actions")) {
      setActiveTab("actions");
      speak("Opened actions.");
      return;
    }
    if (lower.includes("chat tab") || lower.includes("open chat") || lower.includes("show chat")) {
      setActiveTab("chat");
      speak("Opened chat.");
      return;
    }
    if (lower.includes("logs tab") || lower.includes("open logs") || lower.includes("show logs")) {
      setActiveTab("logs");
      speak("Opened logs.");
      return;
    }
    if (lower.includes("settings tab") || lower.includes("open settings") || lower.includes("show settings")) {
      setActiveTab("settings");
      speak("Opened settings.");
      return;
    }

    // Route active preset commands directly when on the Presets tab
    if (activeTabRef.current === "presets") {
      const handled = presetLibraryRef.current?.handleVoiceCommand(cmd);
      if (handled) return;
    }

    // Allow jumping straight into a preset or category from any tab by voice
    const strippedPreset = lower
      .replace(/^(open|select|start|choose|launch|show)\s+/, "")
      .trim();
    const matchedPreset = PRESET_TASKS.find(
      (p) =>
        p.name.toLowerCase() === strippedPreset ||
        p.voiceAliases.some((a) => strippedPreset === a)
    );
    if (matchedPreset) {
      setActiveTab("presets");
      presetLibraryRef.current?.openPresetById(matchedPreset.id);
      speak(`Opened ${matchedPreset.name}.`);
      return;
    }
    if (
      lower === "show social" ||
      lower === "show seo" ||
      lower === "show everyday" ||
      lower === "social presets" ||
      lower === "seo presets" ||
      lower === "everyday presets"
    ) {
      setActiveTab("presets");
      presetLibraryRef.current?.handleVoiceCommand(cmd);
      return;
    }

    if (lower.startsWith("run ")) {
      const targetName = lower.replace(/^run\s+/, "").trim();
      const match = actionsRef.current.find((a) =>
        a.name.toLowerCase().includes(targetName)
      );
      if (match) {
        void executeAction(match);
        return;
      }
      speak(`I couldn't find an action named ${targetName}.`);
      return;
    }
    setActiveTab("chat");
    void handleSendMessage(cmd);
  };

  useEffect(() => {
    handleVoiceCommandRef.current = handleVoiceCommand;
  });

  const saveFormAction = () => {
    if (!formName.trim() || !formTarget.trim()) {
      setActionFeedback({
        tone: "warning",
        text: "Please enter both an action name and a target value.",
      });
      return;
    }

    if (editingId) {
      setActions((prev) =>
        prev.map((a) =>
          a.id === editingId
            ? {
                ...a,
                name: formName.trim(),
                type: formType,
                target: formTarget.trim(),
                status: "Draft",
              }
            : a
        )
      );
      setEditingId(null);
      setActionFeedback({
        tone: "info",
        text: `"${formName.trim()}" updated and returned to Draft until you approve it again.`,
      });
      speak("Action updated. Status reset to Draft.");
    } else {
      const newAct: AutomationAction = {
        id: Date.now().toString(),
        name: formName.trim(),
        type: formType,
        target: formTarget.trim(),
        status: "Draft",
      };
      setActions((prev) => [...prev, newAct]);
      setActionFeedback({
        tone: "info",
        text: `"${newAct.name}" saved as Draft. Tap Approve when you're ready to allow it to run.`,
      });
      speak("New action created as Draft.");
    }

    setIsCreating(false);
    setFormName("");
    setFormTarget("");
  };

  const approveAction = (id: string) => {
    const target = actions.find((a) => a.id === id);
    setActions((prev) =>
      prev.map((a) => (a.id === id ? { ...a, status: "Approved" } : a))
    );
    if (target) {
      setActionFeedback({
        tone: "success",
        text: `"${target.name}" approved.`,
      });
      speak(`${target.name} approved.`);
    }
  };

  const deleteAction = (id: string) => {
    const target = actions.find((a) => a.id === id);
    setActions((prev) => prev.filter((a) => a.id !== id));
    if (editingId === id) {
      setEditingId(null);
      setIsCreating(false);
    }
    if (target) {
      setActionFeedback({ tone: "info", text: `Removed "${target.name}".` });
      logRun(target.name, "Deleted by user");
    }
  };

  const handleSaveWebhookUrl = () => {
    const trimmed = webhookInput.trim();
    if (!trimmed) {
      setWebhookNotice({
        tone: "error",
        text: "Enter your MacroDroid webhook base address (starting with https://), or tap Delete to clear it.",
      });
      return;
    }
    if (!isValidWebhookBaseUrl(trimmed)) {
      setWebhookNotice({
        tone: "error",
        text: "That does not look like a valid web address. It must start with https:// or http://.",
      });
      return;
    }
    saveMacroDroidWebhookUrl(trimmed);
    setWebhookBaseUrl(trimmed);
    setWebhookNotice({
      tone: "success",
      text: "Saved on this device only. It is never uploaded or logged.",
    });
    speak("MacroDroid webhook address saved on this device.");
  };

  const handleDeleteWebhookUrl = () => {
    deleteMacroDroidWebhookUrl();
    setWebhookBaseUrl("");
    setWebhookInput("");
    setWebhookNotice({
      tone: "success",
      text: "Deleted your MacroDroid webhook address from this device.",
    });
    speak("MacroDroid webhook address deleted.");
  };

  const switchBackToPuter = () => {
    setAiConfig({ provider: "puter" });
    setMessages((prev) => [
      ...prev,
      {
        role: "nexus",
        text: "Switched back to Puter.js (default AI). What would you like to ask?",
      },
    ]);
    speak("Switched back to Puter.js.");
  };

  const toggleListening = () => {
    if (!recognitionRef.current) {
      setSystemAlert("Voice recognition is not supported in this browser.");
      return;
    }
    if (isListening || isStartedRef.current) {
      setIsHandsFree(false);
      try {
        recognitionRef.current.stop();
      } catch {}
      setIsListening(false);
      speak("Microphone paused.");
    } else {
      retryCountRef.current = 0;
      setIsHandsFree(true);
      setSystemAlert(null);
      try {
        recognitionRef.current.start();
      } catch {
        setSystemAlert("Couldn't start voice input. Try tapping the mic again.");
      }
    }
  };

  return (
    <div className="min-h-screen bg-[#0a0502] text-[#e0d8d0] font-sans selection:bg-[#ff4e00]/30 pb-14">
      <div className="fixed inset-0 pointer-events-none overflow-hidden">
        <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-[#ff4e00]/10 blur-[120px] rounded-full" />
        <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-[#3a1510]/30 blur-[120px] rounded-full" />
      </div>

      <div className="relative z-10 max-w-4xl mx-auto min-h-screen flex flex-col p-4 md:p-6">
        {/* Header */}
        <header className="flex items-center justify-between gap-4 mb-5 bg-white/5 backdrop-blur-xl p-4 rounded-3xl border border-white/10 shadow-xl">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-12 h-12 shrink-0 rounded-2xl bg-gradient-to-tr from-[#ff4e00] to-[#3a1510] flex items-center justify-center shadow-[0_0_20px_rgba(255,78,0,0.4)]">
              <Smartphone className="text-white w-6 h-6" />
            </div>
            <div className="min-w-0">
              <h1 className="text-2xl font-light tracking-tight text-white truncate">
                NEXUS <span className="text-[#ff4e00] font-medium">CORE</span>
              </h1>
              <p className="text-sm text-[#c4c8d0] font-medium truncate">
                AI: {aiConfig.provider === "puter" ? "Puter.js" : aiConfig.provider.toUpperCase()}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={toggleListening}
            aria-label={isListening ? "Stop voice listening" : "Start voice listening"}
            className={`px-4 py-3 rounded-2xl transition-all min-h-[52px] min-w-[52px] flex items-center justify-center gap-2 font-bold text-base cursor-pointer ${
              isListening
                ? "bg-[#ff4e00] text-white shadow-[0_0_18px_rgba(255,78,0,0.6)]"
                : "bg-white/10 text-white hover:bg-white/20"
            }`}
          >
            {isListening ? <Mic className="w-6 h-6" /> : <MicOff className="w-6 h-6" />}
            <span className="hidden sm:inline">{isListening ? "Listening" : "Speak"}</span>
          </button>
        </header>

        {/* Offline Banner */}
        <OfflineIndicator />

        {/* Live Voice Transcript (visible on every tab while listening) */}
        {isListening && liveTranscript && (
          <div
            role="status"
            aria-live="polite"
            className="mb-4 rounded-2xl bg-black/50 border border-[#ff4e00]/40 px-5 py-3 text-base text-[#ff9366] font-semibold italic"
          >
            Heard: “{liveTranscript}”
          </div>
        )}

        {/* Large PWA Install Button & Simple Instructions */}
        <PWAInstallButton variant="banner" />

        {/* Voice / System Alert */}
        {systemAlert && (
          <div
            role="alert"
            className="mb-5 flex items-start justify-between gap-3 rounded-2xl bg-rose-950/85 border border-rose-400/50 px-5 py-4 text-rose-100"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-6 h-6 shrink-0 text-rose-300 mt-0.5" />
              <p className="text-base leading-snug">{systemAlert}</p>
            </div>
            <button
              type="button"
              onClick={() => setSystemAlert(null)}
              aria-label="Dismiss alert"
              className="p-2 rounded-xl hover:bg-white/10 text-rose-200 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        )}

        {/* Active Reminder Banner (replaces window.alert) */}
        {activeReminder && (
          <div
            role="status"
            aria-live="polite"
            className="mb-5 flex items-start justify-between gap-3 rounded-2xl bg-emerald-950/85 border border-emerald-400/60 px-5 py-4 text-emerald-50"
          >
            <div className="flex items-start gap-3">
              <Bell className="w-6 h-6 shrink-0 text-emerald-300 mt-0.5" />
              <div>
                <p className="text-base font-bold text-emerald-200">Reminder</p>
                <p className="text-base mt-0.5">{activeReminder}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveReminder(null)}
              aria-label="Dismiss reminder"
              className="p-2 rounded-xl hover:bg-white/10 text-emerald-100 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        )}

        {/* Navigation Tabs */}
        <nav
          aria-label="Main navigation"
          className="flex flex-wrap sm:flex-nowrap bg-white/10 rounded-2xl p-1.5 border border-white/15 mb-6 shadow-md gap-1"
        >
          {(["actions", "presets", "chat", "logs", "settings"] as const).map((tab) => (
            <button
              type="button"
              key={tab}
              onClick={() => setActiveTab(tab)}
              aria-label={`Switch to ${tab} tab`}
              aria-current={activeTab === tab ? "page" : undefined}
              className={`flex-1 min-w-[92px] py-3 px-2 rounded-xl text-base font-bold transition-all min-h-[50px] flex items-center justify-center cursor-pointer ${
                activeTab === tab
                  ? "bg-[#ff4e00] text-white shadow-lg"
                  : "text-gray-200 hover:text-white hover:bg-white/5"
              }`}
            >
              {tab.charAt(0).toUpperCase() + tab.slice(1)}
            </button>
          ))}
        </nav>

        {/* Main Content */}
        <main className="flex-1 flex flex-col">
          {/* Preset Task Library Tab (kept mounted so drafts & voice handle persist across tabs) */}
          <div className={activeTab === "presets" ? "block" : "hidden"}>
            <PresetTaskLibrary
              ref={presetLibraryRef}
              aiConfig={aiConfig}
              flirtingEnabled={flirtingEnabled}
              isOnline={isOnline}
              savedDrafts={presetDrafts}
              customPrompts={presetPrompts}
              onSaveDrafts={setPresetDrafts}
              onSaveCustomPrompts={setPresetPrompts}
              onSwitchToPuter={switchBackToPuter}
              onSpeak={speak}
              onLog={logRun}
              onPauseWakeListening={pauseWakeListening}
              onResumeWakeListening={resumeWakeListening}
            />
          </div>

          {/* Actions Tab */}
          {activeTab === "actions" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-xl font-bold text-white">Saved Actions</h2>
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(null);
                    setFormName("");
                    setFormType("open_app");
                    setFormTarget("");
                    setIsCreating(true);
                  }}
                  aria-label="Create new action"
                  className="px-5 py-3 bg-[#ff4e00] text-white font-bold text-base rounded-xl hover:bg-[#ff6321] transition-all shadow-md min-h-[50px] flex items-center gap-2 cursor-pointer"
                >
                  <Plus className="w-5 h-5" /> New Action
                </button>
              </div>

              {actionFeedback && (
                <div
                  role="status"
                  aria-live="polite"
                  className={`flex items-start justify-between gap-3 rounded-2xl px-5 py-4 border text-base ${
                    actionFeedback.tone === "error"
                      ? "bg-rose-950/85 border-rose-400/60 text-rose-100"
                      : actionFeedback.tone === "warning"
                      ? "bg-amber-950/85 border-amber-400/60 text-amber-100"
                      : actionFeedback.tone === "success"
                      ? "bg-emerald-950/80 border-emerald-400/50 text-emerald-100"
                      : "bg-white/10 border-white/20 text-white"
                  }`}
                >
                  <p className="leading-snug">{actionFeedback.text}</p>
                  <button
                    type="button"
                    onClick={() => setActionFeedback(null)}
                    aria-label="Dismiss message"
                    className="p-1.5 rounded-lg hover:bg-white/10 shrink-0 cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              )}

              {(isCreating || editingId) && (
                <div className="bg-white/10 backdrop-blur-xl p-6 rounded-3xl border border-white/25 shadow-2xl space-y-4">
                  <h3 className="text-lg font-bold text-white">
                    {editingId
                      ? "Edit Action (returns to Draft)"
                      : "Create New Action (starts as Draft)"}
                  </h3>
                  <div>
                    <label
                      htmlFor="action-name"
                      className="block text-base font-semibold text-gray-200 mb-1.5"
                    >
                      Action Name
                    </label>
                    <input
                      id="action-name"
                      type="text"
                      placeholder="e.g. Turn On Lights"
                      value={formName}
                      onChange={(e) => setFormName(e.target.value)}
                      className="w-full bg-black/50 border border-white/20 rounded-xl p-4 text-base text-white focus:outline-none focus:border-[#ff4e00] min-h-[52px]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="action-type"
                      className="block text-base font-semibold text-gray-200 mb-1.5"
                    >
                      Action Type
                    </label>
                    <select
                      id="action-type"
                      value={formType}
                      onChange={(e) => setFormType(e.target.value as ActionType)}
                      className="w-full bg-black/50 border border-white/20 rounded-xl p-4 text-base text-white focus:outline-none focus:border-[#ff4e00] min-h-[52px]"
                    >
                      <option value="open_app">Open App</option>
                      <option value="open_link">Open Link</option>
                      <option value="set_reminder">Set Reminder</option>
                      <option value="speak_text">Speak Text</option>
                      <option value="macrodroid_webhook">MacroDroid Webhook</option>
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="action-target"
                      className="block text-base font-semibold text-gray-200 mb-1.5"
                    >
                      Target / Value
                    </label>
                    <input
                      id="action-target"
                      type="text"
                      placeholder={ACTION_TARGET_HINTS[formType]}
                      value={formTarget}
                      onChange={(e) => setFormTarget(e.target.value)}
                      className="w-full bg-black/50 border border-white/20 rounded-xl p-4 text-base text-white focus:outline-none focus:border-[#ff4e00] min-h-[52px]"
                    />
                    {formType === "macrodroid_webhook" && !webhookBaseUrl && (
                      <p className="text-base text-amber-300 mt-2">
                        Remember to add your personal MacroDroid webhook base address in the Settings tab.
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-3 pt-2">
                    <button
                      type="button"
                      onClick={saveFormAction}
                      className="flex-1 py-4 bg-[#ff4e00] text-white font-bold text-base rounded-xl hover:bg-[#ff6321] transition-all shadow-md min-h-[52px] cursor-pointer"
                    >
                      Save as Draft
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsCreating(false);
                        setEditingId(null);
                      }}
                      className="px-6 py-4 bg-white/10 text-white font-bold text-base rounded-xl hover:bg-white/20 transition-all min-h-[52px] cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              <div className="space-y-3">
                {actions.length === 0 ? (
                  <div className="bg-white/5 border border-white/10 rounded-3xl p-8 text-center">
                    <p className="text-base text-gray-300">
                      No actions saved yet. Tap <strong>New Action</strong> to add one.
                    </p>
                  </div>
                ) : (
                  actions.map((action) => (
                    <div
                      key={action.id}
                      className="bg-white/5 backdrop-blur-xl p-5 rounded-3xl border border-white/10 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 shadow-lg"
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-3">
                          <span className="text-lg font-bold text-white">
                            {action.name}
                          </span>
                          <span
                            className={`text-sm font-bold px-3 py-1 rounded-full ${
                              action.status === "Approved"
                                ? "bg-emerald-500/20 text-emerald-200 border border-emerald-400/40"
                                : "bg-amber-500/20 text-amber-200 border border-amber-400/40"
                            }`}
                          >
                            {action.status}
                          </span>
                        </div>
                        <p className="text-base text-gray-300">
                          Type:{" "}
                          <span className="text-white font-medium">
                            {ACTION_TYPE_LABELS[action.type]}
                          </span>
                        </p>
                        <p className="text-base text-gray-200 font-mono bg-black/35 px-3 py-1.5 rounded-lg break-all inline-block">
                          {action.target}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
                        {action.status !== "Approved" && (
                          <button
                            type="button"
                            onClick={() => approveAction(action.id)}
                            aria-label={`Approve action ${action.name}`}
                            className="flex-1 md:flex-initial px-5 py-3 bg-emerald-600 text-white font-bold text-base rounded-xl hover:bg-emerald-500 transition-all shadow-md min-h-[50px] flex items-center justify-center gap-2 cursor-pointer"
                          >
                            <CheckCircle className="w-5 h-5" /> Approve
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void executeAction(action)}
                          aria-label={`Run action ${action.name}`}
                          className={`flex-1 md:flex-initial px-5 py-3 font-bold text-base rounded-xl transition-all shadow-md min-h-[50px] flex items-center justify-center gap-2 cursor-pointer ${
                            action.status === "Approved"
                              ? "bg-[#ff4e00] text-white hover:bg-[#ff6321]"
                              : "bg-white/10 text-gray-300 hover:bg-white/15"
                          }`}
                        >
                          <Play className="w-5 h-5" /> Run
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setIsCreating(false);
                            setEditingId(action.id);
                            setFormName(action.name);
                            setFormType(action.type);
                            setFormTarget(action.target);
                          }}
                          aria-label={`Edit action ${action.name}`}
                          className="px-4 py-3 bg-white/10 text-white font-bold text-base rounded-xl hover:bg-white/20 transition-all min-h-[50px] cursor-pointer"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteAction(action.id)}
                          aria-label={`Delete action ${action.name}`}
                          className="p-3 bg-rose-500/15 text-rose-200 rounded-xl hover:bg-rose-500/30 transition-all min-h-[50px] min-w-[50px] flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-5 h-5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* Chat Tab */}
          {activeTab === "chat" && (
            <div className="flex-1 bg-white/5 backdrop-blur-xl rounded-[32px] border border-white/15 flex flex-col overflow-hidden shadow-2xl h-[65vh] min-h-[420px]">
              <div className="p-4 border-b border-white/10 flex items-center gap-3">
                <MessageSquare className="w-5 h-5 text-[#ff4e00]" />
                <span className="text-base font-semibold text-white">
                  Nexus Assistant
                </span>
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-4">
                {messages.map((msg, i) => (
                  <motion.div
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    key={i}
                    className={`flex ${
                      msg.role === "user" ? "justify-end" : "justify-start"
                    }`}
                  >
                    <div
                      className={`max-w-[85%] p-5 rounded-2xl space-y-3 ${
                        msg.role === "user"
                          ? "bg-[#ff4e00] text-white shadow-lg"
                          : "bg-white/10 text-white border border-white/10 shadow-md"
                      }`}
                    >
                      <p className="text-base leading-relaxed font-medium whitespace-pre-wrap">
                        {msg.text}
                      </p>
                      {msg.canSwitchToPuter && aiConfig.provider !== "puter" && (
                        <button
                          type="button"
                          onClick={switchBackToPuter}
                          className="px-4 py-3 rounded-xl bg-[#ff4e00] hover:bg-[#ff6321] text-white font-bold text-base min-h-[48px] transition-all cursor-pointer"
                        >
                          Switch back to Puter.js
                        </button>
                      )}
                    </div>
                  </motion.div>
                ))}
                {isProcessing && (
                  <div className="flex justify-start">
                    <div className="bg-white/10 p-4 rounded-2xl border border-white/10 flex gap-2">
                      <div className="w-2.5 h-2.5 bg-[#ff4e00] rounded-full animate-bounce" />
                      <div className="w-2.5 h-2.5 bg-[#ff4e00] rounded-full animate-bounce [animation-delay:0.2s]" />
                      <div className="w-2.5 h-2.5 bg-[#ff4e00] rounded-full animate-bounce [animation-delay:0.4s]" />
                    </div>
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>

              <div className="p-4 bg-black/30">
                {liveTranscript && (
                  <div className="mb-2 text-base text-[#ff9366] font-semibold italic">
                    Heard: “{liveTranscript}”
                  </div>
                )}
                <div className="relative flex items-center">
                  <input
                    type="text"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && void handleSendMessage()}
                    placeholder={
                      isOnline
                        ? "Chat with Nexus..."
                        : "Offline — messages stay on this device"
                    }
                    aria-label="Chat input field"
                    className="w-full bg-white/10 border border-white/20 rounded-2xl py-4 px-5 pr-20 focus:outline-none focus:border-[#ff4e00] transition-all text-base text-white placeholder-gray-300 font-medium min-h-[54px]"
                  />
                  <button
                    type="button"
                    onClick={() => void handleSendMessage()}
                    aria-label="Send message"
                    className="absolute right-2 px-4 py-2.5 bg-[#ff4e00] text-white font-bold text-base rounded-xl hover:bg-[#ff6321] transition-all min-h-[46px] cursor-pointer"
                  >
                    <ChevronRight className="w-6 h-6" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Logs Tab */}
          {activeTab === "logs" && (
            <div className="flex-1 bg-white/5 backdrop-blur-xl rounded-[32px] border border-white/15 p-6 space-y-4 shadow-2xl min-h-[420px] max-h-[68vh] overflow-y-auto">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <History className="w-5 h-5 text-[#ff4e00]" />
                  <h2 className="text-xl font-bold text-white">Run History</h2>
                </div>
                {logs.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setLogs([])}
                    className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-base font-semibold text-gray-200 min-h-[44px] cursor-pointer"
                  >
                    Clear Logs
                  </button>
                )}
              </div>
              {logs.length === 0 ? (
                <p className="text-base text-gray-300">
                  No runs recorded yet. Approved actions you run will appear here.
                </p>
              ) : (
                <div className="space-y-3">
                  {logs.map((log) => (
                    <div
                      key={log.id}
                      className="p-4 rounded-2xl bg-black/40 border border-white/10 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div>
                        <p className="text-base font-bold text-white">
                          {log.actionName}
                        </p>
                        <p className="text-sm text-gray-300">{log.time}</p>
                      </div>
                      <span
                        className={`text-sm font-bold px-3 py-1 rounded-full ${
                          log.status.includes("Blocked") ||
                          log.status.includes("Failed") ||
                          log.status.includes("Denied")
                            ? "bg-rose-500/20 text-rose-200"
                            : log.status.includes("unconfirmed")
                            ? "bg-amber-500/20 text-amber-200"
                            : "bg-emerald-500/20 text-emerald-200"
                        }`}
                      >
                        {log.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Settings Tab */}
          {activeTab === "settings" && (
            <div className="flex-1 bg-white/5 backdrop-blur-xl rounded-[32px] border border-white/15 p-6 md:p-8 space-y-8 shadow-2xl">
              {/* Install App Section */}
              <section className="space-y-3">
                <h2 className="text-xl font-bold text-white">Install App</h2>
                <PWAInstallButton variant="settings" />
              </section>

              {/* Personal MacroDroid Webhook Address (Device-Only) */}
              <section className="pt-6 border-t border-white/10 space-y-4">
                <div className="flex items-center gap-2">
                  <Webhook className="w-6 h-6 text-[#ff4e00]" />
                  <h2 className="text-xl font-bold text-white">
                    Your MacroDroid Webhook Address
                  </h2>
                </div>
                <p className="text-base text-gray-200 leading-relaxed">
                  Each user enters their own MacroDroid webhook base address. It stays <strong>only on this device</strong>, is never uploaded to Puter.js or any server, and is never logged.
                </p>
                <div>
                  <label
                    htmlFor="macrodroid-webhook-url"
                    className="block text-base font-semibold text-gray-200 mb-1.5"
                  >
                    Webhook Base URL
                  </label>
                  <div className="relative flex items-center">
                    <input
                      id="macrodroid-webhook-url"
                      type={showWebhookUrl ? "url" : "password"}
                      placeholder="https://trigger.macrodroid.com/your-device-id"
                      value={webhookInput}
                      onChange={(e) => setWebhookInput(e.target.value)}
                      autoComplete="off"
                      className="w-full bg-black/50 border border-white/20 rounded-xl p-4 pr-14 text-base text-white focus:outline-none focus:border-[#ff4e00] min-h-[52px]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowWebhookUrl((s) => !s)}
                      aria-label={
                        showWebhookUrl ? "Hide webhook URL" : "Show webhook URL"
                      }
                      className="absolute right-2 p-2.5 rounded-lg text-gray-200 hover:bg-white/10 cursor-pointer"
                    >
                      {showWebhookUrl ? (
                        <EyeOff className="w-5 h-5" />
                      ) : (
                        <Eye className="w-5 h-5" />
                      )}
                    </button>
                  </div>
                  <p className="text-sm text-gray-300 mt-1.5">
                    In MacroDroid, open a macro with a <strong>Webhook (URL)</strong> trigger and copy the base URL before the last slash.
                  </p>
                </div>

                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={handleSaveWebhookUrl}
                    className="px-6 py-3.5 rounded-xl bg-[#ff4e00] hover:bg-[#ff6321] text-white font-bold text-base min-h-[50px] cursor-pointer"
                  >
                    Save on this device
                  </button>
                  {webhookBaseUrl && (
                    <button
                      type="button"
                      onClick={handleDeleteWebhookUrl}
                      className="px-5 py-3.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-rose-200 font-bold text-base min-h-[50px] flex items-center gap-2 cursor-pointer"
                    >
                      <Trash2 className="w-5 h-5" /> Delete Address
                    </button>
                  )}
                </div>

                {webhookNotice && (
                  <p
                    role="status"
                    className={`text-base font-semibold ${
                      webhookNotice.tone === "success"
                        ? "text-emerald-300"
                        : "text-rose-300"
                    }`}
                  >
                    {webhookNotice.text}
                  </p>
                )}
              </section>

              {/* AI Provider Section */}
              <section className="pt-6 border-t border-white/10 space-y-4">
                <div className="flex items-center gap-2">
                  <Settings className="w-6 h-6 text-[#ff4e00]" />
                  <h2 className="text-xl font-bold text-white">
                    AI Provider & Storage
                  </h2>
                </div>

                <div>
                  <label
                    htmlFor="ai-provider"
                    className="block text-base font-semibold text-gray-200 mb-2"
                  >
                    AI Provider
                  </label>
                  <select
                    id="ai-provider"
                    value={aiConfig.provider}
                    onChange={(e) =>
                      setAiConfig((prev) => ({
                        ...prev,
                        provider: e.target.value as AIProviderConfig["provider"],
                      }))
                    }
                    className="w-full bg-black/50 border border-white/20 rounded-xl p-4 text-base text-white focus:outline-none focus:border-[#ff4e00] min-h-[52px]"
                  >
                    <option value="puter">Puter.js (Default)</option>
                    <option value="gemini">Use my own AI — Google Gemini</option>
                    <option value="openai">Use my own AI — OpenAI</option>
                    <option value="anthropic">Use my own AI — Anthropic</option>
                    <option value="custom">
                      Use my own AI — Custom OpenAI-Compatible Address
                    </option>
                  </select>
                </div>

                <p className="text-base text-gray-300">
                  {puterSynced
                    ? "Your actions, run logs, and chat history are saved on this device and synced with Puter.js."
                    : "Your actions, run logs, and chat history are saved on this device. They sync with Puter.js when online and signed in."}
                </p>

                {aiConfig.provider !== "puter" && (
                  <div className="space-y-4 p-5 bg-black/35 rounded-2xl border border-white/15">
                    <div>
                      <label
                        htmlFor="ai-api-key"
                        className="block text-base font-semibold text-gray-200 mb-1.5"
                      >
                        API Key (stored on this device only, never logged)
                      </label>
                      <div className="relative flex items-center">
                        <input
                          id="ai-api-key"
                          type={showApiKey ? "text" : "password"}
                          placeholder="Enter your API key..."
                          value={aiConfig.apiKey || ""}
                          onChange={(e) =>
                            setAiConfig((prev) => ({
                              ...prev,
                              apiKey: e.target.value,
                            }))
                          }
                          autoComplete="off"
                          className="w-full bg-black/50 border border-white/20 rounded-xl p-4 pr-14 text-base text-white focus:outline-none focus:border-[#ff4e00] min-h-[52px]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowApiKey((s) => !s)}
                          aria-label={showApiKey ? "Hide API key" : "Show API key"}
                          className="absolute right-2 p-2.5 rounded-lg text-gray-200 hover:bg-white/10 cursor-pointer"
                        >
                          {showApiKey ? (
                            <EyeOff className="w-5 h-5" />
                          ) : (
                            <Eye className="w-5 h-5" />
                          )}
                        </button>
                      </div>
                    </div>

                    {aiConfig.provider === "custom" && (
                      <div>
                        <label
                          htmlFor="ai-custom-url"
                          className="block text-base font-semibold text-gray-200 mb-1.5"
                        >
                          Custom Base URL
                        </label>
                        <input
                          id="ai-custom-url"
                          type="url"
                          placeholder="https://api.example.com/v1"
                          value={aiConfig.customBaseUrl || ""}
                          onChange={(e) =>
                            setAiConfig((prev) => ({
                              ...prev,
                              customBaseUrl: e.target.value,
                            }))
                          }
                          className="w-full bg-black/50 border border-white/20 rounded-xl p-4 text-base text-white focus:outline-none focus:border-[#ff4e00] min-h-[52px]"
                        />
                      </div>
                    )}

                    <div>
                      <label
                        htmlFor="ai-model-name"
                        className="block text-base font-semibold text-gray-200 mb-1.5"
                      >
                        Model Name (optional)
                      </label>
                      <input
                        id="ai-model-name"
                        type="text"
                        placeholder="Leave blank for the default model"
                        value={aiConfig.model || ""}
                        onChange={(e) =>
                          setAiConfig((prev) => ({
                            ...prev,
                            model: e.target.value,
                          }))
                        }
                        className="w-full bg-black/50 border border-white/20 rounded-xl p-4 text-base text-white focus:outline-none focus:border-[#ff4e00] min-h-[52px]"
                      />
                    </div>

                    <div className="flex flex-wrap gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          setAiConfig((prev) => ({
                            ...prev,
                            apiKey: "",
                            customBaseUrl: "",
                            model: "",
                          }));
                          speak("API key deleted from this device.");
                        }}
                        className="px-5 py-3.5 bg-rose-500/20 text-rose-200 rounded-xl font-bold text-base hover:bg-rose-500/30 transition-all border border-rose-400/40 flex items-center gap-2 min-h-[50px] cursor-pointer"
                      >
                        <Trash2 className="w-5 h-5" /> Delete Key from Device
                      </button>

                      <button
                        type="button"
                        onClick={switchBackToPuter}
                        className="px-5 py-3.5 bg-white/10 text-white rounded-xl font-bold text-base hover:bg-white/20 transition-all min-h-[50px] cursor-pointer"
                      >
                        Switch back to Puter.js
                      </button>
                    </div>
                  </div>
                )}

                <div className="pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <p className="text-base font-semibold text-white">
                      Playful Flirting
                    </p>
                    <p className="text-base text-gray-300">
                      Off by default. Nexus is always honest that it is an AI.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setFlirtingEnabled(!flirtingEnabled)}
                    aria-label="Toggle playful flirting"
                    aria-pressed={flirtingEnabled}
                    className={`px-6 py-3 rounded-xl font-bold text-base transition-all min-h-[50px] cursor-pointer ${
                      flirtingEnabled
                        ? "bg-[#ff4e00] text-white"
                        : "bg-white/10 text-gray-200 hover:bg-white/20"
                    }`}
                  >
                    {flirtingEnabled ? "Enabled" : "Off (Default)"}
                  </button>
                </div>
              </section>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
