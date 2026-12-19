import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { HindsightClient } from '@vectorize-io/hindsight-client';
import { INITIAL_MEMORIES, LEARNING_CURVE_BASELINE, SERVICES } from './seedData.js';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'memory-store.json');

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'of', 'to', 'in', 'for', 'with', 'on', 'at', 'by', 'from',
  'is', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has', 'had', 'do', 'does', 'did',
  'not', 'no', 'this', 'that', 'these', 'those', 'it', 'its', 'as', 'after', 'before', 'when',
  'while', 'into', 'over', 'due', 'alert', 'error', 'warn', 'log', 'logs', 'prod', 'utc',
]);

function hashContent(input = '') {
  return crypto.createHash('sha256').update(String(input).trim().toLowerCase()).digest('hex').slice(0, 20);
}

function tokenize(text = '') {
  return String(text)
    .toLowerCase()
    .replace(/[^a-z0-9_.-]+/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOP_WORDS.has(t));
}

function extractEntities(text = '', serviceHint = '') {
  const lower = String(text).toLowerCase();
  const found = new Set();
  if (serviceHint) found.add(serviceHint.toLowerCase());

  const known = [
    ...SERVICES,
    'pgbouncer', 'postgresql', 'postgres', 'redis', 'bullmq', 'kafka', 'envoy', 'prisma',
    'node-postgres', 'hpa', 'jwks', 'rsa', 'oauth', 'retry', 'jitter', 'oom', '429', '502',
    '401', '500', 'timeout', 'connection-timeout', 'prepared-statement', 'migration', 'index',
    'concurrently', 'lock', 'replica-lag', 'wal', 'rebalance', 'idempotency', 'socket',
    'keep-alive', 'file-descriptor', 'friday', '14:00-utc', '02:30-utc', 'cron', 'pool',
    'connection-pool', 'database_url', 'db_pool_max', 'max_client_conn', 'backoff', 'flushdb',
  ];

  for (const term of known) {
    const plain = term.replace(/-/g, ' ');
    if (lower.includes(term) || lower.includes(plain)) found.add(term);
  }
  if (/14:[0-3]\d/.test(lower) || lower.includes('invoice_sync') || lower.includes('invoice-cron')) {
    found.add('14:00-utc');
    found.add('invoice-cron');
  }
  if (lower.includes('too many clients') || lower.includes('cl_waiting') || lower.includes('db_pool_max') || lower.includes('pool_max')) {
    found.add('pgbouncer');
    found.add('connection-pool');
  }
  if (lower.includes('prepared statement')) found.add('prepared-statement');
  if (lower.includes('access exclusive') || lower.includes('accessexclusivelock') || lower.includes('sharelock')) {
    found.add('lock');
    found.add('migration');
  }
  if (lower.includes('create index') && !lower.includes('concurrently')) {
    found.add('index');
    found.add('migration');
  }
  if (lower.includes('retry') && (lower.includes('fixed') || lower.includes('2000ms') || lower.includes('2s'))) {
    found.add('retry');
    found.add('bullmq');
  }
  if (lower.includes('friday')) found.add('friday');
  if (lower.includes('key rotation') || lower.includes('kid=')) {
    found.add('key-rotation');
    found.add('jwks');
  }
  return Array.from(found);
}

const CONCEPT_GROUPS = [
  ['502', 'bad', 'gateway', 'upstream_reset', 'upstream', 'latency', 'p99', 'p95'],
  ['pgbouncer', 'pool', 'clients', 'cl_waiting', 'connection', 'connection-timeout', 'db_pool_max', 'max_client_conn', 'prisma', 'database_url'],
  ['oom', 'maxmemory', 'redis', 'memory', 'queue', 'depth', 'bullmq', 'retry', 'backoff', '429', 'jitter'],
  ['lock', 'accessexclusivelock', 'sharelock', 'migration', 'index', 'concurrently', 'insert', 'hanging', 'frozen'],
  ['jwks', '401', 'unauthorized', 'signature', 'kid', 'rotation', 'idp', 'cache', 'stampede'],
  ['kafka', 'rebalance', 'poll', 'consumer', 'idempotency', 'duplicate', 'charge'],
  ['replica', 'lag', 'wal', 'stale', 'settlement', 'balance'],
  ['socket', 'keep-alive', 'file-descriptor', 'ulimit', 'hang'],
];

function expandConcepts(tokens) {
  const tokenSet = tokens instanceof Set ? tokens : new Set(tokens);
  const expanded = new Set(tokenSet);
  for (const group of CONCEPT_GROUPS) {
    if (group.some((word) => tokenSet.has(word))) {
      for (const word of group) expanded.add(word);
    }
  }
  return expanded;
}

function cosineOverlap(setA, setB) {
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersect = 0;
  for (const item of setA) {
    if (setB.has(item)) intersect++;
  }
  return intersect / Math.sqrt(setA.size * setB.size);
}

function decorateSampleMemory(mem) {
  return {
    ...mem,
    origin: mem.origin || 'sample',
    syncStatus: mem.syncStatus || 'local-only',
    contentHash: mem.contentHash || hashContent(`${mem.service}|${mem.title}|${mem.content}`),
    isSynthetic: mem.origin ? mem.origin === 'sample' : true,
  };
}

export class MemoryEngine {
  constructor(config = {}) {
    this.config = {
      hindsightBaseUrl: (config.hindsightBaseUrl || process.env.HINDSIGHT_BASE_URL || 'https://api.hindsight.vectorize.io').replace(/\/+$/, ''),
      hindsightApiKey: config.hindsightApiKey || process.env.HINDSIGHT_API_KEY || '',
      bankId: (config.bankId || process.env.HINDSIGHT_BANK_ID || '').trim() || 'dejaops-default',
    };
    this.client = null;
    this.remoteHealthy = null;
    this.remoteError = null;
    this.bankVerified = false;
    this.state = this._loadStore();
    this._initClient();
  }

