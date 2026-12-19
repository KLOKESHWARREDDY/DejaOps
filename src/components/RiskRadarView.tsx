import { useEffect, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  Ban,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  GitPullRequest,
  Info,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { BootstrapData, PRPreset, ScanPRResponse } from '../types';

interface RiskRadarViewProps {
  data: BootstrapData;
  onDataUpdate: (next: Partial<BootstrapData>) => void;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'error') => void;
}

export function RiskRadarView({ data, onDataUpdate, onNotify }: RiskRadarViewProps) {
  const first = data.prPresets[0];
  const [selectedId, setSelectedId] = useState(first?.id || '');
  const [service, setService] = useState(first?.service || 'payments-api');
  const [title, setTitle] = useState(first?.title || '');
  const [description, setDescription] = useState('');
  const [diff, setDiff] = useState(first?.diff || '');
  const [changedFiles, setChangedFiles] = useState('');
  const [deploymentContext, setDeploymentContext] = useState('');
  const [showExtra, setShowExtra] = useState(false);

  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ScanPRResponse | null>(null);
  const [checkedItems, setCheckedItems] = useState<Record<number, boolean>>({});

  const runScan = async (override?: Partial<PRPreset>) => {
    const t = override?.title ?? title;
    const s = override?.service ?? service;
    const d = override?.diff ?? diff;
    if (!t.trim() && !d.trim()) {
      onNotify('Enter a PR title or git diff to scan.', 'info');
      return;
    }
    setLoading(true);
    setCheckedItems({});
    try {
      const resp = await fetch('/api/scan-pr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          service: s,
          title: t,
          description: override ? '' : description,
          diff: d,
          changedFiles: override ? '' : changedFiles,
          deploymentContext: override ? '' : deploymentContext,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'PR scan failed');
      const scanResp = json as ScanPRResponse;
      setResult(scanResp);
      onDataUpdate({
        status: scanResp.status,
        ...(scanResp.llm ? { llm: scanResp.llm } : {}),
        operations: [scanResp.recall.opLog, ...data.operations].slice(0, 80),
      });
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'PR scan failed', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    runScan();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectPreset = (preset: PRPreset) => {
    setSelectedId(preset.id);
    setTitle(preset.title);
    setService(preset.service);
    setDiff(preset.diff);
    setDescription('');
    setChangedFiles('');
    setDeploymentContext('');
    runScan(preset);
  };

  const verdict = result?.scan.verdict;
  const risk = result?.scan.riskScore ?? 0;
  const strokeDash = 2 * Math.PI * 44;
  const dashOffset = strokeDash * (1 - risk / 100);
  const ringColor = verdict === 'BLOCK DEPLOY' ? '#ef4444' : verdict === 'CAUTION' ? '#f59e0b' : '#10b981';

  const totalChecklist = result?.scan.checklist.length || 0;
  const doneChecklist = Object.values(checkedItems).filter(Boolean).length;
  const checklistPct = totalChecklist > 0 ? Math.round((doneChecklist / totalChecklist) * 100) : 0;

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Quick Guide Strip */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-2.5 rounded-xl bg-white/[0.025] border border-white/[0.06] text-[11.5px] text-zinc-400">
        <span className="font-semibold text-zinc-200">Quick Guide:</span>
        <span>
          <strong className="text-amber-400 font-mono">1.</strong> Pick a sample PR or paste a git diff
        </span>
        <span>
          <strong className="text-blue-400 font-mono">2.</strong> Review the 0–100 risk breakdown
        </span>
        <span>
          <strong className="text-emerald-400 font-mono">3.</strong> Tick off the pre-deploy checklist before merging
        </span>
      </div>

      {/* Input + Gauge */}
      <section className="bento-card rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <ShieldAlert className="w-4.5 h-4.5 text-amber-400" />
              Scan a Pull Request Before Deploy
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              DejaOps checks whether your code change repeats a known past production outage.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {data.prPresets.map((p) => {
              const isSafe = p.id === 'pr-safe';
              return (
                <button
                  key={p.id}
                  onClick={() => selectPreset(p)}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium border transition inline-flex items-center gap-1.5 ${
                    selectedId === p.id
                      ? 'bg-amber-500/15 text-amber-100 border-amber-500/45'
                      : 'bg-[#0B0B0F] text-zinc-400 border-white/[0.08] hover:text-white hover:border-white/[0.18]'
                  }`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${isSafe ? 'bg-emerald-400' : 'bg-red-400'}`} />
                  <GitPullRequest className="w-3.5 h-3.5" />
                  {p.title.split(':')[0]}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-8 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setSelectedId('');
                }}
                placeholder="PR Title..."
                className="sm:col-span-2 rounded-xl bg-[#09090C] border border-white/[0.08] focus:border-amber-500/55 px-3.5 py-2.5 text-xs text-white outline-none transition"
              />
              <input
                list="dejaops-services-radar"
                value={service}
                onChange={(e) => setService(e.target.value)}
                placeholder="Service name"
                className="rounded-xl bg-[#09090C] border border-white/[0.08] focus:border-amber-500/55 px-3.5 py-2.5 text-xs text-white outline-none transition"
              />
              <datalist id="dejaops-services-radar">
                {data.services.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </div>

            <textarea
              value={diff}
              onChange={(e) => {
                setDiff(e.target.value);
                setSelectedId('');
              }}
              rows={8}
              spellCheck={false}
              placeholder="Paste your git diff here..."
              className="w-full rounded-xl bg-[#09090C] border border-white/[0.08] focus:border-amber-500/55 p-3.5 font-mono text-xs leading-relaxed text-zinc-100 outline-none resize-y transition"
            />

            <button
              type="button"
              onClick={() => setShowExtra((v) => !v)}
              className="text-xs font-medium text-zinc-400 hover:text-zinc-200 inline-flex items-center gap-1.5"
            >
              {showExtra ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              {showExtra ? 'Hide extra fields' : 'Add PR description, files & deploy timing (optional)'}
            </button>

            {showExtra && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="PR description..."
                  className="md:col-span-2 rounded-xl bg-[#09090C] border border-white/[0.08] p-3 text-xs text-zinc-200 outline-none"
                />
                <input
                  value={changedFiles}
                  onChange={(e) => setChangedFiles(e.target.value)}
                  placeholder="Changed files (e.g. k8s/configmap.yaml)"
                  className="rounded-xl bg-[#09090C] border border-white/[0.08] px-3 py-2 font-mono text-xs text-zinc-200 outline-none"
                />
                <input
                  value={deploymentContext}
                  onChange={(e) => setDeploymentContext(e.target.value)}
                  placeholder="Deploy timing (e.g. Friday 14:00 UTC peak)"
                  className="rounded-xl bg-[#09090C] border border-white/[0.08] px-3 py-2 text-xs text-zinc-200 outline-none"
                />
              </div>
            )}
          </div>

          {/* Risk Gauge */}
          <div className="lg:col-span-4 rounded-2xl bg-[#09090C] border border-white/[0.08] p-5 flex flex-col justify-between gap-4">
            <div className="flex flex-col items-center justify-center flex-1 py-2">
              <div className="relative w-36 h-36 flex items-center justify-center">
                <svg className="w-36 h-36 -rotate-90" viewBox="0 0 100 100">
                  <circle cx="50" cy="50" r="44" fill="none" stroke="#22222c" strokeWidth="8" />
                  <circle
                    cx="50"
                    cy="50"
                    r="44"
                    fill="none"
                    stroke={ringColor}
                    strokeWidth="8"
                    strokeLinecap="round"
                    strokeDasharray={strokeDash}
                    strokeDashoffset={dashOffset}
                    className="transition-all duration-700"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-4xl font-extrabold font-mono text-white">{risk}</span>
                  <span className="text-[10px] uppercase tracking-wider text-zinc-500">out of 100</span>
                </div>
              </div>

              {verdict && (
                <div
                  className={`mt-3 px-3.5 py-1.5 rounded-full text-xs font-mono font-bold inline-flex items-center gap-1.5 border ${
                    verdict === 'BLOCK DEPLOY'
                      ? 'bg-red-500/15 text-red-300 border-red-500/40'
                      : verdict === 'CAUTION'
                        ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                        : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                  }`}
                >
                  {verdict === 'BLOCK DEPLOY' ? (
                    <AlertOctagon className="w-3.5 h-3.5" />
                  ) : verdict === 'CAUTION' ? (
                    <AlertTriangle className="w-3.5 h-3.5" />
                  ) : (
                    <ShieldCheck className="w-3.5 h-3.5" />
                  )}
                  {verdict}
                </div>
              )}

              <p className="text-[11px] text-zinc-400 text-center mt-2.5 leading-relaxed">
                {verdict === 'BLOCK DEPLOY'
                  ? 'High regression risk — fix issues before merging.'
                  : verdict === 'CAUTION'
                    ? 'Moderate overlap — ship via canary & watch metrics.'
                    : verdict === 'GO'
                      ? 'Low risk — matches no past outages.'
                      : '75+ Block • 40–74 Caution • 0–39 Go'}
              </p>
            </div>

            <button
              onClick={() => runScan()}
              disabled={loading}
              className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold text-sm flex items-center justify-center gap-2 transition shadow-lg shadow-blue-600/20"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              {loading ? 'Scanning PR...' : 'Analyse PR Risk'}
            </button>
          </div>
        </div>
      </section>



      {result && (
        <>
          <div className="rounded-xl border border-white/[0.07] bg-white/[0.025] px-4 py-2.5 text-xs text-zinc-400 flex items-center gap-2">
            <Info className="w-3.5 h-3.5 text-blue-400 shrink-0" />
            <span>{result.scan.pipelineDisclaimer}</span>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 animate-slide-up">
            {/* Left */}
            <div className="xl:col-span-7 space-y-5">
              <section className="bento-card rounded-2xl p-5 sm:p-6 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] uppercase tracking-wider text-blue-400 font-semibold">
                    Final Recommendation
                  </span>
                </div>
                <p className="text-sm font-medium text-white leading-relaxed">{result.scan.summary}</p>
                <div className="rounded-xl bg-[#09090C] border border-white/[0.07] p-3.5 text-xs text-zinc-200">
                  {result.scan.finalRecommendation}
                </div>
                <div className="rounded-xl bg-[#09090C] border border-white/[0.07] p-3.5">
                  <div className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold mb-1">
                    What a Normal Code Reviewer Might Miss
                  </div>
                  <p className="text-xs text-zinc-400 leading-relaxed">{result.scan.statelessMiss}</p>
                </div>
              </section>

              {/* Documented Risk Breakdown */}
              <section className="bento-card rounded-2xl p-5 sm:p-6 space-y-4">
                <div className="text-[11px] uppercase tracking-wider text-zinc-300 font-semibold">
                  How This Score Was Calculated (Max 100 pts)
                </div>
                <div className="space-y-3.5">
                  {result.scan.scoreBreakdown.map((item, i) => {
                    const pct = Math.round((item.points / Math.max(1, item.maxPoints)) * 100);
                    return (
                      <div key={i} className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="text-zinc-200 font-medium">{item.criterion}</span>
                          <span className="font-mono font-semibold text-white shrink-0">
                            {item.points} / {item.maxPoints}
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-zinc-800 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${
                              pct >= 75 ? 'bg-red-500' : pct >= 40 ? 'bg-amber-500' : 'bg-emerald-500'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <p className="text-[11px] text-zinc-500">{item.evidence}</p>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Interactive Checklist with Progress Bar */}
              <section className="bento-card rounded-2xl p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] uppercase tracking-wider text-emerald-400 font-semibold">
                    Pre-Deployment Checklist
                  </span>
                  <span className="text-xs font-mono text-zinc-400">
                    {doneChecklist}/{totalChecklist} done ({checklistPct}%)
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-zinc-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                    style={{ width: `${checklistPct}%` }}
                  />
                </div>
                <ul className="space-y-2">
                  {result.scan.checklist.map((entry, idx) => (
                    <li key={idx}>
                      <label className="flex items-start gap-3 text-xs cursor-pointer rounded-xl bg-[#09090C] border border-white/[0.07] p-3 hover:border-white/[0.16] transition">
                        <input
                          type="checkbox"
                          checked={Boolean(checkedItems[idx])}
                          onChange={() => setCheckedItems((prev) => ({ ...prev, [idx]: !prev[idx] }))}
                          className="mt-0.5 accent-emerald-500 w-4 h-4"
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-white/[0.06] text-zinc-300">
                              {entry.category}
                            </span>
                            {entry.priority === 'required' && (
                              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-red-500/15 text-red-300">
                                Required
                              </span>
                            )}
                          </div>
                          <span
                            className={`text-xs font-mono leading-relaxed block ${
                              checkedItems[idx] ? 'line-through text-zinc-500' : 'text-zinc-200'
                            }`}
                          >
                            {entry.item}
                          </span>
                        </div>
                      </label>
                    </li>
                  ))}
                </ul>
              </section>
            </div>

            {/* Right */}
            <div className="xl:col-span-5 space-y-5">
              {result.scan.deadEndWarnings.length > 0 && (
                <section className="rounded-2xl bg-red-500/10 border border-red-500/35 p-5 space-y-2.5">
                  <div className="text-[11px] uppercase tracking-wider font-bold text-red-300 flex items-center gap-1.5">
                    <Ban className="w-4 h-4" /> Dead-End Warnings
                  </div>
                  <ul className="space-y-2">
                    {result.scan.deadEndWarnings.map((w, i) => (
                      <li key={i} className="text-xs text-red-100 leading-relaxed flex items-start gap-2">
                        <span className="text-red-400 font-bold">✕</span>
                        <span>{w}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              <section className="bento-card rounded-2xl p-5 sm:p-6 space-y-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] uppercase tracking-wider text-red-400 font-semibold">
                    Matched Past Incidents
                  </span>
                  <span className="text-[10px] font-mono text-zinc-500">
                    {result.recall.latencyMs}ms recall
                  </span>
                </div>
                {result.scan.matchedRegressions.length === 0 ? (
                  <div className="py-12 text-center text-xs text-zinc-400 space-y-2">
                    <CheckCircle2 className="w-9 h-9 text-emerald-500/60 mx-auto" />
                    <p>Zero matching regressions found. This change looks clear to ship.</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {result.scan.matchedRegressions.map((reg) => (
                      <div key={reg.id} className="rounded-xl bg-[#09090C] border border-red-500/25 p-4 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-red-500/15 text-red-300 border border-red-500/35">
                            {reg.id}
                          </span>
                          <span className="text-xs font-semibold text-white">{reg.title}</span>
                        </div>
                        {reg.historicalFailure && (
                          <p className="text-[11.5px] text-zinc-300">
                            <span className="text-zinc-500 font-semibold">What broke: </span>
                            {reg.historicalFailure}
                          </p>
                        )}
                        {reg.similarPattern && (
                          <p className="text-[11px] font-mono text-amber-300">
                            Similar pattern: {reg.similarPattern}
                          </p>
                        )}
                        <p className="text-[11.5px] text-zinc-400 leading-relaxed">{reg.reason}</p>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
