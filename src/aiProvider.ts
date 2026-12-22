export interface SavedCustomProviderConfig {
  provider: Exclude<AIProviderConfig["provider"], "puter">;
  apiKey: string;
  customBaseUrl?: string;
  model?: string;
}

export interface AIProviderConfig {
  provider: "puter" | "gemini" | "openai" | "anthropic" | "custom";
  apiKey?: string;
  customBaseUrl?: string;
  model?: string;
  savedCustomProvider?: SavedCustomProviderConfig;
}

export interface AIModelResult {
  text?: string;
  error?: string;
  canSwitchToPuter?: boolean;
}

export function getProviderLabel(provider: AIProviderConfig["provider"]): string {
  switch (provider) {
    case "puter":
      return "Puter.js";
    case "gemini":
      return "Google Gemini";
    case "openai":
      return "OpenAI";
    case "anthropic":
      return "Anthropic";
    case "custom":
      return "Custom AI";
  }
}

export function getAlternateConfiguredProvider(
  config: AIProviderConfig
): AIProviderConfig | null {
  if (config.provider !== "puter") {
    const saved =
      config.apiKey?.trim() &&
      (config.provider !== "custom" || config.customBaseUrl?.trim())
        ? {
            provider: config.provider,
            apiKey: config.apiKey,
            customBaseUrl: config.customBaseUrl,
            model: config.model,
          }
        : config.savedCustomProvider;
    return {
      provider: "puter",
      ...(saved ? { savedCustomProvider: saved } : {}),
    };
  }

  const saved = config.savedCustomProvider;
  if (
    saved &&
    saved.apiKey?.trim() &&
    (saved.provider !== "custom" || saved.customBaseUrl?.trim())
  ) {
    return {
      provider: saved.provider,
      apiKey: saved.apiKey,
      customBaseUrl: saved.customBaseUrl,
      model: saved.model,
      savedCustomProvider: saved,
    };
  }
  return null;
}

export function buildSwitchedToPuterConfig(config: AIProviderConfig): AIProviderConfig {
  if (
    config.provider !== "puter" &&
    config.apiKey?.trim() &&
    (config.provider !== "custom" || config.customBaseUrl?.trim())
  ) {
    return {
      provider: "puter",
      savedCustomProvider: {
        provider: config.provider,
        apiKey: config.apiKey,
        customBaseUrl: config.customBaseUrl,
        model: config.model,
      },
    };
  }
  return {
    provider: "puter",
    ...(config.savedCustomProvider
      ? { savedCustomProvider: config.savedCustomProvider }
      : {}),
  };
}