  _initClient() {
    const hasKey = Boolean(this.config.hindsightApiKey && this.config.hindsightApiKey.trim());
    const isLocalHost = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(this.config.hindsightBaseUrl || '');
    if (hasKey || (isLocalHost && this.config.hindsightBaseUrl)) {
      try {
        this.client = new HindsightClient({
          baseUrl: this.config.hindsightBaseUrl,
          ...(hasKey ? { apiKey: this.config.hindsightApiKey.trim() } : {}),
        });
      } catch (err) {
        this.client = null;
        this.remoteError = err.message;
      }
    } else {
      this.client = null;
    }
    this.bankVerified = false;
  }

  isRemoteConfigured() {
    return Boolean(
      this.client &&
        (this.config.hindsightApiKey?.trim() ||
          /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(this.config.hindsightBaseUrl || ''))
    );
  }

  /**
   * Safely reuse an existing bank or create it if it does not exist yet.
   * NEVER overwrites or deletes existing banks or memories.
   */
  async ensureBank() {
    if (!this.isRemoteConfigured()) return { ok: false, created: false, reason: 'not-configured' };
    if (this.bankVerified) return { ok: true, created: false, bankId: this.config.bankId };
    try {
      await this.client.getBankProfile(this.config.bankId);
      this.bankVerified = true;
      return { ok: true, created: false, bankId: this.config.bankId };
    } catch (err) {
      const status = err?.statusCode;
      if (status === 404 || /not found/i.test(err?.message || '')) {
        try {
          await this.client.createBank(this.config.bankId, {
            name: `DejaOps (${this.config.bankId})`,
            reflectMission:
              'Synthesize SRE institutional memory: recurring root causes, temporal risk windows, verified fixes, and dead-end actions to avoid.',
            retainMission:
              'Extract incident root causes, affected services, timestamps, verified remediation steps, failed approaches (dead-ends), and MTTR.',
            enableObservations: true,
          });
          this.bankVerified = true;
          return { ok: true, created: true, bankId: this.config.bankId };
        } catch (createErr) {
          this.remoteError = createErr?.message || String(createErr);
          return { ok: false, created: false, error: this.remoteError };
        }
      }
      // Some cloud gateways allow recall/retain even if profile endpoint is restricted
      this.remoteError = err?.message || String(err);
      return { ok: false, created: false, error: this.remoteError };
    }
  }

  getStatus() {
    const mode = this.isRemoteConfigured() && this.remoteHealthy === true
      ? /^https?:\/\/(localhost|127\.0\.0\.1)/i.test(this.config.hindsightBaseUrl)
        ? 'hindsight-local'
        : 'hindsight-cloud'
      : 'local-mirror';

    const memories = this.state.memories;
    const sampleCount = memories.filter((m) => (m.origin || 'sample') === 'sample').length;
    const userCount = memories.filter((m) => m.origin === 'user').length;
    const cloudCount = memories.filter((m) => m.origin === 'hindsight-cloud' || m.syncStatus === 'synced').length;
    const failedSyncCount = memories.filter((m) => m.syncStatus === 'failed').length;

    const experiences = memories.filter((m) => m.type === 'experience');
    const avgMttr = experiences.length
      ? Math.round(experiences.reduce((a, b) => a + (Number(b.mttrMinutes) || 0), 0) / experiences.length)
      : 0;

    return {
      mode,
      hindsightBaseUrl: this.config.hindsightBaseUrl,
      hasApiKey: Boolean(this.config.hindsightApiKey?.trim()),
      bankId: this.config.bankId,
      bankVerified: this.bankVerified,
      remoteHealthy: this.remoteHealthy,
      remoteError: this.remoteError,
      memoryCount: memories.length,
      experienceCount: experiences.length,
      worldCount: memories.filter((m) => m.type === 'world').length,
      observationCount: memories.filter((m) => m.type === 'observation').length,
      sampleCount,
      userCount,
      cloudCount,
      failedSyncCount,
      hasSyntheticData: sampleCount > 0,
      avgMttrMinutes: avgMttr,
      deadEndsBlocked: memories.reduce((acc, m) => acc + (m.deadEnds?.length || 0), 0),
      operationsCount: this.state.operations.length,
      mttrSavedMinutes: this._computeMttrSavedMinutes(experiences),
    };
  }

  _computeMttrSavedMinutes(experiences) {
    // Baseline: first recorded P0/P1 cold-start MTTR or 47m if none exists
    if (experiences.length === 0) return 0;
    const sorted = [...experiences].sort((a, b) => (a.dayOffset || 0) - (b.dayOffset || 0));
    const baseline = Number(sorted[0]?.mttrMinutes) || 47;
    return sorted.slice(1).reduce((sum, e) => sum + Math.max(0, baseline - (Number(e.mttrMinutes) || baseline)), 0);
  }

  updateConfig(nextConfig = {}) {
    if (typeof nextConfig.hindsightBaseUrl === 'string' && nextConfig.hindsightBaseUrl.trim()) {
      this.config.hindsightBaseUrl = nextConfig.hindsightBaseUrl.trim().replace(/\/+$/, '');
    }
    if (typeof nextConfig.hindsightApiKey === 'string') {
      this.config.hindsightApiKey = nextConfig.hindsightApiKey.trim();
    }
    if (typeof nextConfig.bankId === 'string' && nextConfig.bankId.trim()) {
      this.config.bankId = nextConfig.bankId.trim();
    }
    this.remoteHealthy = null;
    this.remoteError = null;
    this._initClient();
    return this.getStatus();
  }

