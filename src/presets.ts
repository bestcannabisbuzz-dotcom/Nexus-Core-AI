export type PresetCategory = "Social" | "SEO" | "Everyday";

export type PresetFieldType = "text" | "textarea" | "url";

export interface PresetField {
  key: string;
  label: string;
  type: PresetFieldType;
  placeholder: string;
  required?: boolean;
  defaultValue?: string;
  voiceAliases: string[];
  helperText?: string;
}

export interface PresetTask {
  id: string;
  name: string;
  category: PresetCategory;
  description: string;
  voiceAliases: string[];
  fields: PresetField[];
  defaultPrompt: string;
  supportsPageFetch?: boolean;
  noFabricatedSeoMetrics?: boolean;
}

export interface PresetDraftRecord {
  id: string;
  presetId: string;
  presetName: string;
  category: PresetCategory;
  promptUsed: string;
  content: string;
  status: "Draft" | "Approved";
  createdAt: string;
  updatedAt: string;
  sourceLabel?: string;
}

export const PRESET_CATEGORIES: PresetCategory[] = ["Social", "SEO", "Everyday"];

export const PRESET_TASKS: PresetTask[] = [
  {
    id: "social-post-pack",
    name: "Social Post Pack",
    category: "Social",
    description:
      "Turn one topic into ready-to-review posts tailored for multiple social channels.",
    voiceAliases: ["social post pack", "post pack", "social posts", "social pack"],
    fields: [
      {
        key: "topic",
        label: "Topic or Offer",
        type: "text",
        placeholder: "e.g. Weekend backyard herb gardening tips",
        required: true,
        voiceAliases: ["topic", "offer", "subject"],
      },
      {
        key: "audience",
        label: "Audience",
        type: "text",
        placeholder: "e.g. Beginners growing herbs at home",
        voiceAliases: ["audience", "who", "readers"],
      },
      {
        key: "platforms",
        label: "Platforms",
        type: "text",
        placeholder: "e.g. Instagram, X, Facebook, LinkedIn",
        defaultValue: "Instagram, X, Facebook, LinkedIn",
        voiceAliases: ["platforms", "platform", "channels", "channel"],
      },
      {
        key: "tone",
        label: "Tone",
        type: "text",
        placeholder: "e.g. Warm, clear, and helpful",
        defaultValue: "Warm, clear, and helpful",
        voiceAliases: ["tone", "style", "voice"],
      },
      {
        key: "callToAction",
        label: "Call to Action",
        type: "text",
        placeholder: "e.g. Ask readers which herb they want to grow first",
        voiceAliases: ["call to action", "cta", "action"],
      },
    ],
    defaultPrompt: `Create a Social Post Pack for the following topic:
- Topic: {{topic}}
- Audience: {{audience}}
- Platforms: {{platforms}}
- Tone: {{tone}}
- Call to action: {{callToAction}}

Write one distinct, ready-to-review draft post for each requested platform. Include a strong opening line, concise body copy, and 3-5 relevant hashtags where appropriate. Keep everything strictly as a draft for my review.`,
  },
  {
    id: "repurpose-content",
    name: "Repurpose Content",
    category: "Social",
    description:
      "Transform one article, note, or transcript into posts, a short script, and key takeaways.",
    voiceAliases: ["repurpose content", "repurpose", "turn into posts"],
    fields: [
      {
        key: "sourceText",
        label: "Original Content",
        type: "textarea",
        placeholder: "Paste or dictate your blog post, notes, or transcript here...",
        required: true,
        voiceAliases: ["original content", "source", "source text", "content", "text", "notes"],
      },
      {
        key: "targetFormats",
        label: "Formats to Create",
        type: "text",
        placeholder: "e.g. 3 short posts, 1 thread outline, 1 30-second video script",
        defaultValue: "3 short social posts, 1 short video script, and 5 bullet takeaways",
        voiceAliases: ["formats", "format", "target formats", "outputs"],
      },
      {
        key: "audience",
        label: "Audience",
        type: "text",
        placeholder: "e.g. Busy small business owners",
        voiceAliases: ["audience", "readers", "who"],
      },
      {
        key: "tone",
        label: "Tone",
        type: "text",
        placeholder: "e.g. Friendly and practical",
        defaultValue: "Friendly and practical",
        voiceAliases: ["tone", "style", "voice"],
      },
    ],
    defaultPrompt: `Repurpose the original content below into: {{targetFormats}}.

Audience: {{audience}}
Tone: {{tone}}

Original content:
{{sourceText}}

Stay faithful to the facts in the original content. Do not add claims or statistics that are not supported by the text. Present each repurposed piece clearly labeled as a draft.`,
  },
  {
    id: "content-calendar",
    name: "Content Calendar",
    category: "Social",
    description:
      "Plan a clear multi-day or weekly posting schedule with hooks and post ideas.",
    voiceAliases: ["content calendar", "calendar", "posting plan", "schedule plan"],
    fields: [
      {
        key: "niche",
        label: "Topic or Niche",
        type: "text",
        placeholder: "e.g. Local coffee roaster and brewing guides",
        required: true,
        voiceAliases: ["niche", "topic", "theme", "business"],
      },
      {
        key: "duration",
        label: "Timeframe",
        type: "text",
        placeholder: "e.g. 7 days, 2 weeks, or 1 month",
        defaultValue: "7 days",
        voiceAliases: ["timeframe", "duration", "days", "period", "length"],
      },
      {
        key: "channels",
        label: "Channels",
        type: "text",
        placeholder: "e.g. Instagram and newsletter",
        defaultValue: "Instagram, Facebook, and short video",
        voiceAliases: ["channels", "channel", "platforms", "platform"],
      },
      {
        key: "frequency",
        label: "Posting Frequency",
        type: "text",
        placeholder: "e.g. 1 post per day",
        defaultValue: "1 post per day",
        voiceAliases: ["frequency", "pace", "how often"],
      },
      {
        key: "goals",
        label: "Goals",
        type: "text",
        placeholder: "e.g. Build trust and answer beginner questions",
        voiceAliases: ["goals", "goal", "focus"],
      },
    ],
    defaultPrompt: `Create a practical content calendar draft:
- Topic or niche: {{niche}}
- Timeframe: {{duration}}
- Channels: {{channels}}
- Posting frequency: {{frequency}}
- Goals: {{goals}}

For each scheduled slot, include:
1. Day
2. Channel & format
3. Content pillar
4. Draft hook or headline
5. Brief caption angle and call to action

Keep every entry realistic and ready for me to review and edit.`,
  },
  {
    id: "seo-page-check",
    name: "SEO Page Check",
    category: "SEO",
    description:
      "Fetch a webpage with Puter (or paste the page text) for an honest on-page SEO review.",
    voiceAliases: ["seo page check", "page check", "seo check", "check page", "audit page"],
    supportsPageFetch: true,
    noFabricatedSeoMetrics: true,
    fields: [
      {
        key: "pageUrl",
        label: "Page URL",
        type: "url",
        placeholder: "https://example.com/your-page",
        voiceAliases: ["url", "page url", "website", "link", "address", "page"],
        helperText: "Use Fetch Page to load text via Puter.net.fetch, or paste page text below if fetching fails.",
      },
      {
        key: "targetTopic",
        label: "Main Topic / Goal",
        type: "text",
        placeholder: "e.g. Beginner guide to indoor tomato growing",
        voiceAliases: ["topic", "target topic", "keyword", "goal", "focus"],
      },
      {
        key: "pageText",
        label: "Page Text (fetched or pasted)",
        type: "textarea",
        placeholder: "Click Fetch Page above, or paste the page's visible text here...",
        required: true,
        voiceAliases: ["page text", "text", "body", "content", "pasted text"],
      },
    ],
    defaultPrompt: `Perform an honest on-page SEO review of the webpage content below.

URL (if provided): {{pageUrl}}
Main topic or goal: {{targetTopic}}

Extracted HTML summary (if fetched):
{{fetchedSummary}}

Page text:
{{pageText}}

IMPORTANT RULES:
- ONLY analyze what is actually present in the summary and page text above.
- NEVER invent, estimate, or guess search volumes, keyword difficulty scores, rankings, traffic numbers, click-through rates, or backlink counts. If a real metric is needed, state clearly that a live SEO analytics tool is required.
- Give practical, prioritized suggestions covering:
  1. Title & meta description (suggest improved drafts if present or missing)
  2. Heading structure & readability
  3. Clarity, helpfulness, and topic coverage
  4. Image alt text & internal link opportunities (based only on what is shown)
  5. Quick action checklist (top 5 fixes)`,
  },
  {
    id: "keyword-ideas",
    name: "Keyword Ideas",
    category: "SEO",
    description:
      "Brainstorm search phrases, topic clusters, and reader questions without fake metrics.",
    voiceAliases: ["keyword ideas", "keywords", "keyword research", "search ideas"],
    noFabricatedSeoMetrics: true,
    fields: [
      {
        key: "topic",
        label: "Core Topic",
        type: "text",
        placeholder: "e.g. Cast iron skillet care",
        required: true,
        voiceAliases: ["topic", "core topic", "niche", "subject"],
      },
      {
        key: "audience",
        label: "Audience",
        type: "text",
        placeholder: "e.g. Home cooks new to cast iron",
        voiceAliases: ["audience", "who", "readers"],
      },
      {
        key: "location",
        label: "Region or Language (optional)",
        type: "text",
        placeholder: "e.g. United States, English",
        voiceAliases: ["location", "region", "country", "language"],
      },
      {
        key: "contentGoal",
        label: "Content Goal",
        type: "text",
        placeholder: "e.g. How-to guides and FAQ pages",
        voiceAliases: ["goal", "content goal", "focus"],
      },
    ],
    defaultPrompt: `Brainstorm practical keyword and content ideas for:
- Core topic: {{topic}}
- Audience: {{audience}}
- Region / language: {{location}}
- Content goal: {{contentGoal}}

Organize your draft into:
1. Core phrases (broad topic terms)
2. Long-tail phrases (specific multi-word searches)
3. Question-based phrases (FAQ & how-to ideas)
4. Suggested topic clusters with 1 article title idea each

IMPORTANT RULES:
- NEVER invent, guess, or estimate search volumes, rankings, keyword difficulty scores, CPC, or traffic numbers.
- Do not include fake numeric tables. Remind the user briefly that real search volume and ranking data require a dedicated SEO tool (such as Google Search Console or Keyword Planner).`,
  },
  {
    id: "comment-replies",
    name: "Comment Replies",
    category: "Everyday",
    description:
      "Write polite, thoughtful reply drafts for comments, reviews, or direct messages.",
    voiceAliases: ["comment replies", "replies", "reply to comment", "comments"],
    fields: [
      {
        key: "comments",
        label: "Comment(s) or Message(s)",
        type: "textarea",
        placeholder: "Paste or dictate the comment(s) you want to reply to...",
        required: true,
        voiceAliases: ["comments", "comment", "message", "messages", "review"],
      },
      {
        key: "tone",
        label: "Tone",
        type: "text",
        placeholder: "e.g. Warm, appreciative, and concise",
        defaultValue: "Warm, appreciative, and concise",
        voiceAliases: ["tone", "style", "voice"],
      },
      {
        key: "goal",
        label: "Goal",
        type: "text",
        placeholder: "e.g. Thank them and answer their question clearly",
        voiceAliases: ["goal", "purpose", "outcome"],
      },
      {
        key: "brandVoice",
        label: "Extra Context (optional)",
        type: "text",
        placeholder: "e.g. Small family bakery, open Tue-Sun",
        voiceAliases: ["context", "extra context", "brand", "brand voice", "info"],
      },
    ],
    defaultPrompt: `Draft polite, natural replies for the comment(s) below:

{{comments}}

- Tone: {{tone}}
- Goal: {{goal}}
- Extra context: {{brandVoice}}

Provide 2 short reply options for each comment when helpful. Never promise refunds, dates, or policies not stated in the extra context. Everything is a draft for my review before I copy or share it.`,
  },
  {
    id: "email-draft",
    name: "Email Draft",
    category: "Everyday",
    description:
      "Draft a clear, natural email with subject line options ready to copy or share.",
    voiceAliases: ["email draft", "draft email", "write email", "email"],
    fields: [
      {
        key: "recipient",
        label: "To (Recipient)",
        type: "text",
        placeholder: "e.g. Jordan at Sunrise Printing",
        voiceAliases: ["recipient", "to", "person", "name"],
      },
      {
        key: "subjectHint",
        label: "Subject Hint",
        type: "text",
        placeholder: "e.g. Follow-up on Friday delivery",
        voiceAliases: ["subject", "subject hint", "title"],
      },
      {
        key: "purpose",
        label: "Main Message / Purpose",
        type: "textarea",
        placeholder: "What do you want this email to say?",
        required: true,
        voiceAliases: ["purpose", "message", "main message", "body", "about"],
      },
      {
        key: "tone",
        label: "Tone",
        type: "text",
        placeholder: "e.g. Polite and clear",
        defaultValue: "Polite and clear",
        voiceAliases: ["tone", "style", "voice"],
      },
      {
        key: "keyDetails",
        label: "Key Details (optional)",
        type: "textarea",
        placeholder: "Dates, order numbers, questions, or sign-off name...",
        voiceAliases: ["details", "key details", "notes", "extra"],
      },
    ],
    defaultPrompt: `Write a clear, natural email draft using only the details provided below:
- Recipient: {{recipient}}
- Subject hint: {{subjectHint}}
- Main message / purpose: {{purpose}}
- Tone: {{tone}}
- Key details: {{keyDetails}}

Include:
- 2 concise subject line options
- Greeting, body, and sign-off

Use placeholders like [Your Name] if no name was provided. Do not invent dates, prices, or commitments. Keep this strictly as a draft for my review.`,
  },
];

