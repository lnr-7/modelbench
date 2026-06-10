# 🔬 ModelBench

**One prompt. Every model. Side by side — judged by Claude Fable 5.**

An open-source, zero-backend AI model comparator. Run the exact same prompt across **Claude, GPT-4o, and Gemini** simultaneously and see the outputs side by side — with response times, token estimates, and an AI judge that scores every output.

![License](https://img.shields.io/badge/license-MIT-green) ![No Backend](https://img.shields.io/badge/backend-none-blue) ![Privacy](https://img.shields.io/badge/keys-browser--only-orange)

---

## Why this exists

Everyone uses multiple AI models now, but comparing them honestly means copy-pasting between tabs or paying for enterprise observability platforms. ModelBench is the free, open, self-hostable answer:

- 🆓 **Free forever** — static site, no server costs
- 🔐 **Private** — API keys go directly from your browser to each provider, never anywhere else
- ⚖️ **Judged** — Claude Fable 5 evaluates all outputs and picks a winner with reasoning
- 📤 **Exportable** — save any comparison session as JSON

## Features

| Feature | Details |
|---|---|
| **Multi-provider** | Anthropic (Fable 5, Opus, Sonnet, Haiku), OpenAI (GPT-4o, mini), Google (Gemini 1.5 Pro/Flash) |
| **Parallel execution** | All models run simultaneously, results stream in as they finish |
| **AI Judge** | Fable 5 scores each output 1–10 on accuracy, completeness, clarity, instruction-following |
| **Refusal handling** | Fable 5 safety refusals are surfaced clearly (stop_reason: refusal) |
| **Latency + tokens** | Per-model response time and approximate token counts |
| **Session export** | Download full comparison as JSON |
| **Run history** | Last 20 prompts saved locally for quick re-runs |

## Quick start

```bash
git clone https://github.com/YOUR_USERNAME/modelbench
cd modelbench
npm install
npm run dev
```

Open the app, paste your API keys (any subset works — even one provider), write a prompt, hit Run.

### Get API keys
- Anthropic: https://platform.claude.com/
- OpenAI: https://platform.openai.com/api-keys
- Google AI Studio: https://aistudio.google.com/apikey

## Deploy your own (GitHub Pages)

1. Fork this repo
2. **Settings → Pages → Source → GitHub Actions**
3. Push to `main` — done. Live at `https://YOUR_USERNAME.github.io/modelbench`

## How the judge works

After all models respond, ModelBench sends the original prompt plus every output to Claude (Fable 5 by default) with a strict vendor-neutral evaluation rubric. It returns structured JSON: a 1–10 score and one-line verdict per model, a winner, and an overall summary. The judge requires an Anthropic key and at least 2 successful outputs.

> Note: using Claude as judge means Anthropic outputs are scored by an Anthropic model. For critical evaluations, cross-check manually. PRs welcome for a rotating-judge mode.

## Privacy model

- No backend. No analytics. No cookies.
- Keys are held in React state (memory) only — refresh clears them.
- Run history stores **prompts only** (first 200 chars), in your browser's localStorage.

## Roadmap

- [ ] Streaming responses
- [ ] Rotating / configurable judge model
- [ ] Cost estimation per run
- [ ] Multi-turn conversations
- [ ] Shareable comparison links (URL-encoded)
- [ ] More providers (Mistral, Llama via Groq, DeepSeek)

## Contributing

PRs welcome. Keep it zero-backend and dependency-light.

## License

MIT