  async testConnection() {
    if (!this.isRemoteConfigured()) {
      return {
        ok: false,
        mode: 'local-mirror',
        bankId: this.config.bankId,
        message: 'HINDSIGHT_API_KEY is not configured. Running on local JSON mirror fallback.',
      };
    }
    const t0 = Date.now();
    try {
      const bankCheck = await this.ensureBank();
      const res = await this.client.recall(this.config.bankId, 'production incident health check', {
        budget: 'low',
        trace: true,
      });
      this.remoteHealthy = true;
      this.remoteError = null;
      const latencyMs = Date.now() - t0;
      const resultCount = Array.isArray(res?.results) ? res.results.length : 0;
      this._logOp('recall', 'health-check', `Bank "${this.config.bankId}" connectivity check`, latencyMs, 'live', 'ok', resultCount, {
        bankId: this.config.bankId,
        bankCreated: Boolean(bankCheck.created),
      });
      return {
        ok: true,
        mode: /^https?:\/\/(localhost|127\.0\.0\.1)/i.test(this.config.hindsightBaseUrl) ? 'hindsight-local' : 'hindsight-cloud',
        bankId: this.config.bankId,
        bankCreated: Boolean(bankCheck.created),
        resultCount,
        latencyMs,
        message: `Connected to Hindsight (${this.config.bankId}) in ${latencyMs}ms (${resultCount} memories recalled).`,
      };
    } catch (err) {
      this.remoteHealthy = false;
      this.remoteError = err?.message || String(err);
      const latencyMs = Date.now() - t0;
      this._logOp('recall', 'health-check', `Failed connectivity check: ${this.remoteError.slice(0, 100)}`, latencyMs, 'live', 'error', 0, {
        bankId: this.config.bankId,
      });
      return {
        ok: false,
        mode: 'local-mirror',
        bankId: this.config.bankId,
        latencyMs,
        message: `Hindsight connection failed: ${this.remoteError}. Using local mirror fallback.`,
      };
    }
  }

  async syncSeedToRemote() {
    if (!this.isRemoteConfigured()) {
      throw new Error('Configure HINDSIGHT_API_KEY (or local Hindsight URL) first.');
    }
    await this.ensureBank();
    let synced = 0;
    let skipped = 0;
    let failed = 0;
    const t0 = Date.now();

    for (const mem of this.state.memories) {
      if (mem.syncStatus === 'synced') {
        skipped++;
        continue;
      }
      try {
        await this.client.retain(
          this.config.bankId,
          `${mem.incidentId ? `[${mem.incidentId}] ` : ''}${mem.title}\n${mem.content}\nVerified Fix: ${(mem.verifiedFix || []).join(' | ')}\nDead Ends to AVOID: ${(mem.deadEnds || []).join(' | ')}`,
          {
            context: `origin:${mem.origin || 'sample'} service:${mem.service} type:${mem.type} severity:${mem.severity || 'INFO'}`,
            timestamp: mem.timestamp,
            documentId: mem.id,
            tags: Array.from(new Set([...(mem.tags || []), `origin:${mem.origin || 'sample'}`, `service:${mem.service}`])),
          }
        );
        mem.syncStatus = 'synced';
        mem.lastSyncError = null;
        synced++;
      } catch (err) {
        mem.syncStatus = 'failed';
        mem.lastSyncError = err?.message || String(err);
        failed++;
      }
    }

    this._persist();
    this.remoteHealthy = failed === 0 || synced > 0;
    const latencyMs = Date.now() - t0;
    this._logOp(
      'retain',
      'bulk-sync',
      `Synced ${synced} memories (${skipped} already synced, ${failed} failed)`,
      latencyMs,
      'live',
      failed > 0 ? 'partial' : 'ok',
      synced,
      { bankId: this.config.bankId, synced, skipped, failed }
    );
    return { ok: failed === 0, synced, skipped, failed, latencyMs, bankId: this.config.bankId };
  }

  async retrySyncMemory(memoryId) {
    if (!this.isRemoteConfigured()) {
      throw new Error('Hindsight Cloud is not configured.');
    }
    const mem = this.state.memories.find((m) => m.id === memoryId);
    if (!mem) throw new Error('Memory record not found.');
    const t0 = Date.now();
    try {
      await this.ensureBank();
      await this.client.retain(
        this.config.bankId,
        `${mem.incidentId ? `[${mem.incidentId}] ` : ''}${mem.title}\n${mem.content}\nVerified Fix: ${(mem.verifiedFix || []).join(' | ')}\nDead Ends to AVOID: ${(mem.deadEnds || []).join(' | ')}`,
        {
          context: `origin:${mem.origin || 'user'} service:${mem.service} type:${mem.type} severity:${mem.severity || 'INFO'}`,
          timestamp: mem.timestamp,
          documentId: mem.id,
          tags: Array.from(new Set([...(mem.tags || []), `origin:${mem.origin || 'user'}`, `service:${mem.service}`])),
        }
      );
      mem.syncStatus = 'synced';
      mem.lastSyncError = null;
      this.remoteHealthy = true;
      this._persist();
      const latencyMs = Date.now() - t0;
      this._logOp('retain', mem.service, `Retry sync succeeded for ${mem.incidentId || mem.id}`, latencyMs, 'live', 'ok', 1, {
        bankId: this.config.bankId,
        memoryId: mem.id,
      });
      return { ok: true, memory: mem, latencyMs };
    } catch (err) {
      mem.syncStatus = 'failed';
      mem.lastSyncError = err?.message || String(err);
      this.remoteHealthy = false;
      this._persist();
      const latencyMs = Date.now() - t0;
      this._logOp('retain', mem.service, `Retry sync failed for ${mem.incidentId || mem.id}: ${mem.lastSyncError}`, latencyMs, 'live', 'error', 0, {
        bankId: this.config.bankId,
        memoryId: mem.id,
      });
      throw err;
    }
  }

