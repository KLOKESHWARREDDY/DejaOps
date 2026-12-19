import { useState } from 'react';
import {
  Activity,
  AlertOctagon,
  ArrowRight,
  ArrowUpRight,
  Ban,
  Brain,
  CheckCircle2,
  ChevronRight,
  Clock,
  Cpu,
  Database,
  Flame,
  GitPullRequest,
  History,
  Layers,
  Lock,
  Network,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
  Zap,
} from 'lucide-react';
import type { BootstrapData } from '../types';

export type AppView = 'landing' | 'war-room' | 'risk-radar' | 'memory-brain';

interface LandingPageProps {
  data: BootstrapData;
  onNavigate: (view: Exclude<AppView, 'landing'>) => void;
}

type PreviewTab = 'war-room' | 'radar' | 'brain';

export function LandingPage({ data, onNavigate }: LandingPageProps) {
  const [previewTab, setPreviewTab] = useState<PreviewTab>('war-room');
  const hindsightLive = data.status.mode !== 'local-mirror';
  const grokLive = data.llm.configured && data.llm.healthy !== false;

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100 flex flex-col selection:bg-blue-500/30">
      {/* Floating Glass Navbar */}
      <header className="sticky top-0 z-40 border-b border-white/[0.06] glass-nav">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-500 to-violet-600 flex items-center justify-center shadow-lg shadow-blue-500/20">
              <Brain className="w-4.5 h-4.5 text-white" />
            </div>
            <span className="text-[15px] font-bold tracking-tight text-white">DejaOps</span>
          </div>

          <nav className="hidden md:flex items-center gap-1 rounded-full bg-white/[0.03] border border-white/[0.07] p-1 text-xs font-medium text-zinc-400">
            <a href="#features" className="px-3 py-1 rounded-full hover:text-white hover:bg-white/[0.06] transition">
              Platform
            </a>
            <a href="#how-it-works" className="px-3 py-1 rounded-full hover:text-white hover:bg-white/[0.06] transition">
              Architecture
            </a>
            <a href="#demo-flow" className="px-3 py-1 rounded-full hover:text-white hover:bg-white/[0.06] transition">
              60s Demo
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <button
              onClick={() => onNavigate('risk-radar')}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-300 hover:text-white hover:bg-white/[0.05] transition"
            >
              Scan a PR
            </button>
            <button
              onClick={() => onNavigate('war-room')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white text-zinc-950 hover:bg-zinc-200 text-xs font-semibold transition shadow-sm"
            >
              Open Console
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Split Hero with Interactive Product Preview */}
        <section className="saas-hero-bg border-b border-white/[0.06]">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-14 pb-16 sm:pt-20 sm:pb-24">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-8 items-center">
              {/* Left Copy */}
              <div className="lg:col-span-6 space-y-6">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/10 border border-blue-500/25 text-[11px] font-medium text-blue-200">
                  <Sparkles className="w-3.5 h-3.5 text-blue-400" />
                  <span>Incident &amp; Release Guardian</span>
                </div>

                <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-white leading-[1.08]">
                  Stop solving the same outage twice.
                </h1>

                <p className="text-base text-zinc-400 leading-relaxed max-w-xl">
                  DejaOps gives your engineering team persistent institutional memory. It recalls
                  past root causes, blocks failed fixes during live incidents, and flags risky
                  pull requests <span className="text-zinc-200 font-medium">before</span> they ship.
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    onClick={() => onNavigate('war-room')}
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold transition shadow-lg shadow-blue-600/20"
                  >
                    <Flame className="w-4 h-4" />
                    Launch War-Room
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => onNavigate('risk-radar')}
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.1] text-zinc-100 text-sm font-semibold transition"
                  >
                    <ShieldAlert className="w-4 h-4 text-amber-400" />
                    Pre-Flight Radar
                  </button>
                </div>

                {/* Trust / Live Workspace Facts */}
                <div className="pt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-zinc-400">
                  <div className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                    <span>
                      <strong className="text-zinc-200 font-mono">{data.status.memoryCount}</strong> memories loaded
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Ban className="w-3.5 h-3.5 text-red-400" />
                    <span>
                      <strong className="text-zinc-200 font-mono">{data.status.deadEndsBlocked}</strong> dead-ends tracked
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Database className="w-3.5 h-3.5 text-violet-400" />
                    <span>
                      Bank: <code className="text-zinc-200 font-mono">{data.status.bankId}</code>
                    </span>
                  </div>
                </div>
              </div>

              {/* Right Interactive Window Mockup */}
              <div className="lg:col-span-6">
                <div className="rounded-2xl border border-white/[0.1] bg-[#0D0D12] shadow-2xl shadow-black/60 overflow-hidden">
                  {/* Window Chrome */}
                  <div className="px-4 py-2.5 border-b border-white/[0.07] bg-[#121218] flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-zinc-700" />
                      <span className="w-2.5 h-2.5 rounded-full bg-zinc-700" />
                      <span className="w-2.5 h-2.5 rounded-full bg-zinc-700" />
                    </div>
                    <div className="flex items-center gap-1 rounded-lg bg-[#09090B] border border-white/[0.06] p-0.5 text-[11px]">
                      {([
                        ['war-room', 'War-Room'],
                        ['radar', 'PR Radar'],
                        ['brain', 'Memory'],
                      ] as [PreviewTab, string][]).map(([id, label]) => (
                        <button
                          key={id}
                          onClick={() => setPreviewTab(id)}
                          className={`px-2.5 py-1 rounded-md font-medium transition ${
                            previewTab === id
                              ? 'bg-white/[0.1] text-white'
                              : 'text-zinc-500 hover:text-zinc-300'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <span className="hidden sm:inline-block text-[9px] font-mono text-zinc-500">
                      PREVIEW
                    </span>
                  </div>

                  {/* Interactive Preview Body */}
                  <div className="p-4 sm:p-5 space-y-3 min-h-[300px]">
                    {previewTab === 'war-room' && (
                      <>
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="inline-flex items-center gap-1.5 font-mono text-red-300">
                            <span className="w-2 h-2 rounded-full bg-red-500" />
                            P0 • payments-api 502 Storm
                          </span>
                          <span className="font-mono text-zinc-500">Fri 14:14 UTC</span>
                        </div>

                        <div className="grid grid-cols-2 gap-2.5">
                          <div className="rounded-xl bg-[#13131A] border border-white/[0.06] p-3 space-y-1.5">
                            <div className="text-[9px] uppercase font-mono text-zinc-500">
                              Stateless AI
                            </div>
                            <div className="text-xl font-bold font-mono text-zinc-400">~49m</div>
                            <p className="text-[11px] text-zinc-500 leading-snug">
                              Suggests rolling-restarting all pods (repeats past outage).
                            </p>
                          </div>
                          <div className="rounded-xl bg-blue-500/[0.07] border border-blue-500/30 p-3 space-y-1.5">
                            <div className="text-[9px] uppercase font-mono text-blue-300">
                              DejaOps + Hindsight
                            </div>
                            <div className="text-xl font-bold font-mono text-emerald-400">~10m</div>
                            <p className="text-[11px] text-zinc-300 leading-snug">
                              Recalls INC-2011, INC-2041 &amp; INC-2064 with 94% confidence.
                            </p>
                          </div>
                        </div>

                        <div className="rounded-xl bg-red-500/10 border border-red-500/30 px-3 py-2.5 text-[11px] text-red-200 flex items-start gap-2">
                          <Ban className="w-3.5 h-3.5 text-red-400 shrink-0 mt-0.5" />
                          <span>
                            <strong>Dead-End Blocked:</strong> Rolling pod restarts jumped 502 rate
                            from 18% → 74% (+22m wasted).
                          </span>
                        </div>

                        <div className="rounded-xl bg-[#13131A] border border-white/[0.06] p-3 space-y-1 font-mono text-[10.5px] text-zinc-300">
                          <div className="flex items-center gap-2 text-emerald-400">
                            <CheckCircle2 className="w-3 h-3" /> Cap DB_POOL_MAX ≤ floor(220 / maxReplicas)
                          </div>
                          <div className="flex items-center gap-2 text-emerald-400">
                            <CheckCircle2 className="w-3 h-3" /> Throttle invoice_sync batch concurrency
                          </div>
                        </div>
                      </>
                    )}

                    {previewTab === 'radar' && (
                      <>
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-[10px] font-mono text-zinc-500">PR #1084 • payments-api</div>
                            <div className="text-xs font-semibold text-white truncate">
                              Increase DB_POOL_MAX to 25 for holiday peak
                            </div>
                          </div>
                          <span className="shrink-0 inline-flex items-center gap-1 text-[10px] font-mono font-bold px-2 py-1 rounded-full bg-red-500/15 text-red-300 border border-red-500/35">
                            <AlertOctagon className="w-3 h-3" /> 88 BLOCK
                          </span>
                        </div>

                        <div className="rounded-xl bg-[#09090B] border border-white/[0.06] p-3 font-mono text-[10.5px] space-y-0.5">
                          <div className="text-red-300/90">-  DB_POOL_MAX: &quot;8&quot;</div>
                          <div className="text-emerald-300/90">+  DB_POOL_MAX: &quot;25&quot;</div>
                          <div className="text-zinc-500">   HPA_MAX_REPLICAS: &quot;26&quot;</div>
                          <div className="text-red-300/90">-  DATABASE_URL: &quot;...?pgbouncer=true&quot;</div>
                          <div className="text-emerald-300/90">+  DATABASE_URL: &quot;.../ledger&quot;</div>
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-[11px]">
                          <div className="rounded-lg bg-[#13131A] border border-white/[0.06] p-2.5">
                            <div className="text-[9px] font-mono uppercase text-zinc-500">Matched</div>
                            <div className="font-semibold text-white mt-0.5">3 past outages</div>
                            <div className="text-[10px] text-zinc-400 font-mono">INC-2011 • 2041 • 2064</div>
                          </div>
                          <div className="rounded-lg bg-emerald-500/[0.06] border border-emerald-500/25 p-2.5">
                            <div className="text-[9px] font-mono uppercase text-emerald-400">Safe PR Check</div>
                            <div className="font-semibold text-emerald-300 mt-0.5 flex items-center gap-1">
                              <ShieldCheck className="w-3.5 h-3.5" /> PR #1102 → GO (2)
                            </div>
                            <div className="text-[10px] text-zinc-400">Receipt copy edit</div>
                          </div>
                        </div>
                      </>
                    )}

                    {previewTab === 'brain' && (
                      <>
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-white flex items-center gap-1.5">
                            <Network className="w-3.5 h-3.5 text-violet-400" />
                            Memory Bank Snapshot
                          </span>
                          <span className="font-mono text-zinc-500">{data.status.memoryCount} nodes</span>
                        </div>

                        <div className="grid grid-cols-3 gap-2 text-center">
                          <div className="rounded-xl bg-[#13131A] border border-white/[0.06] p-3">
                            <div className="text-lg font-bold font-mono text-emerald-400">
                              {data.status.experienceCount}
                            </div>
                            <div className="text-[10px] text-zinc-500">Incidents</div>
                          </div>
                          <div className="rounded-xl bg-[#13131A] border border-white/[0.06] p-3">
                            <div className="text-lg font-bold font-mono text-blue-400">
                              {data.status.worldCount}
                            </div>
                            <div className="text-[10px] text-zinc-500">World Facts</div>
                          </div>
                          <div className="rounded-xl bg-[#13131A] border border-white/[0.06] p-3">
                            <div className="text-lg font-bold font-mono text-violet-400">
                              {data.status.observationCount}
                            </div>
                            <div className="text-[10px] text-zinc-500">Models</div>
                          </div>
                        </div>

                        <div className="rounded-xl bg-violet-500/[0.07] border border-violet-500/25 p-3 space-y-1">
                          <div className="text-[10px] font-mono uppercase text-violet-300 flex items-center gap-1.5">
                            <RefreshCw className="w-3 h-3" /> Mental Model • payments-api
                          </div>
                          <p className="text-[11px] text-zinc-300 leading-relaxed">
                            100% of Friday 14:00 UTC 502 storms trace to PgBouncer connection slot
                            starvation, never CPU. Keep pod pool × maxReplicas below 260.
                          </p>
                        </div>

                        <div className="flex items-center justify-between text-[10px] font-mono text-zinc-500 pt-1">
                          <span>Operations logged: {data.status.operationsCount}</span>
                          <span className="text-blue-400">Recharts + Interactive SVG</span>
                        </div>
                      </>
                    )}

                    <button
                      onClick={() =>
                        onNavigate(
                          previewTab === 'radar'
                            ? 'risk-radar'
                            : previewTab === 'brain'
                              ? 'memory-brain'
                              : 'war-room'
                        )
                      }
                      className="w-full py-2 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-[11px] font-medium text-zinc-200 flex items-center justify-center gap-1.5 transition"
                    >
                      Try this live in DejaOps
                      <ArrowUpRight className="w-3.5 h-3.5 text-zinc-400" />
                    </button>
                  </div>
                </div>
                <p className="text-[10px] text-zinc-500 font-mono text-center mt-2.5">
                  Interactive preview • Synthetic NovaPay fintech dataset
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Subtle Tech Stack Bar */}
        <section className="border-b border-white/[0.05] bg-[#0B0B0F]">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-4 text-[11px] text-zinc-500">
            <span className="uppercase tracking-wider font-semibold text-zinc-600">Capabilities</span>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 font-mono text-zinc-400">
              <span className="inline-flex items-center gap-1.5">
                <Database className="w-3.5 h-3.5 text-violet-400" /> Persistent Incident Memory
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Cpu className="w-3.5 h-3.5 text-blue-400" /> Automated Root-Cause Analysis
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-emerald-400" /> Pre-Deploy Risk Scanning
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-zinc-400" /> Dead-End Blocking
              </span>
            </div>
          </div>
        </section>

        {/* Bento Feature Cards */}
        <section id="features" className="max-w-6xl mx-auto px-4 sm:px-6 py-20 space-y-10">
          <div className="max-w-2xl space-y-2">
            <span className="text-[11px] font-mono uppercase tracking-wider text-blue-400 font-semibold">
              The Platform
            </span>
            <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-white">
              Everything SREs need before and during an outage.
            </h2>
            <p className="text-sm text-zinc-400 leading-relaxed">
              Three focused workspaces connected to one persistent memory bank — built for clarity
              at 3 AM and speed during code review.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <button
              onClick={() => onNavigate('war-room')}
              className="bento-card rounded-2xl p-6 text-left flex flex-col gap-4 group"
            >
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 rounded-xl bg-red-500/12 border border-red-500/25 flex items-center justify-center">
                  <Flame className="w-5 h-5 text-red-400" />
                </div>
                <span className="text-[10px] font-mono text-zinc-500">TAB 01</span>
              </div>
              <div className="space-y-1.5">
                <h3 className="text-lg font-semibold text-white">War-Room</h3>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Side-by-side comparison proving how institutional memory cuts diagnosis time,
                  blocks known dead-ends, and separates confirmed facts from hypotheses.
                </p>
              </div>
              <ul className="space-y-1.5 text-xs text-zinc-400 pt-1">
                <li className="flex items-center gap-2">
                  <History className="w-3.5 h-3.5 text-violet-400" /> Memory Time-Machine slider
                </li>
                <li className="flex items-center gap-2">
                  <Terminal className="w-3.5 h-3.5 text-emerald-400" /> Rollback &amp; verification runbooks
                </li>
                <li className="flex items-center gap-2">
                  <Zap className="w-3.5 h-3.5 text-blue-400" /> 4-way TEMPR recall trace
                </li>
              </ul>
              <span className="mt-auto pt-3 inline-flex items-center gap-1 text-xs font-semibold text-blue-400 group-hover:translate-x-0.5 transition">
                Launch War-Room <ChevronRight className="w-3.5 h-3.5" />
              </span>
            </button>

            <button
              onClick={() => onNavigate('risk-radar')}
              className="bento-card rounded-2xl p-6 text-left flex flex-col gap-4 group"
            >
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 rounded-xl bg-amber-500/12 border border-amber-500/25 flex items-center justify-center">
                  <ShieldAlert className="w-5 h-5 text-amber-400" />
                </div>
                <span className="text-[10px] font-mono text-zinc-500">TAB 02</span>
              </div>
              <div className="space-y-1.5">
                <h3 className="text-lg font-semibold text-white">Pre-Flight Radar</h3>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Paste any git diff to check whether it repeats a past production incident — scored
                  transparently from 0–100 with an actionable pre-deploy checklist.
                </p>
              </div>
              <ul className="space-y-1.5 text-xs text-zinc-400 pt-1">
                <li className="flex items-center gap-2">
                  <AlertOctagon className="w-3.5 h-3.5 text-red-400" /> BLOCK / CAUTION / GO verdicts
                </li>
                <li className="flex items-center gap-2">
                  <GitPullRequest className="w-3.5 h-3.5 text-amber-400" /> Documented scoring rubric
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> Interactive deploy checklist
                </li>
              </ul>
              <span className="mt-auto pt-3 inline-flex items-center gap-1 text-xs font-semibold text-amber-400 group-hover:translate-x-0.5 transition">
                Launch Pre-Flight Radar <ChevronRight className="w-3.5 h-3.5" />
              </span>
            </button>

            <button
              onClick={() => onNavigate('memory-brain')}
              className="bento-card rounded-2xl p-6 text-left flex flex-col gap-4 group"
            >
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 rounded-xl bg-violet-500/12 border border-violet-500/25 flex items-center justify-center">
                  <Brain className="w-5 h-5 text-violet-400" />
                </div>
                <span className="text-[10px] font-mono text-zinc-500">TAB 03</span>
              </div>
              <div className="space-y-1.5">
                <h3 className="text-lg font-semibold text-white">Memory Brain</h3>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Watch institutional knowledge compound visually with an interactive entity graph,
                  MTTR learning curve, live <code className="font-mono text-zinc-200">reflect()</code>, and API audit log.
                </p>
              </div>
              <ul className="space-y-1.5 text-xs text-zinc-400 pt-1">
                <li className="flex items-center gap-2">
                  <Network className="w-3.5 h-3.5 text-blue-400" /> Clickable entity-incident graph
                </li>
                <li className="flex items-center gap-2">
                  <Activity className="w-3.5 h-3.5 text-emerald-400" /> Recharts MTTR &amp; recurrence curve
                </li>
                <li className="flex items-center gap-2">
                  <RefreshCw className="w-3.5 h-3.5 text-violet-400" /> Explorer + real-time API trace
                </li>
              </ul>
              <span className="mt-auto pt-3 inline-flex items-center gap-1 text-xs font-semibold text-violet-400 group-hover:translate-x-0.5 transition">
                Launch Memory Brain <ChevronRight className="w-3.5 h-3.5" />
              </span>
            </button>
          </div>
        </section>

        {/* Closed-Loop Architecture */}
        <section id="how-it-works" className="border-y border-white/[0.06] bg-[#0C0C10]">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-20 space-y-10">
            <div className="max-w-2xl space-y-2">
              <span className="text-[11px] font-mono uppercase tracking-wider text-emerald-400 font-semibold">
                How It Learns
              </span>
              <h2 className="text-3xl font-bold tracking-tight text-white">
                A closed loop that compounds after every incident.
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {[
                { n: '01', title: 'Alert Arrives', desc: 'Logs, stack trace & timestamp enter War-Room.', icon: Flame, tone: 'text-red-400 bg-red-500/10 border-red-500/25' },
                { n: '02', title: 'recall()', desc: 'Hindsight searches semantic, keyword, entity & time.', icon: Database, tone: 'text-blue-400 bg-blue-500/10 border-blue-500/25' },
                { n: '03', title: 'Grok Reasons', desc: 'Cites real memories, flags uncertainty & dead-ends.', icon: Cpu, tone: 'text-violet-400 bg-violet-500/10 border-violet-500/25' },
                { n: '04', title: 'retain()', desc: 'Engineer confirms verified fix before storing.', icon: CheckCircle2, tone: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/25' },
                { n: '05', title: 'reflect()', desc: 'Builds Mental Models that guard future PRs.', icon: RefreshCw, tone: 'text-amber-400 bg-amber-500/10 border-amber-500/25' },
              ].map((s) => {
                const Icon = s.icon;
                return (
                  <div key={s.n} className="bento-card rounded-xl p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className={`w-8 h-8 rounded-lg border flex items-center justify-center ${s.tone}`}>
                        <Icon className="w-4 h-4" />
                      </span>
                      <span className="text-[10px] font-mono text-zinc-600">{s.n}</span>
                    </div>
                    <div>
                      <div className="text-sm font-semibold text-white">{s.title}</div>
                      <p className="text-[11px] text-zinc-400 leading-relaxed mt-1">{s.desc}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* 60-Second Guided Demo Flow */}
        <section id="demo-flow" className="max-w-6xl mx-auto px-4 sm:px-6 py-20 space-y-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-1.5">
              <span className="text-[11px] font-mono uppercase tracking-wider text-amber-400 font-semibold">
                Judge &amp; Reviewer Guide
              </span>
              <h2 className="text-3xl font-bold tracking-tight text-white">
                Experience DejaOps in 60 seconds.
              </h2>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-mono text-zinc-400 px-3 py-1 rounded-full bg-white/[0.03] border border-white/[0.07]">
              <Clock className="w-3.5 h-3.5 text-blue-400" /> 3-step live walkthrough
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              {
                num: 'Step 1',
                title: 'Scrub the Time-Machine',
                body: 'Switch from Day 1 (0 memories, generic 49m advice) to Live Now (pinpoint root cause & blocked dead-ends).',
                cta: 'Open War-Room',
                target: 'war-room' as const,
                accent: 'text-blue-400',
              },
              {
                num: 'Step 2',
                title: 'Catch a Regression PR',
                body: 'Compare PR #1084 (88 BLOCK DEPLOY) against PR #1102 (2 GO) with the documented 100-point risk rubric.',
                cta: 'Open Pre-Flight Radar',
                target: 'risk-radar' as const,
                accent: 'text-amber-400',
              },
              {
                num: 'Step 3',
                title: 'Explore the Memory Brain',
                body: 'Click graph nodes, check the MTTR learning curve, and trigger reflect() to synthesize a service playbook.',
                cta: 'Open Memory Brain',
                target: 'memory-brain' as const,
                accent: 'text-violet-400',
              },
            ].map((item) => (
              <div key={item.num} className="bento-card rounded-2xl p-6 flex flex-col gap-3">
                <span className={`text-[10px] font-mono uppercase tracking-wider font-semibold ${item.accent}`}>
                  {item.num}
                </span>
                <h3 className="text-base font-semibold text-white">{item.title}</h3>
                <p className="text-xs text-zinc-400 leading-relaxed">{item.body}</p>
                <button
                  onClick={() => onNavigate(item.target)}
                  className={`mt-auto pt-2 self-start inline-flex items-center gap-1 text-xs font-semibold ${item.accent} hover:underline`}
                >
                  {item.cta} <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          {/* Final Call-to-Action Banner */}
          <div className="rounded-3xl border border-white/[0.1] bg-gradient-to-br from-blue-600/15 via-[#12121A] to-violet-600/15 p-8 sm:p-10 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
            <div className="space-y-2 max-w-xl">
              <h3 className="text-2xl font-bold tracking-tight text-white">
                Ready to see institutional memory in action?
              </h3>
              <p className="text-sm text-zinc-300 leading-relaxed">
                Jump straight into the live War-Room console or scan a risky pull request against
                NovaPay&apos;s 90-day incident history.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                onClick={() => onNavigate('war-room')}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white text-zinc-950 hover:bg-zinc-200 text-sm font-semibold transition"
              >
                Launch Console
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                onClick={() => onNavigate('memory-brain')}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.12] text-white text-sm font-semibold transition"
              >
                Memory Brain
              </button>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-white/[0.06] bg-[#0B0B0F]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-500">
          <div className="flex items-center gap-2">
            <Brain className="w-4 h-4 text-blue-400" />
            <span className="font-semibold text-zinc-300">DejaOps</span>
            <span className="text-zinc-600">—</span>
            <span>Your Engineering Team&apos;s Memory. Your Next Incident&apos;s Advantage.</span>
          </div>
          <span className="font-mono text-[10px] text-zinc-500">
            {data.status.hasSyntheticData ? 'Synthetic NovaPay Dataset' : 'DejaOps Workspace'}
          </span>
        </div>
      </footer>
    </div>
  );
}