export async function callAIModel(
  messages: { role: string; text: string }[],
  systemPrompt: string,
  config: AIProviderConfig
): Promise<AIModelResult> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return {
      error:
        "You appear to be offline. AI replies need an internet connection, so nothing was sent or queued for later. Try again once you are back online.",
      canSwitchToPuter: false,
    };
  }

  const recentMessages = messages.slice(-10);

  if (config.provider === "puter") {
    try {
      const puter = (window as unknown as { puter?: { ai?: { chat?: (msgs: unknown[]) => Promise<unknown> } } }).puter;
      if (!puter?.ai?.chat) {
        return {
          error:
            "Puter.js has not finished loading yet. Check your connection and try again in a moment.",
          canSwitchToPuter: false,
        };
      }
      const formatted = [
        { role: "system", content: systemPrompt },
        ...recentMessages.map((m) => ({
          role: m.role === "nexus" ? "assistant" : "user",
          content: m.text,
        })),
      ];
      const resp = (await puter.ai.chat(formatted)) as {
        message?: { content?: string };
        content?: string;
        toString?: () => string;
      };
      const text =
        resp?.message?.content ||
        resp?.content ||
        (typeof resp === "string" ? resp : "");
      if (!text) {
        return {
          error: "Puter.js returned an empty reply. Please try sending your message again.",
          canSwitchToPuter: false,
        };
      }
      return { text };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Something went wrong";
      return {
        error: `I couldn't reach Puter.js AI right now (${msg}). Please make sure you're online and signed in to Puter if prompted.`,
        canSwitchToPuter: false,
      };
    }
  }

  if (config.provider === "openai" || config.provider === "custom") {
    if (!config.apiKey?.trim()) {
      return {
        error:
          "You haven't entered an API key yet. Add one in Settings, or switch back to Puter.js.",
        canSwitchToPuter: true,
      };
    }
    if (config.provider === "custom" && !config.customBaseUrl?.trim()) {
      return {
        error:
          "Please enter your custom server address in Settings, or switch back to Puter.js.",
        canSwitchToPuter: true,
      };
    }
    try {
      const endpoint =
        config.provider === "openai"
          ? "https://api.openai.com/v1/chat/completions"
          : `${config.customBaseUrl!.trim().replace(/\/$/, "")}/chat/completions`;

      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${config.apiKey.trim()}`,
        },
        body: JSON.stringify({
          model:
            config.model?.trim() ||
            (config.provider === "openai" ? "gpt-4o-mini" : "gpt-3.5-turbo"),
          messages: [
            { role: "system", content: systemPrompt },
            ...recentMessages.map((m) => ({
              role: m.role === "nexus" ? "assistant" : "user",
              content: m.text,
            })),
          ],
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const apiMsg = data?.error?.message || `HTTP ${res.status}`;
        return {
          error: `Your ${config.provider === "openai" ? "OpenAI" : "custom AI"} service refused the request (${apiMsg}). Double-check your key and settings, or switch back to Puter.js.`,
          canSwitchToPuter: true,
        };
      }
      const text = data.choices?.[0]?.message?.content;
      if (!text) {
        return {
          error: "The AI service returned an empty reply. You can try again or switch back to Puter.js.",
          canSwitchToPuter: true,
        };
      }
      return { text };
    } catch {
      return {
        error: `I couldn't connect to your ${config.provider === "openai" ? "OpenAI" : "custom AI"} service. Check your internet connection, address, and key — or switch back to Puter.js.`,
        canSwitchToPuter: true,
      };
    }
  }

  if (config.provider === "gemini") {
    if (!config.apiKey?.trim()) {
      return {
        error:
          "You haven't entered a Gemini API key yet. Add one in Settings, or switch back to Puter.js.",
        canSwitchToPuter: true,
      };
    }
    try {
      const modelName = config.model?.trim() || "gemini-2.5-flash";
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": config.apiKey.trim(),
          },
          body: JSON.stringify({
            systemInstruction: {
              parts: [{ text: systemPrompt }],
            },
            contents: recentMessages.map((m) => ({
              role: m.role === "nexus" ? "model" : "user",
              parts: [{ text: m.text }],
            })),
          }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const apiMsg = data?.error?.message || `HTTP ${res.status}`;
        return {
          error: `Google Gemini refused the request (${apiMsg}). Double-check your Gemini API key in Settings, or switch back to Puter.js.`,
          canSwitchToPuter: true,
        };
      }
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) {
        return {
          error: "Gemini returned an empty reply. You can try again or switch back to Puter.js.",
          canSwitchToPuter: true,
        };
      }
      return { text };
    } catch {
      return {
        error:
          "I couldn't reach Google Gemini. Check your internet connection and API key — or switch back to Puter.js.",
        canSwitchToPuter: true,
      };
    }
  }

  if (config.provider === "anthropic") {
    if (!config.apiKey?.trim()) {
      return {
        error:
          "You haven't entered an Anthropic API key yet. Add one in Settings, or switch back to Puter.js.",
        canSwitchToPuter: true,
      };
    }
    try {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": config.apiKey.trim(),
          "anthropic-version": "2023-06-01",
          "anthropic-dangerous-direct-browser-access": "true",
        },
        body: JSON.stringify({
          model: config.model?.trim() || "claude-3-5-haiku-latest",
          max_tokens: 2048,
          system: systemPrompt,
          messages: recentMessages.map((m) => ({
            role: m.role === "nexus" ? "assistant" : "user",
            content: m.text,
          })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const apiMsg = data?.error?.message || `HTTP ${res.status}`;
        return {
          error: `Anthropic refused the request (${apiMsg}). Double-check your key in Settings, or switch back to Puter.js.`,
          canSwitchToPuter: true,
        };
      }
      const text = data.content?.[0]?.text;
      if (!text) {
        return {
          error: "Anthropic returned an empty reply. You can try again or switch back to Puter.js.",
          canSwitchToPuter: true,
        };
      }
      return { text };
    } catch {
      return {
        error:
          "I couldn't reach Anthropic. Check your internet connection and API key — or switch back to Puter.js.",
        canSwitchToPuter: true,
      };
    }
  }

  return {
    error: "The selected AI provider is not recognized. You can switch back to Puter.js.",
    canSwitchToPuter: true,
  };
}