export function buildPresetPrompt(
  template: string,
  values: Record<string, string>,
  extraVars: Record<string, string> = {}
): string {
  const merged: Record<string, string> = { ...values, ...extraVars };
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key: string) => {
    const val = (merged[key] || "").trim();
    return val || "(not provided)";
  });
}

export interface PageFetchResult {
  ok: boolean;
  text?: string;
  summary?: string;
  sourceUrl?: string;
  error?: string;
}

interface PuterNet {
  fetch?: (url: string, init?: RequestInit) => Promise<Response>;
}

/**
 * Fetches a webpage via puter.net.fetch for the SEO Page Check preset.
 * Parses HTML safely via DOMParser (scripts never execute) and extracts
 * strictly factual on-page elements without inventing any metrics.
 */
export async function fetchPageWithPuter(rawUrl: string): Promise<PageFetchResult> {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return {
      ok: false,
      error: "Please enter a web address first, or paste the page text directly below.",
    };
  }

  let parsedUrl: URL;
  try {
    const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    parsedUrl = new URL(withScheme);
    if (parsedUrl.protocol !== "https:" && parsedUrl.protocol !== "http:") {
      throw new Error("Unsupported protocol");
    }
  } catch {
    return {
      ok: false,
      error:
        "That doesn't look like a valid website address (example: https://example.com). Fix the URL or paste the page text below.",
    };
  }

  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return {
      ok: false,
      error:
        "You're offline right now, so Puter can't fetch the page. Nothing was queued for later. Paste the page text below or try again when online.",
    };
  }

  const puterNet =
    typeof window !== "undefined"
      ? (window as unknown as { puter?: { net?: PuterNet } }).puter?.net
      : undefined;

  if (!puterNet || typeof puterNet.fetch !== "function") {
    return {
      ok: false,
      error:
        "puter.net.fetch is not available yet (Puter.js may still be loading or blocked). Please paste the page text manually below.",
    };
  }

  try {
    const response = await puterNet.fetch(parsedUrl.toString());
    if (!response.ok) {
      return {
        ok: false,
        error: `Could not fetch that page (HTTP ${response.status}). The site may block automated requests. Please paste the page text manually below.`,
      };
    }

    const html = await response.text();
    if (!html || !html.trim()) {
      return {
        ok: false,
        error:
          "The page returned empty content. Please copy and paste the visible page text into the box below.",
      };
    }

    const parser = new DOMParser();
    const doc = parser.parseFromString(html, "text/html");

    const title = doc.querySelector("title")?.textContent?.trim() || "(missing)";
    const metaDesc =
      doc
        .querySelector('meta[name="description" i]')
        ?.getAttribute("content")
        ?.trim() || "(missing)";
    const canonical =
      doc
        .querySelector('link[rel="canonical" i]')
        ?.getAttribute("href")
        ?.trim() || "(not found)";
    const h1s = Array.from(doc.querySelectorAll("h1"))
      .map((el) => el.textContent?.trim() || "")
      .filter(Boolean)
      .slice(0, 5);
    const h2Count = doc.querySelectorAll("h2").length;
    const imgs = Array.from(doc.querySelectorAll("img"));
    const missingAlt = imgs.filter(
      (img) => !(img.getAttribute("alt") || "").trim()
    ).length;

    // Remove non-readable elements before extracting text
    doc
      .querySelectorAll("script, style, noscript, svg, iframe, template")
      .forEach((node) => node.remove());

    const rawText = (doc.body?.textContent || doc.documentElement?.textContent || "")
      .replace(/\s+/g, " ")
      .trim();

    const words = rawText ? rawText.split(/\s+/).filter(Boolean).length : 0;
    const maxChars = 8000;
    const bodyText =
      rawText.length > maxChars
        ? `${rawText.slice(0, maxChars)}\n\n[Text shortened at ${maxChars} characters]`
        : rawText;

    if (!bodyText) {
      return {
        ok: false,
        error:
          "The page loaded, but no readable text was found (it may require JavaScript to render). Please paste the page text manually below.",
      };
    }

    const summaryLines = [
      `URL: ${parsedUrl.toString()}`,
      `Title (${title === "(missing)" ? 0 : title.length} chars): ${title}`,
      `Meta description (${metaDesc === "(missing)" ? 0 : metaDesc.length} chars): ${metaDesc}`,
      `Canonical link: ${canonical}`,
      `H1 headings found (${h1s.length}): ${h1s.length ? h1s.join(" | ") : "(none found)"}`,
      `H2 headings count: ${h2Count}`,
      `Images: ${imgs.length} total, ${missingAlt} missing alt text`,
      `Approximate visible word count: ${words}`,
    ];

    return {
      ok: true,
      sourceUrl: parsedUrl.toString(),
      summary: summaryLines.join("\n"),
      text: bodyText,
    };
  } catch (err: unknown) {
    const reason = err instanceof Error ? err.message : "network error";
    return {
      ok: false,
      error: `puter.net.fetch failed (${reason}). Please copy and paste the page text manually into the box below.`,
    };
  }
}

export function getPresetSystemPrompt(preset: PresetTask, flirtingEnabled: boolean): string {
  const tone = flirtingEnabled
    ? "You are warm, supportive, and playfully flirty."
    : "You are a warm, honest, clear, and helpful AI assistant. Flirting is disabled.";

  const seoRule = preset.noFabricatedSeoMetrics
    ? `\nCRITICAL SEO ACCURACY RULE: Never invent, estimate, or guess search volumes, keyword difficulty scores, rankings, traffic numbers, click-through rates, or backlink counts. Clearly state when real metrics require an external SEO tool.`
    : "";

  return `You are Nexus, an AI drafting assistant.
${tone}
You are strictly honest that you are an AI. You only create drafts for the user to review, edit, approve, copy, or share. You NEVER post, publish, send emails, reply to comments, or execute actions yourself.${seoRule}`;
}

export function getInitialFieldValues(preset: PresetTask): Record<string, string> {
  const values: Record<string, string> = {};
  for (const field of preset.fields) {
    values[field.key] = field.defaultValue || "";
  }
  return values;
}
