import { useState, useRef } from "react";
import { PROVIDERS, CALLERS, judgeOutputs } from "./lib/providers";
import "./App.css";

const PROVIDER_IDS = ["claude", "openai", "gemini"];

function approxTokens(text) {
  return text ? Math.ceil(text.length / 4) : 0;
}

function KeyInput({ provider, value, onChange }) {
  const [show, setShow] = useState(false);
  const p = PROVIDERS[provider];
  return (
    <div className="key-field">
      <label className="key-label">
        <span className="key-dot" style={{ background: p.color }} />
        {p.vendor}
        <a className="key-link" href={p.keyUrl} target="_blank" rel="noreferrer">get key ↗</a>
      </label>
      <div className="key-input-row">
        <input
          className="input"
          type={show ? "text" : "password"}
          placeholder={p.keyPlaceholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete="off"
        />
        <button className="btn-ghost" onClick={() => setShow((s) => !s)}>{show ? "Hide" : "Show"}</button>
      </div>
    </div>
  );
}

function ScoreBadge({ score }) {
  const hue = score >= 8 ? "high" : score >= 5 ? "mid" : "low";
  return <span className={`score-badge ${hue}`}>{score}/10</span>;
}

function ResultCard({ providerId, result, model, judge, isWinner }) {
  const p = PROVIDERS[providerId];
  const copyRef = useRef();
  function copy() {
    navigator.clipboard.writeText(result?.text || "");
    if (copyRef.current) {
      copyRef.current.textContent = "✓";
      setTimeout(() => { if (copyRef.current) copyRef.current.textContent = "Copy"; }, 1200);
    }
  }
  return (
    <div className={"result-card" + (isWinner ? " winner" : "")} style={{ "--accent": p.color }}>
      <div className="result-header">
        <div className="result-title">
          <span className="key-dot" style={{ background: p.color }} />
          <span className="result-name">{p.name}</span>
          <span className="result-model">{model}</span>
          {isWinner && <span className="winner-tag">🏆 Judge's pick</span>}
        </div>
        <div className="result-meta">
          {result?.elapsed != null && <span className="meta-chip">{(result.elapsed / 1000).toFixed(1)}s</span>}
          {result?.text && <span className="meta-chip">~{approxTokens(result.text)} tok</span>}
          {result?.text && <button className="btn-ghost" ref={copyRef} onClick={copy}>Copy</button>}
        </div>
      </div>
      {judge && (
        <div className="judge-strip">
          <ScoreBadge score={judge.score} />
          <span className="judge-verdict">{judge.verdict}</span>
        </div>
      )}
      <div className="result-body">
        {result?.loading && <div className="loading-bar"><div className="loading-fill" style={{ background: p.color }} /></div>}
        {result?.error && <div className="error-text">⚠ {result.error}</div>}
        {result?.text && <pre className="result-text">{result.text}</pre>}
        {!result?.loading && !result?.error && !result?.text && (
          <div className="placeholder-text">Waiting to run…</div>
        )}
      </div>
    </div>
  );
}

export default function App() {
  const [keys, setKeys] = useState({ claude: "", openai: "", gemini: "" });
  const [models, setModels] = useState({
    claude: PROVIDERS.claude.defaultModel,
    openai: PROVIDERS.openai.defaultModel,
    gemini: PROVIDERS.gemini.defaultModel,
  });
  const [enabled, setEnabled] = useState({ claude: true, openai: true, gemini: true });
  const [system, setSystem] = useState("");
  const [prompt, setPrompt] = useState("");
  const [results, setResults] = useState({});
  const [judging, setJudging] = useState(false);
  const [judgeResult, setJudgeResult] = useState(null);
  const [judgeError, setJudgeError] = useState("");
  const [showKeys, setShowKeys] = useState(true);
  const [history, setHistory] = useState(() => {
    try { return JSON.parse(localStorage.getItem("mb_history") || "[]"); } catch { return []; }
  });
  const abortRef = useRef(null);

  const activeProviders = PROVIDER_IDS.filter((id) => enabled[id] && keys[id].trim());
  const anyLoading = Object.values(results).some((r) => r?.loading);

  async function runAll() {
    if (!prompt.trim() || activeProviders.length === 0) return;
    if (abortRef.current) abortRef.current.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setJudgeResult(null);
    setJudgeError("");

    const fresh = {};
    activeProviders.forEach((id) => { fresh[id] = { loading: true }; });
    setResults(fresh);

    const settled = {};
    await Promise.all(
      activeProviders.map(async (id) => {
        const t0 = Date.now();
        try {
          const out = await CALLERS[id]({
            apiKey: keys[id], model: models[id], prompt, system, signal: ctrl.signal,
          });
          settled[id] = { text: out.text, elapsed: Date.now() - t0, refusal: out.refusal };
        } catch (e) {
          if (e.name === "AbortError") return;
          settled[id] = { error: e.message, elapsed: Date.now() - t0 };
        }
        setResults((prev) => ({ ...prev, [id]: { ...settled[id], loading: false } }));
      })
    );

    // Auto-judge if Claude key exists and 2+ outputs succeeded
    const successCount = Object.values(settled).filter((r) => r.text && !r.refusal).length;
    if (keys.claude.trim() && successCount >= 2) {
      setJudging(true);
      try {
        const j = await judgeOutputs({
          apiKey: keys.claude,
          judgeModel: models.claude,
          prompt,
          outputs: settled,
          signal: ctrl.signal,
        });
        setJudgeResult(j);
      } catch (e) {
        if (e.name !== "AbortError") setJudgeError("Judge failed: " + e.message);
      } finally {
        setJudging(false);
      }
    }

    // Save to history
    const session = {
      id: Date.now(),
      at: new Date().toISOString(),
      prompt: prompt.slice(0, 200),
      providers: activeProviders,
    };
    const updated = [session, ...history].slice(0, 20);
    setHistory(updated);
    localStorage.setItem("mb_history", JSON.stringify(updated));
  }

  function stopAll() {
    abortRef.current?.abort();
    setResults((prev) => {
      const next = { ...prev };
      Object.keys(next).forEach((k) => { if (next[k]?.loading) next[k] = { ...next[k], loading: false }; });
      return next;
    });
    setJudging(false);
  }

  function exportSession() {
    const payload = {
      tool: "ModelBench",
      exportedAt: new Date().toISOString(),
      prompt, system,
      models: Object.fromEntries(activeProviders.map((id) => [id, models[id]])),
      results: Object.fromEntries(
        Object.entries(results).map(([k, v]) => [k, { text: v.text, elapsed: v.elapsed, error: v.error }])
      ),
      judge: judgeResult,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `modelbench-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const hasResults = Object.values(results).some((r) => r?.text || r?.error);

  return (
    <div className="app">
      <header className="hero">
        <h1 className="hero-title">🔬 ModelBench</h1>
        <p className="hero-sub">One prompt. Every model. Side by side — judged by Claude Fable 5.</p>
        <p className="hero-note">Open source · No backend · Keys never leave your browser</p>
      </header>

      {/* Keys section */}
      <section className="panel">
        <button className="panel-toggle" onClick={() => setShowKeys((s) => !s)}>
          <span>🔑 API Keys & Models</span>
          <span className="toggle-arrow">{showKeys ? "▾" : "▸"}</span>
        </button>
        {showKeys && (
          <div className="keys-grid">
            {PROVIDER_IDS.map((id) => (
              <div key={id} className="provider-config">
                <KeyInput provider={id} value={keys[id]} onChange={(v) => setKeys((p) => ({ ...p, [id]: v }))} />
                <div className="provider-row">
                  <select className="select" value={models[id]}
                    onChange={(e) => setModels((p) => ({ ...p, [id]: e.target.value }))}>
                    {PROVIDERS[id].models.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                  </select>
                  <label className="check-label">
                    <input type="checkbox" checked={enabled[id]}
                      onChange={(e) => setEnabled((p) => ({ ...p, [id]: e.target.checked }))} />
                    Enabled
                  </label>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Prompt section */}
      <section className="panel prompt-section">
        <div className="field-group">
          <label className="field-label">System prompt (optional, applied to all)</label>
          <textarea className="textarea" rows={2} value={system}
            placeholder="e.g. You are a senior software engineer. Be concise."
            onChange={(e) => setSystem(e.target.value)} />
        </div>
        <div className="field-group">
          <label className="field-label">Prompt <span className="tok-count">~{approxTokens(prompt)} tok</span></label>
          <textarea className="textarea main-prompt" rows={6} value={prompt}
            placeholder="Write the prompt you want to benchmark across models…"
            onChange={(e) => setPrompt(e.target.value)} />
        </div>
        <div className="action-row">
          {!anyLoading ? (
            <button className="btn-run" onClick={runAll}
              disabled={!prompt.trim() || activeProviders.length === 0}>
              ▶ Run on {activeProviders.length} model{activeProviders.length !== 1 ? "s" : ""}
            </button>
          ) : (
            <button className="btn-stop" onClick={stopAll}>■ Stop all</button>
          )}
          {hasResults && <button className="btn-outline" onClick={exportSession}>↓ Export JSON</button>}
          {activeProviders.length === 0 && (
            <span className="hint-text">Add at least one API key above to run</span>
          )}
        </div>
      </section>

      {/* Judge summary */}
      {(judging || judgeResult || judgeError) && (
        <section className="panel judge-panel">
          <div className="judge-header">⚖️ Fable 5 Judge</div>
          {judging && <div className="judge-loading">Evaluating all outputs…</div>}
          {judgeError && <div className="error-text">{judgeError}</div>}
          {judgeResult && <p className="judge-summary">{judgeResult.summary}</p>}
        </section>
      )}

      {/* Results */}
      <section className="results-grid">
        {PROVIDER_IDS.filter((id) => results[id]).map((id) => (
          <ResultCard
            key={id}
            providerId={id}
            model={models[id]}
            result={results[id]}
            judge={judgeResult?.scores?.[id]}
            isWinner={judgeResult?.winner === id}
          />
        ))}
      </section>

      {/* History */}
      {history.length > 0 && (
        <section className="panel history-panel">
          <div className="judge-header">🕘 Recent runs</div>
          <div className="history-list">
            {history.map((h) => (
              <button key={h.id} className="history-item" onClick={() => setPrompt(h.prompt)}>
                <span className="history-prompt">{h.prompt}</span>
                <span className="history-date">{new Date(h.at).toLocaleString()}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      <footer className="footer">
        ModelBench — MIT licensed. Built to answer "which model should I use?" honestly.
        &nbsp;<a href="https://github.com" target="_blank" rel="noreferrer">Star on GitHub ↗</a>
      </footer>
    </div>
  );
}