  _loadStore() {
    try {
      if (fs.existsSync(STORE_PATH)) {
        const raw = JSON.parse(fs.readFileSync(STORE_PATH, 'utf8'));
        if (Array.isArray(raw.memories)) {
          const sampleIds = new Set(INITIAL_MEMORIES.map((m) => m.id));
          raw.memories = raw.memories.map((m) => {
            const inferredOrigin = m.origin || (sampleIds.has(m.id) ? 'sample' : 'user');
            return {
              ...m,
              origin: inferredOrigin,
              isSynthetic: inferredOrigin === 'sample',
              syncStatus: m.syncStatus || 'local-only',
              contentHash: m.contentHash || hashContent(`${m.service}|${m.title}|${m.content}`),
            };
          });
          raw.operations = Array.isArray(raw.operations)
            ? raw.operations.map((op) => ({
                ...op,
                status: op.status || 'ok',
                resultCount: op.resultCount ?? null,
                bankId: op.bankId || op.payload?.bankId || this.config.bankId,
              }))
            : [];
          return raw;
        }
      }
    } catch {
      // recreate clean store below
    }
    const fresh = this._buildInitialState();
    this._persist(fresh);
    return fresh;
  }

  _buildInitialState(preserveUserMemories = []) {
    const sampleMemories = structuredClone(INITIAL_MEMORIES).map(decorateSampleMemory);
    const merged = [...sampleMemories, ...preserveUserMemories];
    return {
      memories: merged,
      learningCurve: this._buildLearningCurve(merged),
      metrics: {
        mttrSavedMinutes: this._computeMttrSavedMinutes(merged.filter((m) => m.type === 'experience')),
        totalIncidentsResolved: merged.filter((m) => m.type === 'experience').length,
      },
      operations: [
        {
          id: `op-init-${Date.now()}`,
          op: 'retain',
          bankId: this.config.bankId,
          target: this.config.bankId,
          summary: `Loaded ${sampleMemories.length} synthetic NovaPay sample memories locally${preserveUserMemories.length ? ` (preserved ${preserveUserMemories.length} user record(s))` : ''}`,
          latencyMs: 0,
          source: 'local-mirror',
          status: 'ok',
          resultCount: sampleMemories.length,
          timestamp: new Date().toISOString(),
          payload: { bankId: this.config.bankId, synthetic: true, preservedUser: preserveUserMemories.length },
        },
      ],
    };
  }

  _buildLearningCurve(memories = this.state?.memories || []) {
    const experiences = memories
      .filter((m) => m.type === 'experience')
      .sort((a, b) => (a.dayOffset || 0) - (b.dayOffset || 0));

    if (experiences.length === 0) return [];

    const baselineById = new Map(LEARNING_CURVE_BASELINE.map((p) => [p.incident, p]));
    const seenServices = new Map();

    return experiences.map((exp, idx) => {
      const base = baselineById.get(exp.incidentId);
      const priorCount = seenServices.get(exp.service) || 0;
      seenServices.set(exp.service, priorCount + 1);

      const memoriesAvailable = memories.filter((m) => (m.dayOffset || 0) <= (exp.dayOffset || 0)).length;
      return {
        incident: exp.incidentId || exp.id,
        service: exp.service,
        day: exp.dayOffset || 0,
        label: `D${exp.dayOffset || 0}`,
        mttr: Number(exp.mttrMinutes) || 0,
        recurrenceCount: priorCount + 1,
        accuracy: base ? base.accuracy : null,
        memoriesUsed: memoriesAvailable,
        origin: exp.origin || 'sample',
        note: base ? base.note : `${exp.origin === 'user' ? 'User-logged' : 'Sample'}: ${exp.title.slice(0, 46)}`,
        index: idx + 1,
      };
    });
  }

  _persist(nextState = this.state) {
    try {
      if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.writeFileSync(STORE_PATH, JSON.stringify(nextState, null, 2), 'utf8');
    } catch (err) {
      console.error('[MemoryEngine] Failed to persist store:', err.message);
    }
  }

