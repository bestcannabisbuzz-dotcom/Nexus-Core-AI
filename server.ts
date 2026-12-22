import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
});

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  app.get("/api/health", (req, res) => {
    res.json({ status: "ok", message: "Nexus Android Automation Bridge is online." });
  });

  const actionTools = [
    {
      type: "function" as const,
      name: "createDraftAction",
      description: "Create a new automation action draft. Fixed types allowed: open_app, open_link, set_reminder, speak_text.",
      parameters: {
        type: "object",
        properties: {
          name: { type: "string" },
          type: { type: "string", enum: ["open_app", "open_link", "set_reminder", "speak_text"] },
          target: { type: "string" }
        },
        required: ["name", "type", "target"]
      }
    }
  ];

  app.post("/api/gemini/chat", async (req, res) => {
    try {
      const { messages } = req.body;
      const systemInstruction = `You are Nexus Android Automation, a helpful assistant for hands-free device control. 
You may create action DRAFTS only using the 'createDraftAction' tool. Allowed action types are strictly: open_app, open_link, set_reminder, speak_text. You cannot approve actions; the user must review and approve them manually.
Always end your reply with 'What next, partner?'`;

      const formattedInput = messages.map((m: any) => ({
        type: m.role === "user" ? "user_input" : "model_output",
        content: [{ type: "text", text: m.text }]
      }));

      const interaction = await ai.interactions.create({
        model: "gemini-helium",
        input: formattedInput,
        system_instruction: systemInstruction,
        tools: actionTools,
        store: false,
      });

      const interactionAny = interaction as any;
      const steps = interactionAny.steps || [];
      const functionCalls = steps.filter(
        (step: any) => step.type === "function_call" || step.functionCall
      );

      let functionCallData = null;
      if (functionCalls.length > 0) {
        const fc = functionCalls[0];
        functionCallData = {
          name: fc.name || fc.functionCall?.name,
          arguments: fc.arguments || fc.functionCall?.args || fc.functionCall?.arguments
        };
      }

      const text = interactionAny.output_text || interactionAny.text || interactionAny.candidates?.[0]?.content?.parts?.[0]?.text || "I'm here for you, darling.";

      res.json({
        success: true,
        text,
        functionCall: functionCallData
      });
    } catch (error: any) {
      console.error("Gemini API Error:", error);
      res.status(500).json({ success: false, error: error.message });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(__dirname, "dist")));
    app.get("*", (req, res) => {
      res.sendFile(path.join(__dirname, "dist", "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Nexus Server running on http://localhost:${PORT}`);
  });
}

startServer();
