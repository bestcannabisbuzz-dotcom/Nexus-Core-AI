import React, { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import { 
  Mic, MicOff, Terminal, Save, Play, History, 
  Settings, MessageSquare, Shield, Zap, Sparkles,
  ChevronRight, Code, AlertCircle, CheckCircle, Clock, Smartphone, Plus, Key, RefreshCw, Trash2
} from "lucide-react";
import { callAIModel, AIProviderConfig } from "./aiProvider";

interface AutomationAction {
  id: string;
  name: string;
  type: "open_app" | "open_link" | "set_reminder" | "speak_text";
  target: string;
  status: "Draft" | "Approved";
}

export default function App() {
  const [isListening, setIsListening] = useState(false);
  const [isHandsFree, setIsHandsFree] = useState(true);
  const [systemAlert, setSystemAlert] = useState<string | null>(null);
  const [liveTranscript, setLiveTranscript] = useState("");
  const isHandsFreeRef = useRef(true);
  const retryCountRef = useRef(0);

  // Settings & AI Config
  const [aiConfig, setAiConfig] = useState<AIProviderConfig>(() => {
    const saved = localStorage.getItem("nexus_ai_config");
    if (saved) {
      try { return JSON.parse(saved); } catch (e) {}
    }
    return { provider: "puter" };
  });

  const [flirtingEnabled, setFlirtingEnabled] = useState<boolean>(() => {
    return localStorage.getItem("nexus_flirting") === "true";
  });

  useEffect(() => {
    localStorage.setItem("nexus_ai_config", JSON.stringify(aiConfig));
  }, [aiConfig]);

  useEffect(() => {
    localStorage.setItem("nexus_flirting", String(flirtingEnabled));
  }, [flirtingEnabled]);

  const [messages, setMessages] = useState<{ role: "user" | "nexus"; text: string }[]>([
    { role: "nexus", text: "Hello! I'm Nexus, an AI assistant for hands-free automation. How can I help you today?" }
  ]);
  const [input, setInput] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);
  const messagesRef = useRef(messages);
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  const [activeTab, setActiveTab] = useState<"actions" | "chat" | "logs" | "settings">("actions");
  
  const [actions, setActions] = useState<AutomationAction[]>(() => {
    const saved = localStorage.getItem("nexus_android_actions");
    if (saved) {
      try { return JSON.parse(saved); } catch (e) {}
    }
    return [
      { id: "1", name: "Welcome Greeting", type: "speak_text", target: "Welcome to Nexus Android Automation.", status: "Approved" },
      { id: "2", name: "Open Google", type: "open_link", target: "https://www.google.com", status: "Draft" }
    ];
  });

  const [logs, setLogs] = useState<{ id: string; actionName: string; status: string; time: string }[]>(() => {
    const saved = localStorage.getItem("nexus_android_logs");
    if (saved) {
      try { return JSON.parse(saved); } catch (e) {}
    }
    return [];
  });

  const [isCreating, setIsCreating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formName, setFormName] = useState("");
  const [formType, setFormType] = useState<"open_app" | "open_link" | "set_reminder" | "speak_text">("open_app");
  const [formTarget, setFormTarget] = useState("");

  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    localStorage.setItem("nexus_android_actions", JSON.stringify(actions));
  }, [actions]);

  useEffect(() => {
    localStorage.setItem("nexus_android_logs", JSON.stringify(logs));
  }, [logs]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isProcessing]);

  const recognitionRef = useRef<any>(null);
  const isStartedRef = useRef(false);

  useEffect(() => {
    isHandsFreeRef.current = isHandsFree;
  }, [isHandsFree]);

  useEffect(() => {
    if (typeof window !== "undefined" && ("SpeechRecognition" in window || "webkitSpeechRecognition" in window)) {
      const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      recognitionRef.current = new SpeechRecognition();
      recognitionRef.current.continuous = true;
      recognitionRef.current.interimResults = true;
      recognitionRef.current.lang = "en-US";

      recognitionRef.current.onstart = () => {
        isStartedRef.current = true;
        setIsListening(true);
        retryCountRef.current = 0;
        setSystemAlert(null);
      };

      recognitionRef.current.onresult = (event: any) => {
        let interimOrFinal = "";
        for (let i = 0; i < event.results.length; i++) {
          interimOrFinal += event.results[i][0].transcript;
        }
        setLiveTranscript(interimOrFinal);

        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          if (result.isFinal) {
            const transcript = result[0].transcript.toLowerCase();
            const wakePhrases = ["nexus core", "hey nexus", "okay nexus"];
            const foundPhrase = wakePhrases.find(p => transcript.includes(p));

            if (foundPhrase) {
              const parts = transcript.split(foundPhrase);
              const command = parts[parts.length - 1]?.trim();
              if (command) {
                handleSendMessage(command);
              }
            }
          }
        }
      };

      recognitionRef.current.onend = () => {
        isStartedRef.current = false;
        setIsListening(false);
        if (isHandsFreeRef.current) {
          setTimeout(() => {
            if (isHandsFreeRef.current && !isStartedRef.current) {
              try { recognitionRef.current.start(); } catch (e) {}
            }
          }, 1000);
        }
      };

      if (isHandsFreeRef.current && !isStartedRef.current) {
        try { recognitionRef.current.start(); } catch (e) {}
      }
    }
  }, []);

  const speak = (text: string) => {
    if (window.speechSynthesis) {
      window.speechSynthesis.cancel();
      if (isStartedRef.current && recognitionRef.current) {
        try { recognitionRef.current.stop(); } catch (e) {}
      }

      const utterance = new SpeechSynthesisUtterance(text);
      utterance.pitch = 1.1;
      utterance.rate = 0.9;

      utterance.onend = () => {
        if (isHandsFreeRef.current && !isStartedRef.current && recognitionRef.current) {
          try { recognitionRef.current.start(); } catch (e) {}
        }
      };

      window.speechSynthesis.speak(utterance);
    }
  };

  const logRun = (actionName: string, status: string) => {
    const newLog = {
      id: Date.now().toString(),
      actionName,
      status,
      time: new Date().toLocaleTimeString()
    };
    setLogs(prev => [newLog, ...prev]);
  };

  const executeAction = (action: AutomationAction) => {
    if (action.status !== "Approved") {
      speak(`Action ${action.name} is a Draft and cannot be run.`);
      logRun(action.name, "Denied (Draft)");
      return;
    }

    logRun(action.name, "Executing");
    speak(`Running approved action: ${action.name}`);

    switch (action.type) {
      case "speak_text":
        speak(action.target);
        break;
      case "open_link":
        window.open(action.target, "_blank");
        break;
      case "open_app":
        window.open(`intent://${action.target}#Intent;end`, "_blank");
        break;
      case "set_reminder":
        alert(`Reminder Set: ${action.target}`);
        break;
    }
  };

  const handleSendMessage = async (text: string = input) => {
    if (!text.trim()) return;

    const currentMessages = messagesRef.current;
    const newMessages = [...currentMessages, { role: "user" as const, text }];
    setMessages(newMessages);
    setInput("");
    setIsProcessing(true);

    const toneInstruction = flirtingEnabled 
      ? "You are warm, supportive, and playfully flirty."
      : "You are an honest, helpful AI assistant. Flirting is disabled.";

    const systemPrompt = `You are Nexus, an AI assistant for hands-free automation. 
${toneInstruction}
You are strictly honest that you are an AI. You never claim to have performed actions unless they were actually successfully executed.
Current actions in library: ${JSON.stringify(actions)}`;

    const { text: responseText, error } = await callAIModel(newMessages, systemPrompt, aiConfig);

    if (error) {
      const errorMsg = `${error} Would you like to switch back to Puter default AI?`;
      const updated = [...newMessages, { role: "nexus" as const, text: errorMsg }];
      setMessages(updated);
      speak(errorMsg);
      setIsProcessing(false);
      return;
    }

    const nexusText = responseText || "I'm here for you.";
    const updated = [...newMessages, { role: "nexus" as const, text: nexusText }];
    setMessages(updated);
    speak(nexusText);
    setIsProcessing(false);
  };

  const saveFormAction = () => {
    if (!formName.trim() || !formTarget.trim()) return;

    if (editingId) {
      setActions(prev => prev.map(a => a.id === editingId ? {
        ...a,
        name: formName,
        type: formType,
        target: formTarget,
        status: "Draft" // Editing removes approval
      } : a));
      setEditingId(null);
      speak("Action updated. Status reset to Draft.");
    } else {
      const newAct: AutomationAction = {
        id: Date.now().toString(),
        name: formName,
        type: formType,
        target: formTarget,
        status: "Draft" // Starts as Draft
      };
      setActions(prev => [...prev, newAct]);
      speak("New action created as Draft.");
    }

    setIsCreating(false);
    setFormName("");
    setFormTarget("");
  };

  const approveAction = (id: string) => {
    setActions(prev => prev.map(a => a.id === id ? { ...a, status: "Approved" } : a));
    speak("Action approved.");
  };

  return (
    <div className="min-h-screen bg-[#0a0502] text-[#e0d8d0] font-sans selection:bg-[#ff4e00]/30 pb-12">
      <div className="fixed inset-0 pointer-events-none overflow-hidden">
        <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-[#ff4e00]/10 blur-[120px] rounded-full animate-pulse" />
        <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-[#3a1510]/30 blur-[120px] rounded-full" />
      </div>

      <div className="relative z-10 max-w-4xl mx-auto min-h-screen flex flex-col p-4 md:p-6">
        
        {/* Header */}
        <header className="flex items-center justify-between mb-6 bg-white/5 backdrop-blur-xl p-4 rounded-3xl border border-white/10 shadow-xl">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-[#ff4e00] to-[#3a1510] flex items-center justify-center shadow-[0_0_20px_rgba(255,78,0,0.4)]">
              <Smartphone className="text-white w-6 h-6" />
            </div>
            <div>
              <h1 className="text-2xl font-light tracking-tight text-white">NEXUS <span className="text-[#ff4e00] font-medium">AI</span></h1>
              <p className="text-xs text-[#b0b4bc] uppercase tracking-widest font-semibold">Provider: {aiConfig.provider.toUpperCase()}</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button 
              onClick={() => {
                if (isListening) {
                  setIsHandsFree(false);
                  recognitionRef.current?.stop();
                  setIsListening(false);
                } else {
                  setIsHandsFree(true);
                  recognitionRef.current?.start();
                }
              }}
              aria-label={isListening ? "Stop voice listening" : "Start voice listening"}
              className={`p-3 rounded-2xl transition-all min-h-[48px] min-w-[48px] flex items-center justify-center ${isListening ? 'bg-[#ff4e00] text-white shadow-[0_0_15px_rgba(255,78,0,0.6)]' : 'bg-white/10 text-white hover:bg-white/20'}`}
            >
              {isListening ? <Mic className="w-6 h-6" /> : <MicOff className="w-6 h-6" />}
            </button>
          </div>
        </header>

        {/* Navigation Tabs */}
        <div className="flex bg-white/10 rounded-2xl p-1.5 border border-white/15 mb-6 shadow-md">
          {(["actions", "chat", "logs", "settings"] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              aria-label={`Switch to ${tab} tab`}
              className={`flex-1 py-3 rounded-xl text-base font-bold transition-all min-h-[48px] flex items-center justify-center ${activeTab === tab ? 'bg-[#ff4e00] text-white shadow-lg' : 'text-gray-300 hover:text-white'}`}
            >
              {tab.charAt(0).toUpperCase() + tab.slice(1)}
            </button>
          ))}
        </div>

        {/* Content Area */}
        <main className="flex-1 flex flex-col">
          
          {/* Actions Tab */}
          {activeTab === 'actions' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-bold text-white">Automation Actions</h2>
                <button 
                  onClick={() => {
                    setEditingId(null);
                    setFormName("");
                    setFormTarget("");
                    setIsCreating(true);
                  }}
                  aria-label="Create new action"
                  className="px-5 py-3 bg-[#ff4e00] text-white font-bold text-base rounded-xl hover:bg-[#ff6321] transition-all shadow-md min-h-[48px] flex items-center gap-2"
                >
                  <Plus className="w-5 h-5" /> New Action
                </button>
              </div>

              {(isCreating || editingId) && (
                <div className="bg-white/10 backdrop-blur-xl p-6 rounded-3xl border border-white/25 shadow-2xl space-y-4">
                  <h3 className="text-lg font-bold text-white">{editingId ? 'Edit Action (Removes Approval)' : 'Create New Action'}</h3>
                  <div>
                    <label className="block text-sm font-semibold text-gray-300 mb-1">Action Name</label>
                    <input 
                      type="text"
                      placeholder="e.g. Open Browser"
                      value={formName}
                      onChange={(e) => setFormName(e.target.value)}
                      aria-label="Action name"
                      className="w-full bg-black/50 border border-white/20 rounded-xl p-4 text-base text-white focus:outline-none focus:border-[#ff4e00] min-h-[48px]"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-gray-300 mb-1">Action Type</label>
                    <select
                      value={formType}
                      onChange={(e) => setFormType(e.target.value as any)}
                      aria-label="Action type"
                      className="w-full bg-black/50 border border-white/20 rounded-xl p-4 text-base text-white focus:outline-none focus:border-[#ff4e00] min-h-[48px]"
                    >
                      <option value="open_app">Open App</option>
                      <option value="open_link">Open Link</option>
                      <option value="set_reminder">Set Reminder</option>
                      <option value="speak_text">Speak Text</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-gray-300 mb-1">Target / Value</label>
                    <input 
                      type="text"
                      placeholder="e.g. https://google.com"
                      value={formTarget}
                      onChange={(e) => setFormTarget(e.target.value)}
                      aria-label="Action target value"
                      className="w-full bg-black/50 border border-white/20 rounded-xl p-4 text-base text-white focus:outline-none focus:border-[#ff4e00] min-h-[48px]"
                    />
                  </div>
                  <div className="flex gap-3 pt-2">
                    <button 
                      onClick={saveFormAction}
                      aria-label="Save action"
                      className="flex-1 py-4 bg-[#ff4e00] text-white font-bold text-base rounded-xl hover:bg-[#ff6321] transition-all shadow-md min-h-[48px]"
                    >
                      Save as Draft
                    </button>
                    <button 
                      onClick={() => { setIsCreating(false); setEditingId(null); }}
                      aria-label="Cancel action form"
                      className="px-6 py-4 bg-white/10 text-white font-bold text-base rounded-xl hover:bg-white/20 transition-all min-h-[48px]"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              <div className="space-y-3">
                {actions.map((action) => (
                  <div 
                    key={action.id}
                    className="bg-white/5 backdrop-blur-xl p-5 rounded-3xl border border-white/10 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 shadow-lg"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-3">
                        <span className="text-lg font-bold text-white">{action.name}</span>
                        <span className={`text-xs font-bold px-3 py-1 rounded-full ${action.status === 'Approved' ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'}`}>
                          {action.status}
                        </span>
                      </div>
                      <p className="text-sm text-gray-400 capitalize">Type: <span className="text-white font-medium">{action.type.replace('_', ' ')}</span></p>
                      <p className="text-base text-gray-200 font-mono bg-black/30 px-3 py-1.5 rounded-lg inline-block">{action.target}</p>
                    </div>

                    <div className="flex items-center gap-2 w-full md:w-auto">
                      {action.status !== 'Approved' && (
                        <button 
                          onClick={() => {
                            setActions(prev => prev.map(a => a.id === action.id ? { ...a, status: "Approved" } : a));
                            speak("Action approved.");
                          }}
                          aria-label={`Approve action ${action.name}`}
                          className="flex-1 md:flex-initial px-5 py-3 bg-emerald-600 text-white font-bold text-base rounded-xl hover:bg-emerald-500 transition-all shadow-md min-h-[48px] flex items-center justify-center gap-2"
                        >
                          <CheckCircle className="w-5 h-5" /> Approve
                        </button>
                      )}
                      <button 
                        onClick={() => executeAction(action)}
                        aria-label={`Run action ${action.name}`}
                        className={`flex-1 md:flex-initial px-5 py-3 font-bold text-base rounded-xl transition-all shadow-md min-h-[48px] flex items-center justify-center gap-2 ${action.status === 'Approved' ? 'bg-[#ff4e00] text-white hover:bg-[#ff6321]' : 'bg-white/10 text-gray-400 cursor-not-allowed'}`}
                      >
                        <Play className="w-5 h-5" /> Run
                      </button>
                      <button 
                        onClick={() => {
                          setEditingId(action.id);
                          setFormName(action.name);
                          setFormType(action.type);
                          setFormTarget(action.target);
                        }}
                        aria-label={`Edit action ${action.name}`}
                        className="px-4 py-3 bg-white/10 text-white font-bold text-base rounded-xl hover:bg-white/20 transition-all min-h-[48px]"
                      >
                        Edit
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Chat Tab */}
          {activeTab === 'chat' && (
            <div className="flex-1 bg-white/5 backdrop-blur-xl rounded-[32px] border border-white/15 flex flex-col overflow-hidden shadow-2xl h-[65vh]">
              <div className="p-4 border-b border-white/10 flex items-center gap-3">
                <MessageSquare className="w-5 h-5 text-[#ff4e00]" />
                <span className="text-base font-semibold text-white">Nexus Assistant</span>
              </div>

              <div className="flex-1 overflow-y-auto p-6 space-y-4">
                {messages.map((msg, i) => (
                  <motion.div 
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    key={i} 
                    className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div className={`max-w-[85%] p-5 rounded-2xl ${msg.role === 'user' ? 'bg-[#ff4e00] text-white shadow-lg' : 'bg-white/10 text-white border border-white/10 shadow-md'}`}>
                      <p className="text-base leading-relaxed font-medium">{msg.text}</p>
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
                  <div className="mb-2 text-sm text-[#ff4e00] font-semibold italic animate-pulse">
                    Hearing: "{liveTranscript}"
                  </div>
                )}
                <div className="relative flex items-center">
                  <input 
                    type="text" 
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleSendMessage()}
                    placeholder="Chat with Nexus..."
                    aria-label="Chat input field"
                    className="w-full bg-white/10 border border-white/20 rounded-2xl py-4 px-6 pr-16 focus:outline-none focus:border-[#ff4e00] transition-all text-base text-white placeholder-gray-400 font-medium min-h-[52px]"
                  />
                  <button 
                    onClick={() => handleSendMessage()}
                    aria-label="Send message"
                    className="absolute right-2 px-4 py-2 bg-[#ff4e00] text-white font-bold text-base rounded-xl hover:bg-[#ff6321] transition-all min-h-[44px]"
                  >
                    <ChevronRight className="w-6 h-6" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Logs Tab */}
          {activeTab === 'logs' && (
            <div className="flex-1 bg-white/5 backdrop-blur-xl rounded-[32px] border border-white/15 p-6 space-y-4 shadow-2xl h-[65vh] overflow-y-auto">
              <div className="flex items-center gap-3 mb-2">
                <History className="w-5 h-5 text-[#ff4e00]" />
                <span className="text-base font-semibold text-white">Execution Audit Logs</span>
              </div>
              <div className="space-y-3">
                {logs.map((log) => (
                  <div key={log.id} className="p-4 rounded-2xl bg-black/40 border border-white/10 flex items-center justify-between">
                    <div>
                      <p className="text-base font-bold text-white">{log.actionName}</p>
                      <p className="text-xs text-gray-400">{log.time}</p>
                    </div>
                    <span className={`text-xs font-bold px-3 py-1 rounded-full ${log.status.includes('Executing') ? 'bg-amber-500/20 text-amber-300' : 'bg-emerald-500/20 text-emerald-300'}`}>
                      {log.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Settings Tab */}
          {activeTab === 'settings' && (
            <div className="flex-1 bg-white/5 backdrop-blur-xl rounded-[32px] border border-white/15 p-8 space-y-6 shadow-2xl overflow-y-auto">
              <h3 className="text-xl font-bold text-white flex items-center gap-2">
                <Settings className="w-6 h-6 text-[#ff4e00]" /> AI Provider & Personality Settings
              </h3>

              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-semibold text-gray-300 mb-2">AI Provider</label>
                  <select
                    value={aiConfig.provider}
                    onChange={(e) => setAiConfig(prev => ({ ...prev, provider: e.target.value as any }))}
                    aria-label="Select AI provider"
                    className="w-full bg-black/50 border border-white/20 rounded-xl p-4 text-base text-white focus:outline-none focus:border-[#ff4e00] min-h-[48px]"
                  >
                    <option value="puter">Puter.js (Default)</option>
                    <option value="gemini">Google Gemini API</option>
                    <option value="openai">OpenAI ChatGPT</option>
                    <option value="anthropic">Anthropic Claude</option>
                    <option value="custom">Custom OpenAI-Compatible Address</option>
                  </select>
                </div>

                {aiConfig.provider !== "puter" && (
                  <div className="space-y-4 p-4 bg-black/30 rounded-2xl border border-white/10">
                    <div>
                      <label className="block text-sm font-semibold text-gray-300 mb-1">API Key (Stored locally on device, never logged)</label>
                      <input 
                        type="password"
                        placeholder="Enter your API key..."
                        value={aiConfig.apiKey || ""}
                        onChange={(e) => setAiConfig(prev => ({ ...prev, apiKey: e.target.value }))}
                        aria-label="API Key input"
                        className="w-full bg-black/50 border border-white/20 rounded-xl p-4 text-base text-white focus:outline-none focus:border-[#ff4e00] min-h-[48px]"
                      />
                    </div>

                    {aiConfig.provider === "custom" && (
                      <div>
                        <label className="block text-sm font-semibold text-gray-300 mb-1">Custom Base URL</label>
                        <input 
                          type="text"
                          placeholder="https://api.example.com/v1"
                          value={aiConfig.customBaseUrl || ""}
                          onChange={(e) => setAiConfig(prev => ({ ...prev, customBaseUrl: e.target.value }))}
                          aria-label="Custom Base URL"
                          className="w-full bg-black/50 border border-white/20 rounded-xl p-4 text-base text-white focus:outline-none focus:border-[#ff4e00] min-h-[48px]"
                        />
                      </div>
                    )}

                    <button
                      onClick={() => {
                        setAiConfig(prev => ({ ...prev, apiKey: "", customBaseUrl: "" }));
                        speak("API key deleted from device storage.");
                      }}
                      aria-label="Delete API key"
                      className="px-4 py-3 bg-rose-500/20 text-rose-300 rounded-xl font-bold text-sm hover:bg-rose-500/30 transition-all border border-rose-500/30 flex items-center gap-2"
                    >
                      <Trash2 className="w-4 h-4" /> Delete Key from Device
                    </button>
                  </div>
                )}

                <div className="pt-4 border-t border-white/10 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-base font-semibold text-white">Playful Flirting</p>
                      <p className="text-xs text-gray-400">Flirting is off by default. Enable if desired.</p>
                    </div>
                    <button
                      onClick={() => setFlirtingEnabled(!flirtingEnabled)}
                      aria-label="Toggle flirting"
                      className={`px-5 py-2.5 rounded-xl font-bold text-sm transition-all ${flirtingEnabled ? 'bg-[#ff4e00] text-white' : 'bg-white/10 text-gray-400'}`}
                    >
                      {flirtingEnabled ? 'Enabled' : 'Disabled (Default)'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

        </main>
      </div>
    </div>
  );
}
