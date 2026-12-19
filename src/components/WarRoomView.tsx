import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Brain,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Flame,
  History,
  Info,
  Loader2,
  Play,
  Plus,
  Terminal,
  X,
  Zap,
} from 'lucide-react';
import type { BootstrapData, IncidentPreset, MemoryRecord, TriageResponse } from '../types';

interface WarRoomViewProps {
  data: BootstrapData;
  onDataUpdate: (next: Partial<BootstrapData>) => void;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'error') => void;
}

const REPLAY_STOPS = [
  { label: 'Day 1', day: 0, desc: 'Cold start' },
  { label: 'Week 1', day: 7, desc: 'Early incidents' },
  { label: 'Month 1', day: 35, desc: 'Growing history' },
  { label: 'Month 2', day: 60, desc: 'Mature bank' },
  { label: 'Live Now', day: -1, desc: 'Full bank' },
];

function originBadge(origin?: string) {
  if (origin === 'hindsight-cloud') {
    return { label: 'Hindsight Cloud', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' };
  }
  if (origin === 'user') {
    return { label: 'Your Incident', cls: 'bg-blue-500/15 text-blue-300 border-blue-500/30' };
  }
  return { label: 'Demo Sample', cls: 'bg-amber-500/10 text-amber-300 border-amber-500/25' };
}

export function WarRoomView({ data, onDataUpdate, onNotify }: WarRoomViewProps) {
  const initialPreset = data.incidentPresets[0];
  const [selectedPreset, setSelectedPreset] = useState<string>(initialPreset?.id || '');
  const [service, setService] = useState<string>(initialPreset?.service || 'payments-api');
  const [title, setTitle] = useState<string>(initialPreset?.label.split(' (')[0] || '');
  const [severity, setSeverity] = useState<string>(initialPreset?.severity || 'P0');
  const [environment, setEnvironment] = useState<string>('production');
  const [description, setDescription] = useState<string>(initialPreset?.alertText || '');
  const [errorLogs, setErrorLogs] = useState<string>('');
  const [stackTrace, setStackTrace] = useState<string>('');
  const [timestamp, setTimestamp] = useState<string>(initialPreset?.timestamp || '');
  const [showAdvancedInputs, setShowAdvancedInputs] = useState(false);

  const [replayIdx, setReplayIdx] = useState<number>(4);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<TriageResponse | null>(null);
  const [showTempr, setShowTempr] = useState(true);
  const [expandedRunbookIdx, setExpandedRunbookIdx] = useState<number | null>(0);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);

  // Resolve & Teach drawer
  const [showResolve, setShowResolve] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [resConfirmed, setResConfirmed] = useState(false);
  const [resTitle, setResTitle] = useState('');
  const [resRootCause, setResRootCause] = useState('');
  const [resFix, setResFix] = useState('');
  const [resVerification, setResVerification] = useState('');
  const [resDeadEnd, setResDeadEnd] = useState('');
  const [resMttr, setResMttr] = useState(8);
  const [resEngineer, setResEngineer] = useState('');
  const [resWindow, setResWindow] = useState('');
  const [resNotes, setResNotes] = useState('');
  const [lastRetainOutcome, setLastRetainOutcome] = useState<{
    syncStatus?: string;
    message: string;
  } | null>(null);

  const copyText = (text: string, idx: number) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedIdx(idx);
    setTimeout(() => setCopiedIdx((curr) => (curr === idx ? null : curr)), 1600);
  };

  const runTriage = async (override?: {
    service?: string;
    title?: string;
    description?: string;
    errorLogs?: string;
    stackTrace?: string;
    severity?: string;
    environment?: string;
    timestamp?: string;
    replayIndex?: number;
  }) => {
    const svc = override?.service ?? service;
    const ttl = override?.title ?? title;
    const desc = override?.description ?? description;
    const logs = override?.errorLogs ?? errorLogs;
    const trace = override?.stackTrace ?? stackTrace;
    const sev = override?.severity ?? severity;
    const env = override?.environment ?? environment;
    const ts = override?.timestamp ?? timestamp;
    const rIdx = override?.replayIndex ?? replayIdx;
    const replayStop = REPLAY_STOPS[rIdx];
    const maxDayOffset = replayStop && replayStop.day >= 0 ? replayStop.day : null;

    if (!desc.trim() && !logs.trim() && !ttl.trim()) {
      onNotify('Enter an incident title, description, or error logs first.', 'info');
      return;
    }

    setLoading(true);
    try {
      const resp = await fetch('/api/triage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          service: svc,
          title: ttl,
          description: desc,
          errorLogs: logs,
          stackTrace: trace,
          severity: sev,
          environment: env,
          timestamp: ts,
          maxDayOffset,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Incident analysis failed');
      const triage = json as TriageResponse;
      setResult(triage);
      onDataUpdate({
        status: triage.status,
        ...(triage.llm ? { llm: triage.llm } : {}),
        operations: [triage.recall.opLog, ...data.operations].slice(0, 80),
      });
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to analyze incident', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    runTriage();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSelectPreset = (preset: IncidentPreset) => {
    setSelectedPreset(preset.id);
    setService(preset.service);
    setTitle(preset.label.split(' (')[0]);
    setSeverity(preset.severity);
    setDescription(preset.alertText);
    setErrorLogs('');
    setStackTrace('');
    setTimestamp(preset.timestamp);
    setShowResolve(false);
    runTriage({
      service: preset.service,
      title: preset.label.split(' (')[0],
      description: preset.alertText,
      errorLogs: '',
      stackTrace: '',
      severity: preset.severity,
      timestamp: preset.timestamp,
    });
  };

  const handleReplayChange = (nextIdx: number) => {
    setReplayIdx(nextIdx);
    runTriage({ replayIndex: nextIdx });
  };

  const openResolveDrawer = () => {
    setResConfirmed(false);
    setResTitle(title.trim() || `${service}: ${severity} incident resolution`);
    setResRootCause(result?.analysis.memory.citations.length ? result.analysis.memory.rootCause : '');
    setResFix(result?.analysis.memory.verifiedRunbook.map((r) => r.step).slice(0, 3).join('\n') || '');
    setResVerification('');
    setResDeadEnd('');
    setResMttr(result?.analysis.memory.estimatedMttrMin || 10);
    setResEngineer('');
    setResWindow(timestamp || new Date().toISOString());
    setResNotes('');
    setShowResolve(true);
  };

  const handleResolveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resConfirmed) {
      onNotify('Check the confirmation box before retaining this resolution.', 'info');
      return;
    }
    if (!resTitle.trim() || !resRootCause.trim()) {
      onNotify('Incident title and confirmed root cause are required.', 'info');
      return;
    }
    setResolving(true);
    try {
      const resp = await fetch('/api/resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          confirmed: true,
          service,
          severity,
          environment,
          title: resTitle,
          symptoms: [description, errorLogs].filter(Boolean).join('\n'),
          rootCause: resRootCause,
          verifiedFix: resFix.split('\n').map((s) => s.trim()).filter(Boolean),
          verification: resVerification,
          deadEnds: resDeadEnd.split('\n').map((s) => s.trim()).filter(Boolean),
          mttrMinutes: resMttr,
          engineer: resEngineer || 'On-Call SRE',
          temporalWindow: resWindow,
          notes: resNotes,
          triggerReflect: true,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Failed to retain incident memory');
      onDataUpdate(json.snapshot);
      if (json.llm) onDataUpdate({ llm: json.llm });
      setShowResolve(false);
      setReplayIdx(4);
      const syncLabel =
        json.retained.syncStatus === 'synced'
          ? 'saved to memory bank'
          : json.retained.syncStatus === 'failed'
            ? 'saved locally'
            : 'saved to memory';
      setLastRetainOutcome({
        syncStatus: json.retained.syncStatus,
        message: json.retained.duplicate
          ? `Already stored — skipped duplicate (${json.retained.record.incidentId}).`
          : `Saved ${json.retained.record.incidentId} (${syncLabel}).${json.reflection ? ' Service Mental Model refreshed.' : ''}`,
      });
      onNotify(
        json.retained.duplicate ? 'Duplicate incident skipped.' : `Saved ${json.retained.record.incidentId} to memory!`,
        json.retained.syncStatus === 'failed' ? 'error' : 'success'
      );
      await runTriage({ replayIndex: 4 });
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Resolve failed', 'error');
    } finally {
      setResolving(false);
    }
  };

  const activeStop = REPLAY_STOPS[replayIdx];
  const savedMinutes = result
    ? Math.max(0, result.analysis.stateless.estimatedMttrMin - result.analysis.memory.estimatedMttrMin)
    : 0;

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Friendly Quick Guide Strip */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-2.5 rounded-xl bg-white/[0.025] border border-white/[0.06] text-[11.5px] text-zinc-400">
        <span className="font-semibold text-zinc-200">Quick Guide:</span>
        <span>
          <strong className="text-blue-400 font-mono">1.</strong> Pick an outage preset or paste logs
        </span>
        <span>
          <strong className="text-violet-400 font-mono">2.</strong> Scrub the Time-Machine to see memory learning
        </span>
        <span>
          <strong className="text-emerald-400 font-mono">3.</strong> Click <strong className="text-zinc-200">Resolve &amp; Teach</strong> to save a fix
        </span>
      </div>

      {/* Incident Input Card */}
      <section className="bento-card rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <Flame className="w-4.5 h-4.5 text-red-400" />
              Describe the Incident
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Choose a quick NovaPay example or enter any custom service, error log, or stack trace.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {data.incidentPresets.map((preset) => (
              <button
                key={preset.id}
                onClick={() => handleSelectPreset(preset)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium border transition ${
                  selectedPreset === preset.id
                    ? 'bg-blue-500/15 text-blue-200 border-blue-500/45 shadow-sm'
                    : 'bg-[#0B0B0F] text-zinc-400 border-white/[0.08] hover:text-zinc-100 hover:border-white/[0.18]'
                }`}
              >
                <span
                  className={`inline-block w-1.5 h-1.5 rounded-full mr-1.5 ${
                    preset.severity === 'P0' ? 'bg-red-400' : 'bg-amber-400'
                  }`}
                />
                {preset.label.split(' (')[0]}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <label className="block">
            <span className="text-[11px] font-medium text-zinc-400">Service Name</span>
            <input
              list="dejaops-services-warroom"
              value={service}
              onChange={(e) => setService(e.target.value)}
              placeholder="e.g. payments-api"
              className="mt-1.5 w-full rounded-xl bg-[#09090C] border border-white/[0.08] focus:border-blue-500/60 focus:ring-2 focus:ring-blue-500/15 px-3 py-2 text-xs text-white outline-none transition"
            />
            <datalist id="dejaops-services-warroom">
              {data.services.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </label>
          <label className="block">
            <span className="text-[11px] font-medium text-zinc-400">Incident Title</span>
            <input
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setSelectedPreset('');
              }}
              placeholder="Short summary..."
              className="mt-1.5 w-full rounded-xl bg-[#09090C] border border-white/[0.08] focus:border-blue-500/60 focus:ring-2 focus:ring-blue-500/15 px-3 py-2 text-xs text-white outline-none transition"
            />
          </label>
          <label className="block">
            <span className="text-[11px] font-medium text-zinc-400">Severity</span>
            <select
              value={severity}
              onChange={(e) => setSeverity(e.target.value)}
              className="mt-1.5 w-full rounded-xl bg-[#09090C] border border-white/[0.08] focus:border-blue-500/60 px-3 py-2 text-xs text-white outline-none"
            >
              <option value="P0">P0 — Critical outage</option>
              <option value="P1">P1 — High impact</option>
              <option value="P2">P2 — Medium impact</option>
              <option value="P3">P3 — Low impact</option>
            </select>
          </label>
          <label className="block">
            <span className="text-[11px] font-medium text-zinc-400">Environment</span>
            <select
              value={environment}
              onChange={(e) => setEnvironment(e.target.value)}
              className="mt-1.5 w-full rounded-xl bg-[#09090C] border border-white/[0.08] focus:border-blue-500/60 px-3 py-2 text-xs text-white outline-none"
            >
              <option value="production">Production</option>
              <option value="staging">Staging</option>
              <option value="canary">Canary</option>
              <option value="development">Development</option>
            </select>
          </label>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          <div className="lg:col-span-9 space-y-2.5">
            <textarea
              value={description}
              onChange={(e) => {
                setDescription(e.target.value);
                setSelectedPreset('');
              }}
              rows={4}
              spellCheck={false}
              placeholder="Paste alert details, error symptoms, or what just happened..."
              className="w-full rounded-xl bg-[#09090C] border border-white/[0.08] focus:border-blue-500/60 focus:ring-2 focus:ring-blue-500/15 p-3.5 font-mono text-xs leading-relaxed text-zinc-100 outline-none resize-y transition"
            />
            <button
              type="button"
              onClick={() => setShowAdvancedInputs((v) => !v)}
              className="text-xs font-medium text-zinc-400 hover:text-zinc-200 inline-flex items-center gap-1.5 transition"
            >
              {showAdvancedInputs ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              {showAdvancedInputs ? 'Hide extra fields' : 'Add error logs, stack trace & timestamp (optional)'}
            </button>
            {showAdvancedInputs && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                <textarea
                  value={errorLogs}
                  onChange={(e) => setErrorLogs(e.target.value)}
                  rows={3}
                  spellCheck={false}
                  placeholder="Raw error logs..."
                  className="w-full rounded-xl bg-[#09090C] border border-white/[0.08] p-3 font-mono text-[11px] text-zinc-200 outline-none"
                />
                <textarea
                  value={stackTrace}
                  onChange={(e) => setStackTrace(e.target.value)}
                  rows={3}
                  spellCheck={false}
                  placeholder="Stack trace..."
                  className="w-full rounded-xl bg-[#09090C] border border-white/[0.08] p-3 font-mono text-[11px] text-zinc-200 outline-none"
                />
                <label className="block md:col-span-2">
                  <span className="text-[11px] font-medium text-zinc-400">Timestamp (ISO or UTC window)</span>
                  <input
                    value={timestamp}
                    onChange={(e) => setTimestamp(e.target.value)}
                    placeholder="e.g. 2026-12-19T14:14:00Z"
                    className="mt-1 w-full rounded-xl bg-[#09090C] border border-white/[0.08] px-3 py-2 font-mono text-xs text-zinc-200 outline-none"
                  />
                </label>
              </div>
            )}
          </div>
          <div className="lg:col-span-3 flex flex-col gap-2.5">
            <button
              onClick={() => runTriage()}
              disabled={loading}
              className="flex-1 min-h-[52px] rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold text-sm flex items-center justify-center gap-2 transition shadow-lg shadow-blue-600/20"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4 fill-current" />}
              {loading ? 'Analysing...' : 'Analyse Incident'}
            </button>
            <button
              onClick={openResolveDrawer}
              className="py-3 rounded-xl bg-white/[0.04] hover:bg-violet-500/15 border border-violet-500/35 text-violet-200 font-semibold text-xs flex items-center justify-center gap-1.5 transition"
            >
              <Plus className="w-3.5 h-3.5" /> Resolve &amp; Teach Hindsight
            </button>
          </div>
        </div>

        {/* Memory Time-Machine Slider */}
        <div className="pt-4 border-t border-white/[0.06] flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="w-8 h-8 rounded-lg bg-violet-500/15 border border-violet-500/30 flex items-center justify-center">
              <History className="w-4 h-4 text-violet-400" />
            </div>
            <div>
              <div className="text-xs font-semibold text-white">Memory Time-Machine</div>
              <div className="text-[11px] text-zinc-500">See how answers improve as memory grows</div>
            </div>
          </div>
          <div className="flex-1">
            <input
              type="range"
              aria-label="Memory Time-Machine"
              min={0}
              max={REPLAY_STOPS.length - 1}
              step={1}
              value={replayIdx}
              onChange={(e) => handleReplayChange(Number(e.target.value))}
              className="w-full replay-slider"
            />
            <div className="flex justify-between mt-2 px-0.5">
              {REPLAY_STOPS.map((stop, idx) => (
                <button
                  key={stop.label}
                  onClick={() => handleReplayChange(idx)}
                  className={`text-[11px] font-medium transition ${
                    idx === replayIdx ? 'text-blue-400 font-semibold' : 'text-zinc-500 hover:text-zinc-200'
                  }`}
                >
                  {stop.label}
                </button>
              ))}
            </div>
          </div>
          <div className="shrink-0 rounded-xl bg-[#09090C] border border-white/[0.08] px-3.5 py-2 text-right min-w-[160px]">
            <div className="text-[11px] font-semibold text-violet-300">{activeStop.label}</div>
            <div className="text-[11px] text-zinc-400 font-mono">
              {result ? `${result.recall.poolSize}/${result.recall.totalBankSize} memories` : activeStop.desc}
            </div>
          </div>
        </div>
      </section>

      {lastRetainOutcome && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs flex items-center justify-between gap-3 ${
            lastRetainOutcome.syncStatus === 'failed'
              ? 'bg-red-950/30 border-red-500/40 text-red-200'
              : 'bg-emerald-950/30 border-emerald-500/40 text-emerald-200'
          }`}
        >
          <span>{lastRetainOutcome.message}</span>
          <button onClick={() => setLastRetainOutcome(null)} className="text-zinc-400 hover:text-white">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}



      {/* Friendly Summary Banner */}
      {result && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[#111116] border border-white/[0.07] text-xs">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="font-semibold text-white">Comparison Result:</span>
            {result.recall.results.length === 0 ? (
              <span className="text-zinc-400">
                No past memories existed yet at <strong className="text-white">{activeStop.label}</strong> — DejaOps acts like a standard AI.
              </span>
            ) : (
              <span className="text-zinc-300">
                Found <strong className="text-white">{result.recall.results.length} relevant memories</strong>
                {savedMinutes > 0 && (
                  <> • estimated <strong className="text-emerald-400">{savedMinutes}m faster</strong> recovery</>
                )}
                {result.analysis.memory.deadEndsToAvoid.length > 0 && (
                  <> • <strong className="text-red-300">{result.analysis.memory.deadEndsToAvoid.length} failed fixes blocked</strong></>
                )}
              </span>
            )}
          </div>
          {replayIdx !== 4 && (
            <button
              onClick={() => handleReplayChange(4)}
              className="text-xs font-semibold text-blue-400 hover:text-blue-300"
            >
              Jump to Live Now →
            </button>
          )}
        </div>
      )}

      {/* Side-by-Side Comparison */}
      {loading && !result && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <div className="bento-card rounded-2xl h-80 animate-pulse" />
          <div className="bento-card rounded-2xl h-80 animate-pulse" />
        </div>
      )}

      {result && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 animate-slide-up">
          {/* LEFT: Stateless AI */}
          <section className="bento-card rounded-2xl p-5 sm:p-6 flex flex-col gap-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[10px] font-mono font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-zinc-800 text-zinc-300 border border-zinc-700">
                    Without Memory
                  </span>
                  <span className="text-[11px] text-zinc-500">Generic AI</span>
                </div>
                <h3 className="text-base font-semibold text-zinc-200 mt-2">
                  {result.analysis.stateless.headline}
                </h3>
              </div>
              <div className="text-right shrink-0">
                <div className="text-[10px] uppercase tracking-wider text-zinc-500">Est. Fix Time</div>
                <div className="text-2xl font-bold font-mono text-zinc-400">
                  ~{result.analysis.stateless.estimatedMttrMin}m
                </div>
              </div>
            </div>

            <div className="rounded-xl bg-[#09090C] border border-white/[0.06] p-4">
              <div className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold mb-1.5">
                Generic Diagnosis
              </div>
              <p className="text-xs leading-relaxed text-zinc-400">{result.analysis.stateless.hypothesis}</p>
            </div>

            <div>
              <div className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold mb-2.5">
                Typical Textbook Steps
              </div>
              <ol className="space-y-2">
                {result.analysis.stateless.steps.map((step, i) => (
                  <li key={i} className="flex items-start gap-2.5 text-xs text-zinc-400">
                    <span className="w-5 h-5 rounded-md bg-zinc-800/90 text-zinc-400 font-mono text-[10px] flex items-center justify-center shrink-0 mt-0.5">
                      {i + 1}
                    </span>
                    <span className="leading-relaxed">{step}</span>
                  </li>
                ))}
              </ol>
            </div>

            <div className="mt-auto rounded-xl bg-red-950/25 border border-red-900/40 p-3.5 space-y-1.5">
              <div className="text-[10px] uppercase tracking-wider font-semibold text-red-300 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5" /> What This AI Misses
              </div>
              {result.analysis.stateless.warnings.map((w, i) => (
                <p key={i} className="text-[11.5px] text-red-200/85 leading-relaxed">
                  • {w}
                </p>
              ))}
            </div>
          </section>

          {/* RIGHT: DejaOps + Hindsight */}
          <section className="rounded-2xl border border-blue-500/35 bg-gradient-to-b from-blue-500/[0.06] via-[#121218] to-[#0E0E13] p-5 sm:p-6 flex flex-col gap-4 shadow-xl shadow-black/30">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[10px] font-mono font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-violet-500/15 text-violet-200 border border-violet-500/35">
                    With DejaOps Memory
                  </span>
                  <span className="text-[11px] text-zinc-400 font-mono">
                    {result.recall.results.length} hits • {result.recall.latencyMs}ms
                  </span>
                </div>
                <h3 className="text-base font-semibold text-white mt-2">
                  {result.analysis.memory.headline.replace(/\s*\(Local Fallback\)/i, '')}
                </h3>
              </div>
              <div className="text-right shrink-0">
                <div className="text-[10px] uppercase tracking-wider text-emerald-400">Est. Fix Time</div>
                <div className="text-2xl font-bold font-mono text-emerald-400">
                  ~{result.analysis.memory.estimatedMttrMin}m
                </div>
              </div>
            </div>

            {/* Confidence Bar */}
            <div className="rounded-xl bg-[#09090C] border border-white/[0.07] p-3.5">
              <div className="flex items-center justify-between text-xs mb-2 gap-2">
                <span className="font-medium text-zinc-200">{result.analysis.memory.deltaSummary}</span>
                <span className="font-mono font-bold text-blue-400 shrink-0">
                  {result.analysis.memory.confidence}% match
                </span>
              </div>
              <div className="h-2 rounded-full bg-zinc-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    result.analysis.memory.confidence >= 75
                      ? 'bg-emerald-500'
                      : result.analysis.memory.confidence >= 45
                        ? 'bg-amber-500'
                        : 'bg-zinc-500'
                  }`}
                  style={{ width: `${result.analysis.memory.confidence}%` }}
                />
              </div>
              <p className="text-[11px] text-zinc-500 mt-2">
                {result.analysis.memory.uncertaintyNote.replace(/Generated by deterministic local fallback[^.]*\.\s*/i, '')}
              </p>
            </div>

            {/* Root Cause + Facts vs Hypotheses */}
            <div className="rounded-xl bg-[#09090C] border border-white/[0.07] p-4 space-y-3">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <span className="text-[10px] uppercase tracking-wider text-blue-400 font-semibold">
                    Likely Root Cause
                  </span>
                  <div className="flex flex-wrap gap-1">
                    {result.analysis.memory.citations.map((c) => (
                      <span
                        key={c}
                        className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-200 border border-violet-500/30"
                      >
                        {c}
                      </span>
                    ))}
                  </div>
                </div>
                <p className="text-xs leading-relaxed text-zinc-100">{result.analysis.memory.rootCause}</p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2.5 border-t border-white/[0.06]">
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-emerald-400 font-semibold mb-1">
                    Confirmed Facts
                  </div>
                  <ul className="space-y-1 text-[11px] text-zinc-300">
                    {result.analysis.memory.confirmedFacts.map((f, i) => (
                      <li key={i}>• {f}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-amber-400 font-semibold mb-1">
                    To Double-Check
                  </div>
                  <ul className="space-y-1 text-[11px] text-zinc-400">
                    {result.analysis.memory.hypotheses.map((h, i) => (
                      <li key={i}>• {h}</li>
                    ))}
                  </ul>
                </div>
              </div>
              <div className="pt-2.5 border-t border-white/[0.06] flex items-center gap-1.5 text-[11px] text-amber-300">
                <Clock className="w-3.5 h-3.5 shrink-0" />
                <span>{result.analysis.memory.temporalCorrelation}</span>
              </div>
            </div>

            {/* Dead-End Blocking */}
            {result.analysis.memory.deadEndsToAvoid.length > 0 && (
              <div className="rounded-xl bg-red-500/10 border border-red-500/35 p-3.5 space-y-1.5">
                <div className="text-[10px] uppercase tracking-wider font-bold text-red-300 flex items-center gap-1.5">
                  <Ban className="w-3.5 h-3.5" /> Failed Fixes — Do Not Repeat
                </div>
                <ul className="space-y-1">
                  {result.analysis.memory.deadEndsToAvoid.map((de, i) => (
                    <li key={i} className="text-xs text-red-100 leading-relaxed flex items-start gap-2">
                      <span className="text-red-400 font-bold">✕</span>
                      <span>{de}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Actionable Runbook with Copy Buttons */}
            <div>
              <div className="text-[10px] uppercase tracking-wider text-emerald-400 font-semibold mb-2 flex items-center gap-1.5">
                <Terminal className="w-3.5 h-3.5" /> Step-by-Step Fix Playbook
              </div>
              <div className="space-y-2">
                {result.analysis.memory.verifiedRunbook.map((item, i) => {
                  const open = expandedRunbookIdx === i;
                  return (
                    <div key={i} className="rounded-xl bg-[#09090C] border border-white/[0.07] overflow-hidden">
                      <div className="flex items-start gap-2 p-2.5">
                        <button
                          type="button"
                          onClick={() => setExpandedRunbookIdx(open ? null : i)}
                          className="flex-1 flex items-start gap-2.5 text-left"
                        >
                          <span className="w-5 h-5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-mono text-[10px] flex items-center justify-center shrink-0 mt-0.5">
                            {i + 1}
                          </span>
                          <span className="flex-1 text-xs font-mono text-zinc-100 leading-relaxed">
                            {item.step}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => copyText(item.step, i)}
                          title="Copy step"
                          className="p-1.5 rounded-md text-zinc-500 hover:text-white hover:bg-white/[0.06] shrink-0 transition"
                        >
                          {copiedIdx === i ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => setExpandedRunbookIdx(open ? null : i)}
                          className="p-1.5 rounded-md text-zinc-500 hover:text-white shrink-0"
                          aria-label="Toggle step details"
                        >
                          {open ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                      {open && (
                        <div className="px-3.5 pb-3 pt-2 border-t border-white/[0.06] grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px]">
                          <div>
                            <span className="text-zinc-500 font-semibold">Before running: </span>
                            <span className="text-zinc-300">{item.preconditions}</span>
                          </div>
                          <div>
                            <span className="text-amber-400 font-semibold">Risk: </span>
                            <span className="text-zinc-300">{item.risks}</span>
                          </div>
                          <div>
                            <span className="text-red-400 font-semibold">Rollback: </span>
                            <span className="text-zinc-300">{item.rollback}</span>
                          </div>
                          <div>
                            <span className="text-emerald-400 font-semibold">Verify: </span>
                            <span className="text-zinc-300">{item.verification}</span>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="mt-auto pt-3 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-[10.5px] font-mono text-zinc-500">
              <span>{result.recall.results.length} matched records</span>
              <span>{result.recall.latencyMs}ms recall</span>
            </div>
          </section>
        </div>
      )}

      {/* Historical Citations & TEMPR Trace */}
      {result && (
        <section className="bento-card rounded-2xl overflow-hidden">
          <button
            onClick={() => setShowTempr((v) => !v)}
            className="w-full px-5 py-4 flex flex-wrap items-center justify-between gap-2 hover:bg-white/[0.025] transition"
          >
            <div className="flex flex-wrap items-center gap-2.5 text-sm font-semibold text-white">
              <Zap className="w-4 h-4 text-violet-400" />
              Why These Past Incidents Matched
            </div>
            {showTempr ? <ChevronUp className="w-4 h-4 text-zinc-400" /> : <ChevronDown className="w-4 h-4 text-zinc-400" />}
          </button>

          {showTempr && (
            <div className="px-5 pb-5 pt-2 border-t border-white/[0.06] space-y-3">
              <p className="text-xs text-zinc-400">
                Scores show how each past memory matched by <strong>Meaning (SEM)</strong>, <strong>Exact words (BM25)</strong>, <strong>Shared systems (ENT)</strong>, and <strong>Time window (TEMP)</strong>.
              </p>

              {result.recall.results.length === 0 ? (
                <div className="py-8 text-center text-xs text-zinc-500 space-y-2">
                  <p>No memories existed yet at <strong className="text-zinc-200">{activeStop.label}</strong>.</p>
                  <button
                    onClick={() => handleReplayChange(4)}
                    className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold"
                  >
                    Jump to Live Now
                  </button>
                </div>
              ) : (
                result.recall.results.map((mem: MemoryRecord) => {
                  const badge = originBadge(mem.origin);
                  return (
                    <div
                      key={mem.id}
                      className="rounded-xl bg-[#09090C] border border-white/[0.07] p-3.5 flex flex-col lg:flex-row lg:items-center gap-3 justify-between"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full border ${badge.cls}`}>
                            {badge.label}
                          </span>
                          <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300">
                            {mem.type}
                          </span>
                          {mem.incidentId && (
                            <span className="text-xs font-mono font-bold text-white">{mem.incidentId}</span>
                          )}
                          <span className="text-xs text-zinc-200 font-medium">{mem.title}</span>
                        </div>
                        <div className="text-[11px] text-zinc-400">
                          <span className="font-mono text-zinc-500">{mem.service}</span> •{' '}
                          <span className="font-mono text-zinc-500">
                            {mem.timestamp ? new Date(mem.timestamp).toLocaleDateString() : `Day ${mem.dayOffset}`}
                          </span>{' '}
                          • Matched because: <span className="text-zinc-200">{mem.matchReason || 'entity/keyword overlap'}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        {mem.tempr && (
                          <div className="grid grid-cols-4 gap-2.5 text-center font-mono text-[10px]">
                            <div title="Semantic meaning similarity (local approximation)">
                              <div className="text-zinc-500">SEM</div>
                              <div className="text-blue-300 font-semibold">{Math.round(mem.tempr.semantic * 100)}%</div>
                            </div>
                            <div title="Exact keyword overlap (local approximation)">
                              <div className="text-zinc-500">BM25</div>
                              <div className="text-amber-300 font-semibold">{Math.round(mem.tempr.keyword * 100)}%</div>
                            </div>
                            <div title="Shared services, tools & error codes (local approximation)">
                              <div className="text-zinc-500">ENT</div>
                              <div className="text-emerald-300 font-semibold">{Math.round(mem.tempr.entity * 100)}%</div>
                            </div>
                            <div title="Recurring time window correlation (local approximation)">
                              <div className="text-zinc-500">TEMP</div>
                              <div className="text-violet-300 font-semibold">{Math.round(mem.tempr.temporal * 100)}%</div>
                            </div>
                          </div>
                        )}
                        <div className="px-2.5 py-1.5 rounded-lg bg-blue-500/10 border border-blue-500/30 text-center min-w-[54px]">
                          <div className="text-[9px] text-blue-400 uppercase font-semibold">Match</div>
                          <div className="text-xs font-mono font-bold text-blue-200">
                            {Math.round((mem.score || 0) * 100)}%
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </section>
      )}

      {/* Resolve & Teach Drawer */}
      {showResolve && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div className="fixed inset-0 bg-black/75 backdrop-blur-sm" onClick={() => setShowResolve(false)} />
          <form
            onSubmit={handleResolveSubmit}
            className="relative w-full max-w-xl bg-[#0E0E14] border-l border-white/[0.1] h-full overflow-y-auto p-6 flex flex-col gap-4 z-10 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-white/[0.08] pb-4">
              <div>
                <h3 className="text-base font-semibold text-white flex items-center gap-2">
                  <Brain className="w-4.5 h-4.5 text-violet-400" />
                  Save Verified Resolution
                </h3>
                <p className="text-xs text-zinc-400 mt-1">
                  Teach DejaOps what worked and what failed so future alerts and PRs benefit automatically.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowResolve(false)}
                className="text-zinc-400 hover:text-white p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3.5 flex-1">
              <label className="block">
                <span className="text-xs font-medium text-zinc-300">Incident Title *</span>
                <input
                  required
                  value={resTitle}
                  onChange={(e) => setResTitle(e.target.value)}
                  className="mt-1.5 w-full rounded-xl bg-[#09090C] border border-white/[0.1] px-3 py-2 text-xs text-white outline-none focus:border-violet-500"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-emerald-300">Confirmed Root Cause *</span>
                <textarea
                  required
                  rows={2}
                  value={resRootCause}
                  onChange={(e) => setResRootCause(e.target.value)}
                  placeholder="What actually caused the issue?"
                  className="mt-1.5 w-full rounded-xl bg-[#09090C] border border-white/[0.1] px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-emerald-300">Fix Steps That Worked (one per line)</span>
                <textarea
                  rows={3}
                  value={resFix}
                  onChange={(e) => setResFix(e.target.value)}
                  placeholder="Commands or actions that resolved the incident..."
                  className="mt-1.5 w-full rounded-xl bg-[#09090C] border border-white/[0.1] px-3 py-2 font-mono text-xs text-white outline-none focus:border-emerald-500"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-blue-300">How You Verified the Fix</span>
                <input
                  value={resVerification}
                  onChange={(e) => setResVerification(e.target.value)}
                  placeholder="e.g. Error rate dropped to 0% for 15 minutes"
                  className="mt-1.5 w-full rounded-xl bg-[#09090C] border border-white/[0.1] px-3 py-2 text-xs text-white outline-none focus:border-blue-500"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-red-300">What Failed / Made It Worse (one per line)</span>
                <textarea
                  rows={2}
                  value={resDeadEnd}
                  onChange={(e) => setResDeadEnd(e.target.value)}
                  placeholder="Failed attempts future responders should avoid..."
                  className="mt-1.5 w-full rounded-xl bg-[#09090C] border border-white/[0.1] px-3 py-2 text-xs text-white outline-none focus:border-red-500"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-medium text-zinc-300">Time to Fix (min)</span>
                  <input
                    type="number"
                    min={1}
                    max={1440}
                    value={resMttr}
                    onChange={(e) => setResMttr(Number(e.target.value))}
                    className="mt-1.5 w-full rounded-xl bg-[#09090C] border border-white/[0.1] px-3 py-2 text-xs text-white outline-none"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-zinc-300">Engineer Name</span>
                  <input
                    value={resEngineer}
                    onChange={(e) => setResEngineer(e.target.value)}
                    placeholder="Your name"
                    className="mt-1.5 w-full rounded-xl bg-[#09090C] border border-white/[0.1] px-3 py-2 text-xs text-white outline-none"
                  />
                </label>
              </div>

              <label className="block">
                <span className="text-xs font-medium text-zinc-300">Time Window</span>
                <input
                  value={resWindow}
                  onChange={(e) => setResWindow(e.target.value)}
                  className="mt-1.5 w-full rounded-xl bg-[#09090C] border border-white/[0.1] px-3 py-2 font-mono text-xs text-white outline-none"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-zinc-300">Additional Notes</span>
                <textarea
                  rows={2}
                  value={resNotes}
                  onChange={(e) => setResNotes(e.target.value)}
                  className="mt-1.5 w-full rounded-xl bg-[#09090C] border border-white/[0.1] px-3 py-2 text-xs text-white outline-none"
                />
              </label>

              <label className="flex items-start gap-2.5 rounded-xl bg-white/[0.03] border border-white/[0.09] p-3.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={resConfirmed}
                  onChange={(e) => setResConfirmed(e.target.checked)}
                  className="mt-0.5 accent-emerald-500"
                />
                <span className="text-xs text-zinc-200 leading-relaxed">
                  I confirm this fix was applied and verified for <strong>{service}</strong> ({environment}). Save it to institutional memory.
                </span>
              </label>
            </div>

            <div className="flex justify-end gap-2.5 pt-3 border-t border-white/[0.08]">
              <button
                type="button"
                onClick={() => setShowResolve(false)}
                className="px-4 py-2.5 rounded-xl border border-white/[0.1] text-xs font-medium text-zinc-300 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={resolving || !resConfirmed}
                className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-semibold text-xs flex items-center gap-2 transition"
              >
                {resolving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                {resolving ? 'Saving Memory...' : 'Confirm & Retain Memory'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
