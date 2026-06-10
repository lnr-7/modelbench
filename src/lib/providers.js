// ─────────────────────────────────────────────
// Provider adapters — each takes the same shape
// { apiKey, prompt, system, signal } and returns
// { text, raw } or throws Error with message.
// All calls go browser → provider directly.
// ─────────────────────────────────────────────

export const PROVIDERS = {
  claude: {
    id: "claude",
    name: "Claude Fable 5",
    vendor: "Anthropic",
    color: "#D97757",
    keyPlaceholder: "sk-ant-…",
    keyUrl: "https://platform.claude.com/",
    defaultModel: "claude-fable-5",
    models: [
      { id: "claude-fable-5", label: "Fable 5" },
      { id: "claude-opus-4-8", label: "Opus 4.8" },
      { id: "claude-sonnet-4-6", label: "Sonnet 4.6" },
      { id: "claude-haiku-4-5-20251001", label: "Haiku 4.5" },
    ],
  },
  openai: {
    id: "openai",
    name: "GPT-4o",
    vendor: "OpenAI",
    color: "#10A37F",
    keyPlaceholder: "sk-…",
    keyUrl: "https://platform.openai.com/api-keys",
    defaultModel: "gpt-4o",
    models: [
      { id: "gpt-4o", label: "GPT-4o" },
      { id: "gpt-4o-mini", label: "GPT-4o mini" },
    ],
  },
  gemini: {
    id: "gemini",
    name: "Gemini",
    vendor: "Google",
    color: "#4285F4",
    keyPlaceholder: "AIza…",
    keyUrl: "https://aistudio.google.com/apikey",
    defaultModel: "gemini-1.5-pro",
    models: [
      { id: "gemini-1.5-pro", label: "1.5 Pro" },
      { id: "gemini-1.5-flash", label: "1.5 Flash" },
    ],
  },
};

async function parseError(res, fallback) {
  try {
    const j = await res.json();
    return j?.error?.message || j?.message || fallback;
  } catch {
    return fallback;
  }
}

export async function callClaude({ apiKey, model, prompt, system, signal }) {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    signal,
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "anthropic-dangerous-direct-browser-access": "true",
    },
    body: JSON.stringify({
      model,
      max_tokens: 2048,
      ...(system ? { system } : {}),
      messages: [{ role: "user", content: prompt }],
    }),
  });
  if (!res.ok) throw new Error(await parseError(res, `Anthropic HTTP ${res.status}`));
  const data = await res.json();
  // Fable 5 can return stop_reason: "refusal" — surface it clearly
  if (data.stop_reason === "refusal") {
    return { text: "⛔ Fable 5 declined this request (safety classifier). Try the fallback model.", refusal: true };
  }
  const text = (data.content || [])
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("\n");
  return { text, usage: data.usage };
}

export async function callOpenAI({ apiKey, model, prompt, system, signal }) {
  const messages = [];
  if (system) messages.push({ role: "system", content: system });
  messages.push({ role: "user", content: prompt });
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    signal,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({ model, max_tokens: 2048, messages }),
  });
  if (!res.ok) throw new Error(await parseError(res, `OpenAI HTTP ${res.status}`));
  const data = await res.json();
  return { text: data.choices?.[0]?.message?.content || "", usage: data.usage };
}

export async function callGemini({ apiKey, model, prompt, system, signal }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
  const body = {
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: { maxOutputTokens: 2048 },
  };
  if (system) body.systemInstruction = { parts: [{ text: system }] };
  const res = await fetch(url, {
    method: "POST",
    signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(await parseError(res, `Gemini HTTP ${res.status}`));
  const data = await res.json();
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text).join("") || "";
  return { text, usage: data.usageMetadata };
}

export const CALLERS = { claude: callClaude, openai: callOpenAI, gemini: callGemini };

// ─────────────────────────────────────────────
// Judge: Fable 5 (or any Claude model) scores all
// outputs against the original prompt.
// ─────────────────────────────────────────────
export async function judgeOutputs({ apiKey, judgeModel, prompt, outputs, signal }) {
  const entries = Object.entries(outputs)
    .filter(([, v]) => v && v.text && !v.error)
    .map(([k, v]) => `### Response from "${k}":\n${v.text}`)
    .join("\n\n");

  const judgePrompt = `You are an impartial AI output evaluator. Below is a user prompt and responses from different AI models (anonymized by letter only in your reasoning — do not favor any vendor).

## Original prompt:
${prompt}

${entries}

Evaluate each response on: accuracy, completeness, clarity, and instruction-following.

Respond ONLY with valid JSON, no markdown fences, in this exact shape:
{
  "scores": { "<model key>": { "score": <1-10>, "verdict": "<one sentence>" }, ... },
  "winner": "<model key>",
  "summary": "<2-3 sentence overall comparison>"
}`;

  const res = await callClaude({
    apiKey,
    model: judgeModel,
    prompt: judgePrompt,
    system: "You are a rigorous, vendor-neutral AI evaluation judge. Output only valid JSON.",
    signal,
  });
  const clean = res.text.replace(/```json|```/g, "").trim();
  return JSON.parse(clean);
}
