import { useMemo, useState } from 'react';
import {
  Activity,
  Brain,
  ChevronDown,
  ChevronUp,
  Loader2,
  Network,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  TrendingDown,
  UploadCloud,
} from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { BootstrapData, GraphNode, MemoryRecord } from '../types';

interface MemoryBrainViewProps {
  data: BootstrapData;
  onDataUpdate: (next: Partial<BootstrapData>) => void;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'error') => void;
}

const NODE_COLORS: Record<GraphNode['kind'], string> = {
  service: '#3b82f6',
  incident: '#10b981',
  'root-cause': '#f59e0b',
  fix: '#06b6d4',
  'dead-end': '#ef4444',
  engineer: '#a78bfa',
  entity: '#71717a',
  model: '#8b5cf6',
};

export function MemoryBrainView({ data, onDataUpdate, onNotify }: MemoryBrainViewProps) {
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState<'all' | 'experience' | 'world' | 'observation'>('all');
  const [originFilter, setOriginFilter] = useState<'all' | 'sample' | 'user' | 'hindsight-cloud'>('all');
  const [opFilter, setOpFilter] = useState<'all' | 'retain' | 'recall' | 'reflect'>('all');
  const [search, setSearch] = useState('');
  const [expandedMemId, setExpandedMemId] = useState<string | null>(null);
  const [reflectService, setReflectService] = useState(data.services[0] || 'payments-api');
  const [reflecting, setReflecting] = useState(false);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [showSecondaryNodes, setShowSecondaryNodes] = useState(false);

  const handleReflect = async (svc = reflectService) => {
    setReflecting(true);
    try {
      const resp = await fetch('/api/reflect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ service: svc }),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Reflect failed');
      onDataUpdate(json.snapshot);
      if (json.llm) onDataUpdate({ llm: json.llm });
      onNotify(`Updated Mental Model for ${svc}.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Reflect failed', 'error');
    } finally {
      setReflecting(false);
    }
  };

  const handleRetrySync = async (memId: string) => {
    setRetryingId(memId);
    try {
      const resp = await fetch(`/api/memories/${encodeURIComponent(memId)}/retry-sync`, {
        method: 'POST',
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Retry sync failed');
      onDataUpdate(json.snapshot);
      onNotify('Memory synced to Hindsight Cloud.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Sync retry failed', 'error');
    } finally {
      setRetryingId(null);
    }
  };

  const layout = useMemo(() => {
    const W = 760;
    const H = 390;
    const cx = W / 2;
    const cy = H / 2;
    const pos = new Map<string, { x: number; y: number }>();

    const placeRing = (nodes: GraphNode[], rx: number, ry: number, offset = 0) => {
      nodes.forEach((n, i) => {
        const a = (i / Math.max(1, nodes.length)) * Math.PI * 2 - Math.PI / 2 + offset;
        pos.set(n.id, { x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry });
      });
    };

    placeRing(data.graph.nodes.filter((n) => n.kind === 'model'), 52, 42, 0.4);
    placeRing(data.graph.nodes.filter((n) => n.kind === 'service'), 112, 84, 0);
    placeRing(data.graph.nodes.filter((n) => n.kind === 'incident'), 210, 140, 0.15);
    placeRing(data.graph.nodes.filter((n) => n.kind === 'dead-end'), 292, 162, 0.3);

    if (showSecondaryNodes) {
      placeRing(data.graph.nodes.filter((n) => n.kind === 'engineer'), 340, 174, 0.1);
      placeRing(data.graph.nodes.filter((n) => n.kind === 'fix'), 252, 152, 0.5);
      placeRing(data.graph.nodes.filter((n) => n.kind === 'root-cause'), 320, 118, 0.7);
    }

    const visibleNodes = data.graph.nodes.filter((n) => pos.has(n.id));
    const visibleEdges = data.graph.edges.filter((e) => pos.has(e.source) && pos.has(e.target));
    return { W, H, pos, visibleNodes, visibleEdges };
  }, [data.graph, showSecondaryNodes]);

  const selectedNode: GraphNode | undefined = useMemo(
    () => layout.visibleNodes.find((n) => n.id === selectedNodeId),
    [layout.visibleNodes, selectedNodeId]
  );

  const filteredMemories = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...data.memories]
      .sort((a, b) => (b.dayOffset || 0) - (a.dayOffset || 0))
      .filter((m) => (typeFilter === 'all' ? true : m.type === typeFilter))
      .filter((m) => (originFilter === 'all' ? true : (m.origin || 'sample') === originFilter))
      .filter((m) =>
        !q
          ? true
          : `${m.title} ${m.service} ${m.incidentId || ''} ${m.content} ${m.rootCause || ''} ${(m.tags || []).join(' ')}`
              .toLowerCase()
              .includes(q)
      );
  }, [data.memories, typeFilter, originFilter, search]);

  const filteredOps = useMemo(
    () => data.operations.filter((o) => (opFilter === 'all' ? true : o.op === opFilter)),
    [data.operations, opFilter]
  );

  const mentalModels = data.memories.filter((m) => m.type === 'observation');

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Quick Guide Strip */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-2.5 rounded-xl bg-white/[0.025] border border-white/[0.06] text-[11.5px] text-zinc-400">
        <span className="font-semibold text-zinc-200">Quick Guide:</span>
        <span>
          <strong className="text-violet-400 font-mono">1.</strong> Click any node on the graph to see connections
        </span>
        <span>
          <strong className="text-emerald-400 font-mono">2.</strong> Click <strong className="text-zinc-200">Reflect</strong> to refresh a service playbook
        </span>
        <span>
          <strong className="text-blue-400 font-mono">3.</strong> Search or filter every stored memory below
        </span>
      </div>

      {/* Row 1: Graph + Learning Curve */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <section className="xl:col-span-7 bento-card rounded-2xl p-5 flex flex-col gap-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-white flex items-center gap-2">
                <Network className="w-4.5 h-4.5 text-violet-400" />
                Knowledge Graph
              </h2>
              <p className="text-xs text-zinc-400">
                Click any service, incident, model, or dead-end to explore how they connect.
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              {selectedNodeId && (
                <button
                  onClick={() => setSelectedNodeId(null)}
                  className="px-2.5 py-1.5 rounded-lg bg-white/[0.04] border border-white/[0.08] text-[11px] text-zinc-300 hover:text-white inline-flex items-center gap-1"
                >
                  <RotateCcw className="w-3 h-3" /> Reset
                </button>
              )}
              <button
                onClick={() => setShowSecondaryNodes((v) => !v)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium border transition ${
                  showSecondaryNodes
                    ? 'bg-violet-500/15 text-violet-200 border-violet-500/40'
                    : 'bg-[#09090C] text-zinc-400 border-white/[0.08] hover:text-zinc-100'
                }`}
              >
                {showSecondaryNodes ? 'Less detail' : 'Show fixes & engineers'}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-400">
            {([
              ['service', 'Service'],
              ['incident', 'Incident'],
              ['model', 'Mental Model'],
              ['dead-end', 'Dead End'],
              ...(showSecondaryNodes
                ? [
                    ['root-cause', 'Root Cause'],
                    ['fix', 'Fix'],
                    ['engineer', 'Engineer'],
                  ]
                : []),
            ] as [GraphNode['kind'], string][]).map(([k, label]) => (
              <span key={k} className="inline-flex items-center gap-1.5">
                <i className="w-2.5 h-2.5 rounded-full inline-block" style={{ background: NODE_COLORS[k] }} />
                {label}
              </span>
            ))}
          </div>

          <div className="relative rounded-xl bg-[#09090C] border border-white/[0.07] overflow-hidden flex-1 min-h-[340px]">
            {layout.visibleNodes.length === 0 ? (
              <div className="h-full min-h-[340px] flex items-center justify-center text-xs text-zinc-500 p-6 text-center">
                No memories yet. Resolve an incident in War-Room or click Reset Demo to see the graph.
              </div>
            ) : (
              <svg viewBox={`0 0 ${layout.W} ${layout.H}`} className="w-full h-full">
                {layout.visibleEdges.map((edge, idx) => {
                  const a = layout.pos.get(edge.source)!;
                  const b = layout.pos.get(edge.target)!;
                  const active = selectedNodeId === edge.source || selectedNodeId === edge.target;
                  return (
                    <line
                      key={idx}
                      x1={a.x}
                      y1={a.y}
                      x2={b.x}
                      y2={b.y}
                      stroke={
                        active
                          ? edge.relation === 'avoided'
                            ? '#ef4444'
                            : edge.relation === 'governs'
                              ? '#8b5cf6'
                              : '#3b82f6'
                          : '#262632'
                      }
                      strokeWidth={active ? 2 : 1}
                      strokeOpacity={selectedNodeId && !active ? 0.14 : active ? 0.95 : 0.72}
                      strokeDasharray={edge.relation === 'avoided' ? '4 3' : undefined}
                    />
                  );
                })}

                {layout.visibleNodes.map((node) => {
                  const p = layout.pos.get(node.id)!;
                  const isSelected = selectedNodeId === node.id;
                  const connected =
                    !selectedNodeId ||
                    isSelected ||
                    layout.visibleEdges.some(
                      (e) =>
                        (e.source === selectedNodeId && e.target === node.id) ||
                        (e.target === selectedNodeId && e.source === node.id)
                    );
                  const r = node.kind === 'service' ? 13 : node.kind === 'model' ? 11 : node.kind === 'incident' ? 9 : 6;
                  return (
                    <g
                      key={node.id}
                      transform={`translate(${p.x}, ${p.y})`}
                      onClick={() => setSelectedNodeId(isSelected ? null : node.id)}
                      className="cursor-pointer transition-opacity"
                      style={{ opacity: connected ? 1 : 0.2 }}
                    >
                      {isSelected && <circle r={r + 5} fill="none" stroke="#fff" strokeWidth={1.5} strokeOpacity={0.9} />}
                      <circle r={r} fill={NODE_COLORS[node.kind]} stroke="#09090b" strokeWidth={2} />
                      {(node.kind === 'service' || node.kind === 'incident' || node.kind === 'model') && (
                        <text
                          y={r + 12}
                          textAnchor="middle"
                          fill={node.kind === 'service' ? '#f4f4f5' : '#a1a1aa'}
                          fontSize={node.kind === 'service' ? '9.5' : '8'}
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {node.label}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>
            )}

            {selectedNode && (
              <div className="absolute bottom-3 left-3 right-3 rounded-xl bg-[#0F0F16]/95 border border-white/[0.14] p-3.5 backdrop-blur-md shadow-xl">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ background: NODE_COLORS[selectedNode.kind] }} />
                    <span className="text-xs font-mono font-semibold text-white">{selectedNode.label}</span>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/[0.06] text-zinc-300">
                      {selectedNode.kind}
                    </span>
                  </div>
                  <button
                    onClick={() => setSelectedNodeId(null)}
                    className="text-[11px] text-zinc-400 hover:text-white"
                  >
                    Close
                  </button>
                </div>
                <p className="text-xs text-zinc-300 leading-relaxed line-clamp-3">
                  {String(selectedNode.meta.content || selectedNode.meta.title || `Service node: ${selectedNode.label}`)}
                </p>
                {Boolean(selectedNode.meta.mttrMinutes) && (
                  <div className="mt-1.5 text-[10.5px] font-mono text-zinc-400">
                    MTTR: {String(selectedNode.meta.mttrMinutes)}m
                    {selectedNode.meta.engineer ? ` • Engineer: ${String(selectedNode.meta.engineer)}` : ''}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>

        {/* Learning Curve + Reflect */}
        <section className="xl:col-span-5 bento-card rounded-2xl p-5 flex flex-col gap-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-white flex items-center gap-2">
                <TrendingDown className="w-4.5 h-4.5 text-emerald-400" />
                Learning Curve
              </h2>
              <p className="text-xs text-zinc-400">
                Resolution time (MTTR) and recurrence trend over stored incidents.
              </p>
            </div>
            {data.status.hasSyntheticData && (
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-300 border border-amber-500/25 shrink-0">
                Demo Data
              </span>
            )}
          </div>

          <div className="rounded-xl bg-[#09090C] border border-white/[0.07] p-3 h-56">
            {data.learningCurve.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-zinc-500 text-center px-4">
                No incidents recorded yet. Resolve incidents in War-Room to chart your trend.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data.learningCurve} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1f1f28" />
                  <XAxis dataKey="label" tick={{ fill: '#71717a', fontSize: 10 }} stroke="#2c2c38" />
                  <YAxis tick={{ fill: '#71717a', fontSize: 10 }} stroke="#2c2c38" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#121218',
                      border: '1px solid rgba(255,255,255,0.12)',
                      borderRadius: 12,
                      fontSize: 11,
                      color: '#f4f4f5',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: 10 }} />
                  <Line type="monotone" dataKey="mttr" name="MTTR (min)" stroke="#10b981" strokeWidth={2.5} dot={{ r: 3 }} isAnimationActive={false} />
                  <Line
                    type="monotone"
                    dataKey="accuracy"
                    name="Demo Recall %"
                    stroke="#8b5cf6"
                    strokeWidth={2}
                    connectNulls
                    dot={{ r: 2.5 }}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="recurrenceCount"
                    name="Service Recurrence"
                    stroke="#f59e0b"
                    strokeWidth={1.5}
                    dot={false}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>

          {/* Service Mental Models */}
          <div className="pt-3 border-t border-white/[0.06] space-y-3 flex-1 flex flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-violet-400" />
                Service Playbooks (<code className="font-mono text-violet-300">reflect()</code>)
              </span>
              <div className="flex items-center gap-1.5">
                <select
                  value={reflectService}
                  onChange={(e) => setReflectService(e.target.value)}
                  className="rounded-lg bg-[#09090C] border border-white/[0.09] px-2.5 py-1.5 text-[11px] text-zinc-200 outline-none"
                >
                  {data.services.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                <button
                  onClick={() => handleReflect(reflectService)}
                  disabled={reflecting}
                  className="px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 transition"
                >
                  {reflecting ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
                  Reflect
                </button>
              </div>
            </div>

            <div className="space-y-2.5 max-h-52 overflow-y-auto pr-1">
              {mentalModels.length === 0 ? (
                <p className="text-xs text-zinc-500">Click Reflect to generate a service summary from past incidents.</p>
              ) : (
                mentalModels.map((m) => (
                  <div key={m.id} className="rounded-xl bg-violet-500/[0.07] border border-violet-500/25 p-3.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-violet-200">{m.title}</span>
                    </div>
                    <p className="text-[11.5px] text-zinc-300 leading-relaxed">{m.content}</p>
                    {m.evidenceIds && m.evidenceIds.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-1">
                        {m.evidenceIds.slice(0, 6).map((eid) => (
                          <span key={eid} className="text-[9.5px] font-mono px-1.5 py-0.5 rounded bg-black/30 text-zinc-300 border border-white/[0.08]">
                            {eid}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Row 2: Explorer + Live API Trace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <section className="xl:col-span-7 bento-card rounded-2xl p-5 space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
            <h3 className="text-base font-semibold text-white flex items-center gap-2">
              <Brain className="w-4.5 h-4.5 text-blue-400" />
              Memory Explorer
              <span className="text-xs font-mono text-zinc-500">({filteredMemories.length})</span>
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search memories..."
                  className="rounded-xl bg-[#09090C] border border-white/[0.09] pl-8 pr-3 py-1.5 text-xs text-white outline-none focus:border-blue-500/60 w-48"
                />
              </div>
              <select
                value={originFilter}
                onChange={(e) => setOriginFilter(e.target.value as typeof originFilter)}
                className="rounded-xl bg-[#09090C] border border-white/[0.09] px-2.5 py-1.5 text-xs text-zinc-300 outline-none"
              >
                <option value="all">All sources</option>
                <option value="sample">Demo sample</option>
                <option value="user">Your incidents</option>
                <option value="hindsight-cloud">Hindsight Cloud</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {([
              ['all', 'All types'],
              ['experience', 'Incidents'],
              ['world', 'Architecture Facts'],
              ['observation', 'Mental Models'],
            ] as const).map(([t, label]) => (
              <button
                key={t}
                onClick={() => setTypeFilter(t)}
                className={`px-3 py-1 rounded-full text-[11px] font-medium border transition ${
                  typeFilter === t
                    ? 'bg-blue-500/15 text-blue-200 border-blue-500/40'
                    : 'bg-[#09090C] text-zinc-400 border-white/[0.08] hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
            {filteredMemories.length === 0 ? (
              <div className="py-12 text-center text-xs text-zinc-500">
                No memories match your search or filter.
              </div>
            ) : (
              filteredMemories.map((m: MemoryRecord) => {
                const open = expandedMemId === m.id;
                return (
                  <div
                    key={m.id}
                    className="rounded-xl bg-[#09090C] border border-white/[0.07] hover:border-white/[0.16] transition overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => setExpandedMemId(open ? null : m.id)}
                      className="w-full p-3.5 text-left"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`text-[9.5px] font-mono uppercase px-2 py-0.5 rounded-full border ${
                              m.type === 'observation'
                                ? 'bg-violet-500/15 text-violet-300 border-violet-500/35'
                                : m.type === 'world'
                                  ? 'bg-blue-500/15 text-blue-300 border-blue-500/35'
                                  : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                            }`}
                          >
                            {m.type}
                          </span>
                          <span
                            className={`text-[9.5px] font-mono px-2 py-0.5 rounded-full ${
                              m.origin === 'user'
                                ? 'bg-blue-500/15 text-blue-300'
                                : m.origin === 'hindsight-cloud'
                                  ? 'bg-emerald-500/15 text-emerald-300'
                                  : 'bg-amber-500/10 text-amber-300'
                            }`}
                          >
                            {m.origin === 'user' ? 'Yours' : m.origin === 'hindsight-cloud' ? 'Cloud' : 'Demo'}
                          </span>
                          {m.syncStatus === 'failed' && (
                            <span className="text-[9.5px] font-mono px-2 py-0.5 rounded-full bg-red-500/15 text-red-300">
                              Sync failed
                            </span>
                          )}
                          {m.incidentId && (
                            <span className="text-xs font-mono font-bold text-white">{m.incidentId}</span>
                          )}
                          <span className="text-xs font-medium text-zinc-100">{m.title}</span>
                        </div>
                        <div className="flex items-center gap-2 text-[10.5px] font-mono text-zinc-500">
                          <span>{m.service}</span>
                          <span>D{m.dayOffset}</span>
                          {open ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                        </div>
                      </div>
                      <p className="text-[11.5px] text-zinc-400 line-clamp-1">{m.rootCause || m.content}</p>
                    </button>

                    {open && (
                      <div className="px-3.5 pb-3.5 pt-2.5 border-t border-white/[0.06] space-y-2.5 text-xs">
                        <p className="text-zinc-300 leading-relaxed">{m.content}</p>
                        <div className="text-[10.5px] font-mono text-zinc-500">
                          {new Date(m.timestamp).toLocaleString()} • By: {m.engineer || m.author || 'unknown'}
                          {m.mttrMinutes ? ` • MTTR: ${m.mttrMinutes}m` : ''}
                        </div>
                        {m.verifiedFix && m.verifiedFix.length > 0 && (
                          <div>
                            <span className="text-emerald-400 font-semibold text-[10.5px] uppercase">Verified Fixes</span>
                            <ul className="list-disc list-inside text-zinc-300 mt-1 space-y-0.5 text-[11.5px]">
                              {m.verifiedFix.map((f, i) => (
                                <li key={i}>{f}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {m.deadEnds && m.deadEnds.length > 0 && (
                          <div>
                            <span className="text-red-400 font-semibold text-[10.5px] uppercase">Dead-Ends Avoided</span>
                            <ul className="list-disc list-inside text-red-200 mt-1 space-y-0.5 text-[11.5px]">
                              {m.deadEnds.map((d, i) => (
                                <li key={i}>{d}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {m.syncStatus === 'failed' && data.status.hasApiKey && (
                          <button
                            onClick={() => handleRetrySync(m.id)}
                            disabled={retryingId === m.id}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-semibold"
                          >
                            {retryingId === m.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <UploadCloud className="w-3 h-3" />}
                            Retry Cloud Sync
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Live API Trace with Filter Pills */}
        <section className="xl:col-span-5 bento-card rounded-2xl p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-white flex items-center gap-2">
              <Activity className="w-4.5 h-4.5 text-cyan-400" />
              API Operation Log
            </h3>
            <span className="text-[10.5px] font-mono text-zinc-500">bank: {data.status.bankId}</span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(['all', 'recall', 'retain', 'reflect'] as const).map((op) => (
              <button
                key={op}
                onClick={() => setOpFilter(op)}
                className={`px-2.5 py-1 rounded-full text-[10.5px] font-mono border transition ${
                  opFilter === op
                    ? 'bg-white/[0.1] text-white border-white/[0.2]'
                    : 'bg-[#09090C] text-zinc-400 border-white/[0.08] hover:text-zinc-200'
                }`}
              >
                {op === 'all' ? 'All ops' : `${op}()`}
              </button>
            ))}
          </div>

          <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
            {filteredOps.length === 0 ? (
              <div className="py-12 text-center text-xs text-zinc-500">No operations for this filter yet.</div>
            ) : (
              filteredOps.map((op) => (
                <div key={op.id} className="rounded-xl bg-[#09090C] border border-white/[0.07] p-3 font-mono text-[10px] space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`uppercase font-bold text-[9px] px-2 py-0.5 rounded-full border ${
                          op.op === 'retain'
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                            : op.op === 'reflect'
                              ? 'bg-violet-500/15 text-violet-300 border-violet-500/35'
                              : 'bg-blue-500/15 text-blue-300 border-blue-500/35'
                        }`}
                      >
                        {op.op}()
                      </span>
                      <span className="text-zinc-200">{op.target}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] ${
                          op.status === 'error'
                            ? 'bg-red-500/15 text-red-300'
                            : op.status === 'fallback'
                              ? 'bg-amber-500/15 text-amber-300'
                              : 'bg-white/[0.06] text-zinc-300'
                        }`}
                      >
                        {op.status || 'ok'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-zinc-500">
                      <span>{op.latencyMs}ms</span>
                    </div>
                  </div>
                  <p className="text-[11.5px] font-sans text-zinc-300 leading-snug">{op.summary}</p>
                  <div className="flex items-center justify-between text-[9.5px] text-zinc-500">
                    <span>{new Date(op.timestamp).toLocaleTimeString()}</span>
                    <span>
                      bank: {op.bankId || data.status.bankId}
                      {op.resultCount !== null && op.resultCount !== undefined ? ` • hits: ${op.resultCount}` : ''}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
