export interface AIProviderConfig {
  provider: "puter" | "gemini" | "openai" | "anthropic" | "custom";
  apiKey?: string;
  customBaseUrl?: string;
  model?: string;
}

export async function callAIModel(messages: { role: string; text: string }[], systemPrompt: string, config: AIProviderConfig) {
  const recentMessages = messages.slice(-10); // send recent conversation history

  if (config.provider === "puter") {
    try {
      if (!(window as any).puter?.ai?.chat) {
        throw new Error("Puter.js AI is not initialized yet.");
      }
      const formatted = [
        { role: "system", content: systemPrompt },
        ...recentMessages.map(m => ({ role: m.role === "nexus" ? "assistant" : "user", content: m.text }))
      ];
      const resp = await (window as any).puter.ai.chat(formatted);
      const text = resp?.message?.content || resp?.content || "I'm here for you.";
      return { text };
    } catch (err: any) {
      return { error: `Puter.js AI error: ${err.message || "Unknown error"}. Would you like to switch back to Puter default?` };
    }
  }

  if (config.provider === "openai" || config.provider === "custom") {
    if (!config.apiKey) return { error: "Missing API Key. Please enter your key in Settings." };
    try {
      const endpoint = config.provider === "openai" 
        ? "https://api.openai.com/v1/chat/completions"
        : `${config.customBaseUrl?.replace(/\/$/, "")}/chat/completions`;

      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${config.apiKey}`
        },
        body: JSON.stringify({
          model: config.model || (config.provider === "openai" ? "gpt-4o-mini" : "gpt-3.5-turbo"),
          messages: [
            { role: "system", content: systemPrompt },
            ...recentMessages.map(m => ({ role: m.role === "nexus" ? "assistant" : "user", content: m.text }))
          ]
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || `HTTP error ${res.status}`);
      const text = data.choices?.[0]?.message?.content || "No response received.";
      return { text };
    } catch (err: any) {
      return { error: `OpenAI/Custom AI error: ${err.message}. Check your API key and endpoint.` };
    }
  }

  if (config.provider === "gemini") {
    if (!config.apiKey) return { error: "Missing Gemini API Key. Please enter your key in Settings." };
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${config.apiKey}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            { role: "user", parts: [{ text: `${systemPrompt}\n\nHistory:\n` + recentMessages.map(m => `${m.role}: ${m.text}`).join("\n") }] }
          ]
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || `HTTP error ${res.status}`);
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text || "No response received.";
      return { text };
    } catch (err: any) {
      return { error: `Gemini AI error: ${err.message}. Check your Gemini API key.` };
    }
  }

  if (config.provider === "anthropic") {
    if (!config.apiKey) return { error: "Missing Anthropic API Key. Please enter your key in Settings." };
    try {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": config.apiKey,
          "anthropic-version": "2023-06-01",
          "anthropic-dangerous-direct-browser-access": "true"
        },
        body: JSON.stringify({
          model: config.model || "claude-3-haiku-20240307",
          max_tokens: 1000,
          system: systemPrompt,
          messages: recentMessages.map(m => ({ role: m.role === "nexus" ? "assistant" : "user", content: m.text }))
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || `HTTP error ${res.status}`);
      const text = data.content?.[0]?.text || "No response received.";
      return { text };
    } catch (err: any) {
      return { error: `Anthropic AI error: ${err.message}. Check your Anthropic API key.` };
    }
  }

  return { error: "Unknown AI provider selected." };
}