  _logOp(op, target, summary, latencyMs, source, status = 'ok', resultCount = null, payload = {}) {
    const entry = {
      id: `op-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      op,
      bankId: payload.bankId || this.config.bankId,
      target,
      summary,
      latencyMs,
      source,
      status,
      resultCount,
      timestamp: new Date().toISOString(),
      payload,
    };
    this.state.operations.unshift(entry);
    this.state.operations = this.state.operations.slice(0, 80);
    this._persist();
    return entry;
  }

  /**
   * Restores the baseline synthetic NovaPay dataset while preserving any user-created records.
   */
  resetDemo() {
    const userMemories = this.state.memories.filter((m) => m.origin === 'user' || m.origin === 'hindsight-cloud');
    this.state = this._buildInitialState(userMemories);
    this._persist();
    return { snapshot: this.getSnapshot(), preservedUserCount: userMemories.length };
  }

  /**
   * Clears synthetic sample/demo data ONLY.
   * NEVER deletes real Hindsight Cloud bank memories or user-entered records.
   */
  clearDemo({ includeUserRecords = false } = {}) {
    const kept = includeUserRecords
      ? []
      : this.state.memories.filter((m) => m.origin === 'user' || m.origin === 'hindsight-cloud');
    const removedCount = this.state.memories.length - kept.length;
    this.state = {
      memories: kept,
      learningCurve: this._buildLearningCurve(kept),
      metrics: {
        mttrSavedMinutes: this._computeMttrSavedMinutes(kept.filter((m) => m.type === 'experience')),
        totalIncidentsResolved: kept.filter((m) => m.type === 'experience').length,
      },
      operations: [
        {
          id: `op-clear-${Date.now()}`,
          op: 'retain',
          bankId: this.config.bankId,
          target: 'local-mirror',
          summary: `Cleared ${removedCount} local sample record(s). Hindsight Cloud bank "${this.config.bankId}" was untouched.${kept.length ? ` Kept ${kept.length} user record(s).` : ''}`,
          latencyMs: 0,
          source: 'local-mirror',
          status: 'ok',
          resultCount: kept.length,
          timestamp: new Date().toISOString(),
          payload: { bankId: this.config.bankId, clearedSample: removedCount, kept: kept.length, cloudUntouched: true },
        },
      ],
    };
    this._persist();
    return { snapshot: this.getSnapshot(), removedCount, keptCount: kept.length };
  }

  getActiveServices() {
    const custom = this.state.memories.map((m) => m.service).filter(Boolean);
    const hasDemoMemories = this.state.memories.some((m) => (m.origin || 'sample') === 'sample');
    const base = hasDemoMemories ? SERVICES : ['my-app', 'backend-api', 'database'];
    return Array.from(new Set([...(custom.length > 0 && !hasDemoMemories ? custom : base), ...custom]));
  }

  getSnapshot() {
    const curve = this._buildLearningCurve(this.state.memories);
    this.state.learningCurve = curve;
    return {
      status: this.getStatus(),
      memories: this.state.memories,
      learningCurve: curve,
      operations: this.state.operations,
      metrics: {
        mttrSavedMinutes: this.getStatus().mttrSavedMinutes,
        totalIncidentsResolved: this.state.memories.filter((m) => m.type === 'experience').length,
      },
      services: this.getActiveServices(),
      graph: this.buildGraph(),
    };
  }

  /**
   * Hindsight RETAIN — Stores a confirmed incident resolution, avoiding duplicates.
   */
  async retain(memoryInput) {
    const t0 = Date.now();
    const contentHash = hashContent(`${memoryInput.service}|${memoryInput.title}|${memoryInput.rootCause || ''}|${memoryInput.content}`);

    // Prevent duplicate retains
    const existing = this.state.memories.find((m) => m.contentHash === contentHash && m.type === (memoryInput.type || 'experience'));
    if (existing) {
      return {
        record: existing,
        duplicate: true,
        source: existing.syncStatus === 'synced' ? 'live' : 'local-mirror',
        syncStatus: existing.syncStatus,
        latencyMs: Date.now() - t0,
        opLog: this._logOp('retain', existing.service, `Skipped duplicate retain for ${existing.incidentId || existing.id}`, Date.now() - t0, 'local-mirror', 'skipped', 0, {
          bankId: this.config.bankId,
          memoryId: existing.id,
        }),
      };
    }

    const entities =
      memoryInput.entities?.length > 0
        ? memoryInput.entities
        : extractEntities(`${memoryInput.title} ${memoryInput.content} ${memoryInput.symptoms || ''} ${memoryInput.rootCause || ''}`, memoryInput.service);

    const maxDay = this.state.memories.reduce((m, x) => Math.max(m, x.dayOffset || 0), 84);
    const expCount = this.state.memories.filter((m) => m.type === 'experience').length;
    const nextNum = 2083 + expCount;

    const record = {
      id: `mem-${memoryInput.type?.[0] || 'e'}-${crypto.randomBytes(3).toString('hex')}`,
      type: memoryInput.type || 'experience',
      origin: memoryInput.origin || 'user',
      isSynthetic: false,
      incidentId: memoryInput.incidentId || (memoryInput.type === 'observation' ? undefined : `INC-${nextNum}`),
      dayOffset: memoryInput.dayOffset ?? maxDay + 2,
      timestamp: memoryInput.timestamp || new Date().toISOString(),
      service: memoryInput.service || 'payments-api',
      severity: memoryInput.severity || (memoryInput.type === 'observation' ? 'MODEL' : 'P1'),
      environment: memoryInput.environment || 'production',
      title: memoryInput.title,
      symptoms: memoryInput.symptoms || '',
      content: memoryInput.content,
      rootCause: memoryInput.rootCause || '',
      verification: memoryInput.verification || '',
      notes: memoryInput.notes || '',
      verifiedFix: Array.isArray(memoryInput.verifiedFix)
        ? memoryInput.verifiedFix.map((s) => String(s).trim()).filter(Boolean)
        : memoryInput.verifiedFix
          ? String(memoryInput.verifiedFix).split('\n').map((s) => s.trim()).filter(Boolean)
          : [],
      deadEnds: Array.isArray(memoryInput.deadEnds)
        ? memoryInput.deadEnds.map((s) => String(s).trim()).filter(Boolean)
        : memoryInput.deadEnds
          ? String(memoryInput.deadEnds).split('\n').map((s) => s.trim()).filter(Boolean)
          : [],
      entities,
      tags: memoryInput.tags || [String(memoryInput.severity || 'experience').toLowerCase(), 'confirmed-resolution'],
      mttrMinutes: Number(memoryInput.mttrMinutes) || 8,
      engineer: memoryInput.engineer || 'On-Call SRE',
      temporalWindow: memoryInput.temporalWindow || 'Captured live via DejaOps War-Room',
      contentHash,
      syncStatus: 'local-only',
      lastSyncError: null,
    };

    let source = 'local-mirror';
    let opStatus = 'ok';
    let remoteResult = null;
    if (this.isRemoteConfigured()) {
      try {
        await this.ensureBank();
        remoteResult = await this.client.retain(
          this.config.bankId,
          `${record.incidentId ? `[${record.incidentId}] ` : ''}${record.title}\nService: ${record.service} | Severity: ${record.severity} | MTTR: ${record.mttrMinutes}m | Engineer: ${record.engineer}\nRoot Cause: ${record.rootCause}\nVerified Fix: ${record.verifiedFix.join(' | ')}\nVerification: ${record.verification || 'Confirmed resolved'}\nDead Ends to AVOID: ${record.deadEnds.join(' | ')}\nTime Window: ${record.temporalWindow}\nNotes: ${record.notes || 'none'}`,
          {
            context: `origin:user service:${record.service} severity:${record.severity} type:${record.type}`,
            timestamp: record.timestamp,
            documentId: record.id,
            tags: Array.from(new Set([...record.tags, `service:${record.service}`, 'origin:user'])),
          }
        );
        source = 'live';
        record.syncStatus = 'synced';
        this.remoteHealthy = true;
        this.remoteError = null;
      } catch (err) {
        record.syncStatus = 'failed';
        record.lastSyncError = err?.message || String(err);
        opStatus = 'fallback';
        this.remoteHealthy = false;
        this.remoteError = record.lastSyncError;
      }
    }

    this.state.memories.push(record);
    this.state.learningCurve = this._buildLearningCurve(this.state.memories);

    const latencyMs = Date.now() - t0;
    const opLog = this._logOp(
      'retain',
      record.service,
      record.syncStatus === 'synced'
        ? `Retained ${record.incidentId || record.type} to Hindsight Cloud + local mirror`
        : record.syncStatus === 'failed'
          ? `Saved locally only (${record.incidentId || record.type}) — cloud sync failed: ${record.lastSyncError}`
          : `Retained ${record.incidentId || record.type} to local mirror (no cloud key configured)`,
      latencyMs,
      source,
      opStatus,
      1,
      {
        bankId: this.config.bankId,
        memoryId: record.id,
        type: record.type,
        syncStatus: record.syncStatus,
        entities: record.entities,
        deadEndsCount: record.deadEnds.length,
        remoteAck: Boolean(remoteResult),
      }
    );

    return { record, duplicate: false, opLog, source, syncStatus: record.syncStatus, latencyMs };
  }

  /**
   * Hindsight RECALL — Calls real Hindsight Cloud when configured (with `trace: true` & `includeEntities: true`)
   * plus clearly labeled local approximation scores for the 4 TEMPR perspectives.
   */
  async recall(query, { serviceHint = '', maxDayOffset = null, limit = 6, timestamp = '', typeFilter = '', originFilter = '' } = {}) {
    const t0 = Date.now();
    let pool =
      typeof maxDayOffset === 'number' && maxDayOffset >= 0
        ? this.state.memories.filter((m) => (m.dayOffset || 0) <= maxDayOffset)
        : [...this.state.memories];

    if (typeFilter && typeFilter !== 'all') pool = pool.filter((m) => m.type === typeFilter);
    if (originFilter && originFilter !== 'all') pool = pool.filter((m) => (m.origin || 'sample') === originFilter);

    const queryTokens = tokenize(`${query} ${serviceHint}`);
    const querySet = new Set(queryTokens);
    const queryConcepts = expandConcepts(querySet);
    const queryEntities = new Set(extractEntities(`${query} ${timestamp}`, serviceHint));

    const scored = pool.map((mem) => {
      const text = `${mem.title} ${mem.symptoms || ''} ${mem.content} ${mem.rootCause || ''} ${(mem.deadEnds || []).join(' ')} ${(mem.tags || []).join(' ')} ${mem.service || ''}`;
      const docTokens = tokenize(text);
      const docSet = new Set(docTokens);
      const docConcepts = expandConcepts(docSet);
      const memEntities = new Set((mem.entities || []).map((e) => e.toLowerCase()));

      // Local approximation of 4 TEMPR perspectives
      const semantic = Math.min(1, cosineOverlap(queryConcepts, docConcepts) * 1.15);

      let kwHits = 0;
      for (const t of querySet) {
        if (docSet.has(t)) kwHits += t.length > 5 ? 1.3 : 1.0;
      }
      const keyword = Math.min(1, kwHits / Math.max(4, Math.min(10, querySet.size * 0.7)));

      let entHits = 0;
      for (const e of queryEntities) {
        if (memEntities.has(e)) entHits += e === serviceHint?.toLowerCase() ? 1.5 : 1.0;
      }
      const entity = Math.min(1, entHits / Math.max(2.5, Math.min(5, queryEntities.size * 0.85)));

      let temporal = 0.12;
      const lowerQ = `${query} ${timestamp}`.toLowerCase();
      const lowerM = `${mem.temporalWindow || ''} ${mem.content}`.toLowerCase();
      if (lowerQ.includes('friday') && lowerM.includes('friday')) temporal += 0.45;
      if ((lowerQ.includes('14:') || lowerQ.includes('invoice_sync')) && (lowerM.includes('14:00') || lowerM.includes('invoice_sync'))) temporal += 0.45;
      if ((lowerQ.includes('02:3') || lowerQ.includes('key rotation')) && (lowerM.includes('02:30') || lowerM.includes('key rotation'))) temporal += 0.55;
      if (lowerQ.includes('deploy') && lowerM.includes('deploy')) temporal += 0.25;
      temporal = Math.min(1, temporal);

      const modelBoost = mem.type === 'observation' && mem.service === serviceHint ? 0.08 : 0;
      const score = Math.min(0.99, semantic * 0.32 + keyword * 0.24 + entity * 0.30 + temporal * 0.14 + modelBoost);

      const matchReasons = [];
      if (mem.service === serviceHint) matchReasons.push(`same service (${serviceHint})`);
      const sharedEnts = [...queryEntities].filter((e) => memEntities.has(e) && e !== serviceHint?.toLowerCase());
      if (sharedEnts.length) matchReasons.push(`shared entities: ${sharedEnts.slice(0, 3).join(', ')}`);
      if (temporal >= 0.45 && mem.temporalWindow) matchReasons.push(`time window match (${mem.temporalWindow})`);
      if (matchReasons.length === 0) matchReasons.push('keyword/conceptual overlap');

      return {
        ...mem,
        score: Number(score.toFixed(3)),
        matchReason: matchReasons.join(' • '),
        tempr: {
          semantic: Number(semantic.toFixed(2)),
          keyword: Number(keyword.toFixed(2)),
          entity: Number(entity.toFixed(2)),
          temporal: Number(temporal.toFixed(2)),
          isLocalApproximation: true,
        },
      };
    });

    scored.sort((a, b) => b.score - a.score);
    const localResults = scored.filter((r) => r.score >= 0.2 || !query.trim()).slice(0, limit);

    let source = 'local-mirror';
    let opStatus = 'ok';
    let remoteHits = [];
    let nativeTrace = null;
    let nativeEntities = null;

    if (this.isRemoteConfigured() && maxDayOffset === null) {
      try {
        const res = await this.client.recall(this.config.bankId, query, {
          budget: 'mid',
          trace: true,
          includeEntities: true,
        });
        if (res?.results) {
          remoteHits = res.results.slice(0, limit).map((hit) => ({
            id: hit.id,
            text: hit.text,
            type: hit.type || 'experience',
            entities: hit.entities || [],
            context: hit.context || '',
            occurredStart: hit.occurred_start || hit.mentioned_at || null,
            tags: hit.tags || [],
            origin: 'hindsight-cloud',
          }));
          nativeTrace = res.trace || null;
          nativeEntities = res.entities || null;
          source = 'live';
          this.remoteHealthy = true;
          this.remoteError = null;
        }
      } catch (err) {
        this.remoteHealthy = false;
        this.remoteError = err?.message || String(err);
        opStatus = 'fallback';
      }
    }

    const latencyMs = Date.now() - t0;
    const opLog = this._logOp(
      'recall',
      serviceHint || 'all-services',
      `Recalled ${localResults.length}/${pool.length} local${remoteHits.length ? ` + ${remoteHits.length} Hindsight Cloud` : ''}${maxDayOffset !== null ? ` (replay @ Day ${maxDayOffset})` : ''}`,
      latencyMs,
      source,
      opStatus,
      localResults.length + remoteHits.length,
      {
        bankId: this.config.bankId,
        query: query.slice(0, 120),
        poolSize: pool.length,
        hasNativeTrace: Boolean(nativeTrace),
        remoteHitsCount: remoteHits.length,
      }
    );

    return {
      results: localResults,
      remoteHits,
      nativeTrace,
      nativeEntities,
      telemetrySource: nativeTrace ? 'hindsight-native+local' : 'local-approximation',
      poolSize: pool.length,
      totalBankSize: this.state.memories.length,
      source,
      latencyMs,
      opLog,
    };
  }

  /**
   * Hindsight REFLECT — Synthesizes a structured Service Mental Model.
   */
  async reflect(service, llmSynthesizer = null) {
    const t0 = Date.now();
    const related = this.state.memories.filter(
      (m) => m.service === service || (m.entities || []).includes(service)
    );
    const experiences = related.filter((m) => m.type === 'experience');
    const allDeadEnds = Array.from(new Set(experiences.flatMap((e) => e.deadEnds || [])));
    const allFixes = Array.from(new Set(experiences.flatMap((e) => e.verifiedFix || [])));
    const allWindows = Array.from(new Set(experiences.map((e) => e.temporalWindow).filter(Boolean)));
    const recurringRootCauses = Array.from(new Set(experiences.map((e) => e.rootCause).filter(Boolean)));
    const citations = experiences.map((e) => e.incidentId || e.id).filter(Boolean);

    let synthesizedText = '';
    let evidenceFromCloud = [];
    let structured = {
      recurringRootCauses: recurringRootCauses.slice(0, 4),
      riskWindows: allWindows.slice(0, 4),
      commonFailurePatterns: allDeadEnds.slice(0, 4),
      recommendedPlaybooks: allFixes.slice(0, 4),
    };
    let source = 'local-mirror';
    let opStatus = 'ok';

    if (this.isRemoteConfigured()) {
      try {
        await this.ensureBank();
        const res = await this.client.reflect(
          this.config.bankId,
          `Synthesize a concise SRE mental model for service "${service}". Include recurring root causes, temporal risk windows, top verified fixes, and dead-end anti-patterns to avoid.`,
          { budget: 'mid' }
        );
        if (res?.text) {
          synthesizedText = res.text;
          source = 'live';
          this.remoteHealthy = true;
          this.remoteError = null;
          if (Array.isArray(res?.based_on?.memories)) {
            evidenceFromCloud = res.based_on.memories.slice(0, 6).map((m) => m.id || m.text?.slice(0, 40));
          }
        }
      } catch (err) {
        this.remoteHealthy = false;
        this.remoteError = err?.message || String(err);
        opStatus = 'fallback';
      }
    }

    if (!synthesizedText && llmSynthesizer) {
      try {
        const out = await llmSynthesizer(service, experiences);
        if (out?.text) {
          synthesizedText = out.text;
          structured = {
            recurringRootCauses: out.recurringRootCauses?.length ? out.recurringRootCauses : structured.recurringRootCauses,
            riskWindows: out.riskWindows?.length ? out.riskWindows : structured.riskWindows,
            commonFailurePatterns: out.commonFailurePatterns?.length ? out.commonFailurePatterns : structured.commonFailurePatterns,
            recommendedPlaybooks: out.recommendedPlaybooks?.length ? out.recommendedPlaybooks : structured.recommendedPlaybooks,
          };
        }
      } catch {
        // fallback below
      }
    }

    if (!synthesizedText) {
      const avgMttr = experiences.length
        ? Math.round(experiences.reduce((a, b) => a + (Number(b.mttrMinutes) || 15), 0) / experiences.length)
        : 0;
      synthesizedText =
        experiences.length === 0
          ? `No historical incidents recorded for ${service} yet. Confirm resolutions in the War-Room to build institutional memory.`
          : `Synthesized from ${citations.join(', ')} (avg MTTR ${avgMttr} min): primary recurring root cause is "${recurringRootCauses[recurringRootCauses.length - 1] || 'undocumented'}". ${
              allWindows.length ? `Risk windows: ${allWindows.slice(0, 2).join(' | ')}. ` : ''
            }Avoid ${allDeadEnds.length} recorded dead-end(s)${allDeadEnds[0] ? ` (notably: "${allDeadEnds[0]}")` : ''}.`;
    }

    const existingIdx = this.state.memories.findIndex((m) => m.type === 'observation' && m.service === service);
    const maxDay = this.state.memories.reduce((m, x) => Math.max(m, x.dayOffset || 0), 84);
    const model = {
      id: existingIdx >= 0 ? this.state.memories[existingIdx].id : `mem-o-${crypto.randomBytes(3).toString('hex')}`,
      type: 'observation',
      origin: source === 'live' ? 'hindsight-cloud' : experiences.some((e) => e.origin === 'user') ? 'user' : 'sample',
      isSynthetic: source !== 'live' && !experiences.some((e) => e.origin === 'user'),
      syncStatus: source === 'live' ? 'synced' : 'local-only',
      dayOffset: maxDay,
      timestamp: new Date().toISOString(),
      service,
      title: `Mental Model: ${service} Reliability Playbook (${citations.length} incidents)`,
      content: synthesizedText,
      structured,
      evidenceIds: Array.from(new Set([...citations, ...evidenceFromCloud])),
      entities: Array.from(new Set([service, ...experiences.flatMap((e) => e.entities || [])])).slice(0, 12),
      tags: ['mental-model', 'reflect', 'synthesized'],
      author: source === 'live' ? 'Hindsight Cloud reflect()' : 'Local Reflect Synthesis',
      severity: 'MODEL',
    };

    if (existingIdx >= 0) {
      this.state.memories[existingIdx] = model;
    } else {
      this.state.memories.push(model);
    }

    const latencyMs = Date.now() - t0;
    const opLog = this._logOp(
      'reflect',
      service,
      `Updated Mental Model for ${service} (${citations.length} evidence memories)`,
      latencyMs,
      source,
      opStatus,
      citations.length,
      { bankId: this.config.bankId, citations, modelId: model.id }
    );

    return { model, opLog, source, latencyMs };
  }

  /**
   * Builds an interactive entity-incident knowledge graph covering:
   * Services, Incidents, Root Causes, Fixes, Failed Fixes (Dead Ends), Engineers, and Mental Models.
   */
  buildGraph() {
    const nodes = [];
    const edges = [];
    const seen = new Set();

    const addNode = (id, label, kind, meta = {}) => {
      if (seen.has(id)) return;
      seen.add(id);
      nodes.push({ id, label, kind, meta });
    };

    for (const svc of this.getActiveServices()) {
      addNode(`svc:${svc}`, svc, 'service', { service: svc });
    }

    for (const mem of this.state.memories) {
      if (mem.type === 'experience') {
        const nid = `inc:${mem.id}`;
        addNode(nid, mem.incidentId || mem.id, 'incident', {
          memoryId: mem.id,
          title: mem.title,
          severity: mem.severity,
          service: mem.service,
          mttrMinutes: mem.mttrMinutes,
          timestamp: mem.timestamp,
          origin: mem.origin || 'sample',
          syncStatus: mem.syncStatus || 'local-only',
          rootCause: mem.rootCause,
          deadEnds: mem.deadEnds,
          verifiedFix: mem.verifiedFix,
          engineer: mem.engineer,
        });
        edges.push({ source: nid, target: `svc:${mem.service}`, relation: 'affected' });

        if (mem.rootCause) {
          const rcId = `rc:${mem.id}`;
          addNode(rcId, mem.rootCause.slice(0, 26), 'root-cause', {
            title: 'Root Cause',
            content: mem.rootCause,
            service: mem.service,
            incidentId: mem.incidentId,
          });
          edges.push({ source: nid, target: rcId, relation: 'caused-by' });
        }

        if ((mem.verifiedFix || []).length > 0) {
          const fixId = `fix:${mem.id}`;
          addNode(fixId, 'Verified Fix', 'fix', {
            title: `Fix for ${mem.incidentId || mem.id}`,
            content: mem.verifiedFix.join(' • '),
            service: mem.service,
          });
          edges.push({ source: nid, target: fixId, relation: 'fixed-by' });
        }

        if ((mem.deadEnds || []).length > 0) {
          const deId = `de:${mem.id}`;
          addNode(deId, 'Dead End', 'dead-end', {
            memoryId: mem.id,
            title: `Avoided (${mem.incidentId || mem.id})`,
            content: mem.deadEnds.join(' • '),
            service: mem.service,
          });
          edges.push({ source: nid, target: deId, relation: 'avoided' });
        }

        if (mem.engineer) {
          const engId = `eng:${mem.engineer.toLowerCase().replace(/\s+/g, '-')}`;
          addNode(engId, mem.engineer, 'engineer', {
            title: mem.engineer,
            content: `Engineer resolved incident(s) across NovaPay services.`,
          });
          edges.push({ source: engId, target: nid, relation: 'resolved' });
        }

        for (const ent of (mem.entities || []).slice(0, 4)) {
          if (SERVICES.includes(ent)) {
            if (ent !== mem.service) edges.push({ source: nid, target: `svc:${ent}`, relation: 'correlated' });
          } else {
            const eid = `ent:${ent}`;
            addNode(eid, ent, 'entity', { entity: ent });
            edges.push({ source: nid, target: eid, relation: 'tag' });
          }
        }
      } else if (mem.type === 'observation') {
        const mid = `mod:${mem.id}`;
        addNode(mid, `Model`, 'model', {
          memoryId: mem.id,
          title: mem.title,
          service: mem.service,
          content: mem.content,
          origin: mem.origin || 'sample',
        });
        edges.push({ source: mid, target: `svc:${mem.service}`, relation: 'governs' });
      }
    }

    return { nodes, edges };
  }
}
