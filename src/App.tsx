import { useCallback, useEffect, useState } from 'react';
import {
  Brain,
  CheckCircle2,
  Cpu,
  Database,
  Flame,
  Home,
  Loader2,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCcw,
  ShieldAlert,
  Timer,
  Trash2,
  X,
} from 'lucide-react';
import type { BootstrapData } from './types';
import { ErrorBoundary } from './components/ErrorBoundary';
import { WarRoomView } from './components/WarRoomView';
import { RiskRadarView } from './components/RiskRadarView';
import { MemoryBrainView } from './components/MemoryBrainView';
import { LandingPage, type AppView } from './components/LandingPage';

type Tab = 'war-room' | 'risk-radar' | 'memory-brain';

export default function App() {
  const [data, setData] = useState<BootstrapData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const initialView = (() => {
    const v = new URLSearchParams(window.location.search).get('view');
    if (v === 'war-room' || v === 'risk-radar' || v === 'memory-brain') return v;
    return 'landing';
  })();
  const [view, setView] = useState<AppView>(initialView);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [confirmAction, setConfirmAction] = useState<'clear' | 'reset' | null>(null);
  const [testingConn, setTestingConn] = useState(false);
  const [showStatusModal, setShowStatusModal] = useState(false);
  const [toast, setToast] = useState<{ msg: string; tone: 'success' | 'info' | 'error' } | null>(null);

  const tab: Tab = view === 'landing' ? 'war-room' : view;
  const setTab = (next: Tab) => setView(next);

  const notify = useCallback((msg: string, tone: 'success' | 'info' | 'error' = 'info') => {
    setToast({ msg, tone });
    setTimeout(() => {
      setToast((curr) => (curr?.msg === msg ? null : curr));
    }, 4500);
  }, []);

  const fetchBootstrap = useCallback(async () => {
    try {
      const resp = await fetch('/api/bootstrap');
      if (!resp.ok) throw new Error(`API returned HTTP ${resp.status}`);
      const json = (await resp.json()) as BootstrapData;
      setData(json);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach DejaOps API');
    }
  }, []);

  useEffect(() => {
    fetchBootstrap();
  }, [fetchBootstrap]);

  const handleDataUpdate = useCallback((next: Partial<BootstrapData>) => {
    setData((prev) => (prev ? { ...prev, ...next } : prev));
  }, []);

  const handleResetDemo = async () => {
    setConfirmAction(null);
    setResetting(true);
    try {
      const resp = await fetch('/api/demo/reset', { method: 'POST' });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Reset failed');
      handleDataUpdate(json.snapshot);
      const preserved = json.preservedUserCount
        ? ` Preserved ${json.preservedUserCount} user record(s).`
        : '';
      notify(`Restored NovaPay demo dataset.${preserved}`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Reset failed', 'error');
    } finally {
      setResetting(false);
    }
  };

  const handleClearDemo = async () => {
    setConfirmAction(null);
    setClearing(true);
    try {
      const resp = await fetch('/api/demo/clear', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ includeUserRecords: false }),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Clear failed');
      handleDataUpdate(json.snapshot);
      notify(
        `Cleared ${json.removedCount} sample record(s). Hindsight Cloud bank untouched.${
          json.keptCount ? ` Kept ${json.keptCount} user record(s).` : ''
        }`,
        'info'
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Clear failed', 'error');
    } finally {
      setClearing(false);
    }
  };

  const handleTestConnections = async () => {
    setTestingConn(true);
    try {
      const resp = await fetch('/api/config/test', { method: 'POST' });
      const json = await resp.json();
      if (json.memory && json.llm) {
        handleDataUpdate({ status: json.memory, llm: json.llm });
      }
      const hs = json.hindsight?.ok ? 'Hindsight: live' : 'Hindsight: local fallback';
      const gk = json.grok?.ok ? 'Grok: live' : 'Grok: fallback';
      notify(`${hs} • ${gk}`, json.ok ? 'success' : 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Connection test failed', 'error');
    } finally {
      setTestingConn(false);
    }
  };

  const navItems: { id: Tab; label: string; sub: string; icon: typeof Flame; accent: string }[] = [
    { id: 'war-room', label: 'War-Room', sub: 'Triage live incidents', icon: Flame, accent: 'text-red-400' },
    { id: 'risk-radar', label: 'Pre-Flight Radar', sub: 'Scan PR risk before merge', icon: ShieldAlert, accent: 'text-amber-400' },
    { id: 'memory-brain', label: 'Memory Brain', sub: 'Graph, trends & logs', icon: Brain, accent: 'text-violet-400' },
  ];

  if (!data && !error) {
    return (
      <div className="min-h-screen bg-[#09090B] flex flex-col items-center justify-center gap-3 text-zinc-400">
        <Loader2 className="w-6 h-6 animate-spin text-blue-400" />
        <p className="text-xs font-mono">Loading DejaOps workspace...</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-[#09090B] flex flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="text-sm font-semibold text-red-300">Could not connect to DejaOps API</p>
        <p className="text-xs text-zinc-400 font-mono">{error}</p>
        <button
          onClick={fetchBootstrap}
          className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition"
        >
          Retry Connection
        </button>
      </div>
    );
  }

  const hindsightLive = data.status.mode !== 'local-mirror';
  const grokLive = data.llm.configured && data.llm.healthy !== false;

  if (view === 'landing') {
    return (
      <ErrorBoundary>
        <LandingPage data={data} onNavigate={(next) => setView(next)} />
      </ErrorBoundary>
    );
  }

  const activeNav = navItems.find((n) => n.id === tab);

  return (
    <ErrorBoundary>
      <div className="min-h-screen flex bg-[#09090B] text-zinc-100 selection:bg-blue-500/30">
        {/* Desktop Sidebar */}
        <aside
          className={`hidden lg:flex flex-col shrink-0 sticky top-0 h-screen overflow-y-auto border-r border-white/[0.06] bg-[#0B0B0F] transition-all duration-200 ${
            sidebarOpen ? 'w-64' : 'w-[70px]'
          }`}
        >
          <div className="h-16 px-4 border-b border-white/[0.06] flex items-center justify-between">
            <button
              onClick={() => setView('landing')}
              title="Back to Demo Overview"
              className={`flex items-center gap-2.5 min-w-0 text-left hover:opacity-90 transition ${
                sidebarOpen ? '' : 'mx-auto'
              }`}
            >
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-500 to-violet-600 flex items-center justify-center shrink-0 shadow-md shadow-blue-500/20">
                <Brain className="w-4.5 h-4.5 text-white" />
              </div>
              {sidebarOpen && (
                <div className="min-w-0">
                  <div className="text-[15px] font-bold tracking-tight text-white truncate">DejaOps</div>
                  <div className="text-[10px] text-zinc-500 truncate">Back to Overview</div>
                </div>
              )}
            </button>
          </div>

          <nav className="p-3 space-y-1.5 flex-1">
            {sidebarOpen && (
              <div className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                Workspace
              </div>
            )}
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setTab(item.id)}
                  title={!sidebarOpen ? item.label : undefined}
                  className={`w-full rounded-xl px-3 py-2.5 flex items-center gap-3 text-left transition ${
                    active
                      ? 'bg-white/[0.07] text-white border border-white/[0.12] shadow-sm'
                      : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04] border border-transparent'
                  }`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${active ? item.accent : 'text-zinc-500'}`} />
                  {sidebarOpen && (
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{item.label}</div>
                      <div className="text-[10px] text-zinc-500 truncate">{item.sub}</div>
                    </div>
                  )}
                </button>
              );
            })}

            <div className="pt-3 mt-3 border-t border-white/[0.06]">
              <button
                onClick={() => setView('landing')}
                title={!sidebarOpen ? 'Demo Landing Page' : undefined}
                className="w-full rounded-xl px-3 py-2 flex items-center gap-3 text-left text-zinc-400 hover:text-white hover:bg-white/[0.04] transition"
              >
                <Home className="w-4 h-4 shrink-0 text-zinc-500" />
                {sidebarOpen && <span className="text-xs font-medium">Demo Overview</span>}
              </button>
            </div>
          </nav>

          {/* Spacer to anchor collapse button */}

          <div className="p-2.5 border-t border-white/[0.06]">
            <button
              onClick={() => setSidebarOpen((v) => !v)}
              className="w-full py-1.5 rounded-lg text-zinc-500 hover:text-zinc-200 hover:bg-white/[0.04] flex items-center justify-center transition"
              title={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
            >
              {sidebarOpen ? <PanelLeftClose className="w-4 h-4" /> : <PanelLeftOpen className="w-4 h-4" />}
            </button>
          </div>
        </aside>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div className="fixed inset-0 bg-black/75 backdrop-blur-sm" onClick={() => setMobileMenuOpen(false)} />
            <div className="relative w-72 bg-[#0B0B0F] border-r border-white/[0.08] flex flex-col p-4 z-10">
              <div className="flex items-center justify-between mb-5">
                <button
                  onClick={() => {
                    setView('landing');
                    setMobileMenuOpen(false);
                  }}
                  className="flex items-center gap-2.5 text-left"
                >
                  <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-500 to-violet-600 flex items-center justify-center">
                    <Brain className="w-4 h-4 text-white" />
                  </div>
                  <span className="font-bold text-sm text-white">DejaOps</span>
                </button>
                <button onClick={() => setMobileMenuOpen(false)} className="text-zinc-400 hover:text-white p-1">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <nav className="space-y-1.5 flex-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        setTab(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full rounded-xl px-3 py-2.5 flex items-center gap-3 text-left ${
                        active ? 'bg-white/[0.08] text-white border border-white/[0.12]' : 'text-zinc-400'
                      }`}
                    >
                      <Icon className={`w-4 h-4 ${active ? item.accent : ''}`} />
                      <div>
                        <div className="text-xs font-semibold">{item.label}</div>
                        <div className="text-[10px] text-zinc-500">{item.sub}</div>
                      </div>
                    </button>
                  );
                })}
                <button
                  onClick={() => {
                    setView('landing');
                    setMobileMenuOpen(false);
                  }}
                  className="w-full mt-2 pt-3 border-t border-white/[0.06] rounded-xl px-3 py-2 flex items-center gap-3 text-left text-zinc-400"
                >
                  <Home className="w-4 h-4" />
                  <span className="text-xs font-medium">Demo Overview</span>
                </button>
              </nav>
            </div>
          </div>
        )}

        {/* Main Column */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Glass Top Bar */}
          <header className="sticky top-0 z-30 h-16 border-b border-white/[0.06] glass-nav px-4 sm:px-6 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden p-2 rounded-lg bg-white/[0.04] border border-white/[0.08] text-zinc-200"
                aria-label="Open menu"
              >
                <Menu className="w-4 h-4" />
              </button>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="text-sm sm:text-base font-semibold text-white truncate">
                    {activeNav?.label}
                  </h1>
                  {data.status.hasSyntheticData && (
                    <span className="hidden md:inline-flex items-center text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-300 border border-amber-500/25">
                      NovaPay Demo Data
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-zinc-500 truncate hidden sm:block">
                  {activeNav?.sub}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={() => setConfirmAction('clear')}
                disabled={clearing}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.03] hover:bg-red-500/10 border border-white/[0.08] hover:border-red-500/35 text-xs font-medium text-zinc-300 hover:text-red-200 transition"
                title="Clear sample/demo data only (Hindsight Cloud bank is untouched)"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Start Empty</span>
              </button>
              <button
                onClick={() => setConfirmAction('reset')}
                disabled={resetting}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-medium text-zinc-300 hover:text-white transition"
                title="Restore baseline NovaPay sample dataset (preserves your own incidents)"
              >
                <RotateCcw className={`w-3.5 h-3.5 ${resetting ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">Reset Demo</span>
              </button>
            </div>
          </header>

          {/* Main Workspace */}
          <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
            {/* Refined SaaS KPI Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div className="bento-card rounded-2xl px-4 py-3.5 flex items-center justify-between gap-2" title="Total incidents, architecture facts, and mental models stored">
                <div>
                  <div className="text-[11px] font-medium text-zinc-400">Stored Memories</div>
                  <div className="text-2xl font-bold font-mono text-white mt-0.5">
                    {data.status.memoryCount}
                  </div>
                  <div className="text-[10.5px] text-zinc-500 mt-0.5">
                    {data.status.sampleCount} demo • {data.status.userCount} yours
                  </div>
                </div>
                <div className="w-10 h-10 rounded-xl bg-violet-500/12 border border-violet-500/25 flex items-center justify-center shrink-0">
                  <Brain className="w-5 h-5 text-violet-400" />
                </div>
              </div>

              <div className="bento-card rounded-2xl px-4 py-3.5 flex items-center justify-between gap-2" title="Average resolution time across recorded incidents">
                <div>
                  <div className="text-[11px] font-medium text-zinc-400">Avg Resolution Time</div>
                  <div className="text-2xl font-bold font-mono text-emerald-400 mt-0.5">
                    {data.status.avgMttrMinutes}m
                  </div>
                  <div className="text-[10.5px] text-zinc-500 mt-0.5">
                    {data.status.mttrSavedMinutes}m saved vs Day 1
                  </div>
                </div>
                <div className="w-10 h-10 rounded-xl bg-emerald-500/12 border border-emerald-500/25 flex items-center justify-center shrink-0">
                  <Timer className="w-5 h-5 text-emerald-400" />
                </div>
              </div>

              <div className="bento-card rounded-2xl px-4 py-3.5 flex items-center justify-between gap-2" title="Previously attempted fixes that failed or worsened an incident">
                <div>
                  <div className="text-[11px] font-medium text-zinc-400">Dead-Ends Blocked</div>
                  <div className="text-2xl font-bold font-mono text-red-400 mt-0.5">
                    {data.status.deadEndsBlocked}
                  </div>
                  <div className="text-[10.5px] text-zinc-500 mt-0.5">
                    known bad fixes avoided
                  </div>
                </div>
                <div className="w-10 h-10 rounded-xl bg-red-500/12 border border-red-500/25 flex items-center justify-center shrink-0">
                  <ShieldAlert className="w-5 h-5 text-red-400" />
                </div>
              </div>

              <div className="bento-card rounded-2xl px-4 py-3.5 flex items-center justify-between gap-2" title="Synthesized service playbooks and reliability models">
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-zinc-400">Service Playbooks</div>
                  <div className="text-2xl font-bold font-mono text-blue-400 mt-0.5">
                    {data.status.observationCount}
                  </div>
                  <div className="text-[10.5px] text-zinc-500 mt-0.5 truncate">
                    {data.services.length} services tracked
                  </div>
                </div>
                <div className="w-10 h-10 rounded-xl bg-blue-500/12 border border-blue-500/25 flex items-center justify-center shrink-0">
                  <Database className="w-5 h-5 text-blue-400" />
                </div>
              </div>
            </div>

            {tab === 'war-room' && (
              <WarRoomView data={data} onDataUpdate={handleDataUpdate} onNotify={notify} />
            )}
            {tab === 'risk-radar' && (
              <RiskRadarView data={data} onDataUpdate={handleDataUpdate} onNotify={notify} />
            )}
            {tab === 'memory-brain' && (
              <MemoryBrainView data={data} onDataUpdate={handleDataUpdate} onNotify={notify} />
            )}
          </main>

          <footer className="border-t border-white/[0.06] py-3.5 px-6 text-[11px] text-zinc-500 flex flex-wrap items-center justify-between gap-2">
            <span>DejaOps — Incident &amp; Release Guardian</span>
            <span className="font-mono text-[10px]">
              {data.status.hasSyntheticData
                ? 'Showing synthetic NovaPay demo dataset + your incidents'
                : 'Showing your institutional memories only'}
            </span>
          </footer>
        </div>



        {/* Confirmation Dialog */}
        {confirmAction && (
          <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="rounded-2xl border border-white/[0.1] bg-[#121218] max-w-md w-full p-5 space-y-4 shadow-2xl">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-white">
                    {confirmAction === 'clear' ? 'Start Empty (Clear Demo Data)?' : 'Reset Demo Dataset?'}
                  </h3>
                  <p className="text-xs text-zinc-400 mt-1.5 leading-relaxed">
                    {confirmAction === 'clear'
                      ? `Removes only local synthetic demo records (${data.status.sampleCount}). Your Hindsight Cloud bank "${data.status.bankId}" and your own incidents (${data.status.userCount}) stay completely untouched.`
                      : `Restores the baseline synthetic NovaPay sample dataset locally. Your own incidents (${data.status.userCount}) will be preserved.`}
                  </p>
                </div>
                <button onClick={() => setConfirmAction(null)} className="text-zinc-500 hover:text-white">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  onClick={() => setConfirmAction(null)}
                  className="px-3.5 py-2 rounded-lg border border-white/[0.1] text-xs font-medium text-zinc-300 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  onClick={confirmAction === 'clear' ? handleClearDemo : handleResetDemo}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold text-white ${
                    confirmAction === 'clear'
                      ? 'bg-red-600 hover:bg-red-500'
                      : 'bg-blue-600 hover:bg-blue-500'
                  }`}
                >
                  {confirmAction === 'clear' ? 'Clear Demo Data' : 'Restore Dataset'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Toast */}
        {toast && (
          <div
            role="status"
            className={`fixed bottom-5 right-5 z-50 max-w-sm px-4 py-3 rounded-xl text-xs font-medium shadow-2xl border animate-slide-up backdrop-blur-md ${
              toast.tone === 'success'
                ? 'bg-emerald-950/95 text-emerald-100 border-emerald-500/40'
                : toast.tone === 'error'
                  ? 'bg-red-950/95 text-red-100 border-red-500/40'
                  : 'bg-[#16161E]/95 text-zinc-100 border-white/[0.12]'
            }`}
          >
            {toast.msg}
          </div>
        )}
      </div>
    </ErrorBoundary>
  );
}
