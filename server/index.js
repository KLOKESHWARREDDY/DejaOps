import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { MemoryEngine } from './memoryEngine.js';
import { LLMEngine, PR_RISK_RUBRIC } from './llmEngine.js';
import { INCIDENT_PRESETS, PR_PRESETS, SERVICES } from './seedData.js';

const app = express();
const PORT = Number(process.env.PORT) || 3001;

// ---- Security Headers & Safe Parsing ----
app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});
app.use(cors({ origin: [/^http:\/\/localhost:\d+$/, /^http:\/\/127\.0\.0\.1:\d+$/] }));
app.use(express.json({ limit: '1mb' }));

// ---- Lightweight Rate Limiter for Expensive AI Endpoints ----
const rateBuckets = new Map();
function aiRateLimit({ max = 45, windowMs = 60_000 } = {}) {
  return (req, res, next) => {
    const key = `${req.ip || 'local'}:${req.path}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key) || { count: 0, resetAt: now + windowMs };
    if (now > bucket.resetAt) {
      bucket.count = 0;
      bucket.resetAt = now + windowMs;
    }
    bucket.count += 1;
    rateBuckets.set(key, bucket);
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, max - bucket.count)));
    if (bucket.count > max) {
      const retrySec = Math.ceil((bucket.resetAt - now) / 1000);
      return res.status(429).json({
        ok: false,
        error: `Rate limit exceeded for ${req.path}. Retry in ${retrySec}s.`,
      });
    }
    next();
  };
}

function cleanStr(val, maxLen = 8000) {
  if (val === null || val === undefined) return '';
  return String(val).slice(0, maxLen).trim();
}

const VALID_SEVERITIES = new Set(['P0', 'P1', 'P2', 'P3']);

const memory = new MemoryEngine();
const llm = new LLMEngine();

// ---- Health & Bootstrap ----
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'dejaops-api', uptimeSec: Math.round(process.uptime()) });
});

app.get('/api/bootstrap', (_req, res) => {
  res.json({
    ...memory.getSnapshot(),
    llm: llm.getStatus(),
    rubric: PR_RISK_RUBRIC,
    incidentPresets: INCIDENT_PRESETS,
    prPresets: PR_PRESETS,
    services: SERVICES,
  });
});

app.get('/api/status', (_req, res) => {
  res.json({
    memory: memory.getStatus(),
    llm: llm.getStatus(),
  });
});

// ---- Config & Connectivity Testing ----
app.post('/api/config', async (req, res, next) => {
  try {
    const body = req.body || {};
    const memoryStatus = memory.updateConfig({
      hindsightBaseUrl: body.hindsightBaseUrl,
      hindsightApiKey: body.hindsightApiKey,
      bankId: body.bankId,
    });
    const llmStatus = llm.updateConfig({
      xaiApiKey: body.xaiApiKey,
      xaiModel: body.xaiModel,
      xaiBaseUrl: body.xaiBaseUrl,
    });
    res.json({ ok: true, memory: memoryStatus, llm: llmStatus });
  } catch (err) {
    err.statusCode = 400;
    next(err);
  }
});

app.post('/api/config/test', async (_req, res, next) => {
  try {
    const [hindsightTest, grokTest] = await Promise.all([
      memory.testConnection(),
      llm.testConnection(),
    ]);
    res.json({
      ok: hindsightTest.ok && grokTest.ok,
      hindsight: hindsightTest,
      grok: grokTest,
      memory: memory.getStatus(),
      llm: llm.getStatus(),
    });
  } catch (err) {
    next(err);
  }
});

app.post('/api/config/sync-seed', async (_req, res, next) => {
  try {
    const result = await memory.syncSeedToRemote();
    res.json({ ...result, status: memory.getStatus(), operations: memory.state.operations });
  } catch (err) {
    err.statusCode = 400;
    next(err);
  }
});

app.post('/api/memories/:id/retry-sync', async (req, res, next) => {
  try {
    const result = await memory.retrySyncMemory(cleanStr(req.params.id, 100));
    res.json({ ...result, snapshot: memory.getSnapshot() });
  } catch (err) {
    err.statusCode = 400;
    next(err);
  }
});

// ---- War-Room: Incident Analysis ----
app.post('/api/triage', aiRateLimit({ max: 60 }), async (req, res, next) => {
  try {
    const body = req.body || {};
    const service = cleanStr(body.service || 'payments-api', 80) || 'payments-api';
    const severity = VALID_SEVERITIES.has(String(body.severity || '').toUpperCase())
      ? String(body.severity).toUpperCase()
      : 'P0';
    const environment = cleanStr(body.environment || 'production', 40) || 'production';
    const title = cleanStr(body.title, 240);
    const description = cleanStr(body.description, 4000);
    const errorLogs = cleanStr(body.errorLogs, 8000);
    const stackTrace = cleanStr(body.stackTrace, 8000);
    const timestamp = cleanStr(body.timestamp, 80);
    const alertText = cleanStr(body.alertText, 12000);

    const combinedQuery = [title, description, errorLogs, stackTrace, alertText].filter(Boolean).join('\n');
    if (!combinedQuery.trim()) {
      return res.status(400).json({ ok: false, error: 'Provide an incident description, alert text, or error logs.' });
    }

    const recallDay = typeof body.maxDayOffset === 'number' && Number.isFinite(body.maxDayOffset) ? body.maxDayOffset : null;
    const recallResult = await memory.recall(combinedQuery, {
      serviceHint: service,
      maxDayOffset: recallDay,
      limit: 6,
      timestamp,
    });

    const analysis = await llm.triageIncident({
      alertText: combinedQuery,
      title,
      description,
      errorLogs,
      stackTrace,
      service,
      severity,
      environment,
      timestamp,
      recalledMemories: recallResult.results,
    });

    res.json({
      service,
      severity,
      environment,
      title,
      replayDay: recallDay,
      recall: recallResult,
      analysis,
      status: memory.getStatus(),
      llm: llm.getStatus(),
    });
  } catch (err) {
    next(err);
  }
});

// ---- War-Room: Resolve & Teach Hindsight (only after explicit confirmation) ----
app.post('/api/resolve', async (req, res, next) => {
  try {
    const body = req.body || {};
    const title = cleanStr(body.title, 240);
    const rootCause = cleanStr(body.rootCause, 2000);
    const service = cleanStr(body.service || 'payments-api', 80) || 'payments-api';
    const severity = VALID_SEVERITIES.has(String(body.severity || '').toUpperCase())
      ? String(body.severity).toUpperCase()
      : 'P1';
    const environment = cleanStr(body.environment || 'production', 40) || 'production';
    const symptoms = cleanStr(body.symptoms, 4000);
    const verification = cleanStr(body.verification, 1000);
    const notes = cleanStr(body.notes, 2000);
    const engineer = cleanStr(body.engineer || 'On-Call SRE', 100) || 'On-Call SRE';
    const temporalWindow = cleanStr(body.temporalWindow || body.timeWindow || 'Captured live via DejaOps War-Room', 200);
    const triggerReflect = body.triggerReflect !== false;
    const confirmed = body.confirmed !== false;

    if (!confirmed) {
      return res.status(400).json({ ok: false, error: 'Incident resolution must be explicitly confirmed before retaining.' });
    }
    if (!title) {
      return res.status(400).json({ ok: false, error: 'Incident title is required.' });
    }
    if (!rootCause) {
      return res.status(400).json({ ok: false, error: 'Confirmed root cause is required before teaching Hindsight.' });
    }

    const verifiedFix = Array.isArray(body.verifiedFix)
      ? body.verifiedFix.map((s) => cleanStr(s, 400)).filter(Boolean)
      : cleanStr(body.verifiedFix, 4000).split('\n').map((s) => s.trim()).filter(Boolean);

    const deadEnds = Array.isArray(body.deadEnds)
      ? body.deadEnds.map((s) => cleanStr(s, 400)).filter(Boolean)
      : cleanStr(body.deadEnds, 4000).split('\n').map((s) => s.trim()).filter(Boolean);

    const mttrMinutes = Math.max(1, Math.min(1440, Number(body.mttrMinutes) || 8));

    const content = [
      `${title}.`,
      `Confirmed root cause: ${rootCause}.`,
      verifiedFix.length ? `Verified fix applied: ${verifiedFix.join(' ')}` : '',
      verification ? `Fix verification: ${verification}` : '',
      deadEnds.length ? `Failed approaches to avoid: ${deadEnds.join(' ')}` : '',
      notes ? `Resolution notes: ${notes}` : '',
    ]
      .filter(Boolean)
      .join(' ');

    const retained = await memory.retain({
      type: 'experience',
      origin: 'user',
      service,
      severity,
      environment,
      title,
      symptoms,
      content,
      rootCause,
      verification,
      notes,
      verifiedFix,
      deadEnds,
      mttrMinutes,
      engineer,
      temporalWindow,
    });

    let reflection = null;
    if (triggerReflect && !retained.duplicate) {
      reflection = await memory.reflect(service, (svc, exps) => llm.synthesizeReflection(svc, exps));
    }

    res.json({
      ok: true,
      retained,
      reflection,
      snapshot: memory.getSnapshot(),
      llm: llm.getStatus(),
    });
  } catch (err) {
    next(err);
  }
});

// ---- Pre-Flight Radar: PR Risk Analysis ----
app.post('/api/scan-pr', aiRateLimit({ max: 60 }), async (req, res, next) => {
  try {
    const body = req.body || {};
    const title = cleanStr(body.title, 240);
    const description = cleanStr(body.description, 3000);
    const service = cleanStr(body.service || 'payments-api', 80) || 'payments-api';
    const diff = cleanStr(body.diff, 20000);
    const changedFiles = cleanStr(body.changedFiles, 2000);
    const deploymentContext = cleanStr(body.deploymentContext, 1000);

    if (!diff && !title) {
      return res.status(400).json({ ok: false, error: 'PR title or git diff is required.' });
    }

    const query = [title, description, changedFiles, deploymentContext, diff.slice(0, 6000)].filter(Boolean).join('\n');
    const recallResult = await memory.recall(query, {
      serviceHint: service,
      limit: 6,
    });

    const scan = await llm.scanPR({
      title,
      description,
      service,
      diff,
      changedFiles,
      deploymentContext,
      recalledMemories: recallResult.results,
    });

    res.json({
      scan,
      recall: recallResult,
      status: memory.getStatus(),
      llm: llm.getStatus(),
    });
  } catch (err) {
    next(err);
  }
});

// ---- Memory Brain: Reflect & Search ----
app.post('/api/reflect', aiRateLimit({ max: 30 }), async (req, res, next) => {
  try {
    const service = cleanStr(req.body?.service || 'payments-api', 80) || 'payments-api';
    const result = await memory.reflect(service, (svc, exps) => llm.synthesizeReflection(svc, exps));
    res.json({ ok: true, result, snapshot: memory.getSnapshot(), llm: llm.getStatus() });
  } catch (err) {
    next(err);
  }
});

app.post('/api/memories/search', async (req, res, next) => {
  try {
    const body = req.body || {};
    const query = cleanStr(body.query, 400);
    const service = cleanStr(body.service, 80);
    const typeFilter = cleanStr(body.type, 40);
    const originFilter = cleanStr(body.origin, 40);
    const limit = Math.max(1, Math.min(50, Number(body.limit) || 20));
    const result = await memory.recall(query || service || '', {
      serviceHint: service,
      typeFilter,
      originFilter,
      limit,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// ---- Demo Dataset Utilities (NEVER delete Hindsight Cloud bank!) ----
app.post('/api/demo/reset', (_req, res) => {
  const { snapshot, preservedUserCount } = memory.resetDemo();
  res.json({ ok: true, preservedUserCount, snapshot });
});

app.post('/api/demo/clear', (req, res) => {
  const includeUserRecords = Boolean(req.body?.includeUserRecords);
  const { snapshot, removedCount, keptCount } = memory.clearDemo({ includeUserRecords });
  res.json({ ok: true, removedCount, keptCount, cloudUntouched: true, snapshot });
});

// ---- 404 for unknown API routes ----
app.use('/api', (_req, res) => {
  res.status(404).json({ ok: false, error: 'API endpoint not found.' });
});

// ---- Serve built frontend in production ----
const distDir = path.resolve(process.cwd(), 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (req, res) => {
    if (req.path.startsWith('/api')) return res.status(404).json({ ok: false, error: 'Not found' });
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

// ---- Centralized Error Handler ----
app.use((err, _req, res, _next) => {
  const status = err?.statusCode || (err?.type === 'entity.parse.failed' ? 400 : 500);
  const rawMessage = err?.message || 'Internal server error';
  const safeMessage = rawMessage
    .replace(/xai-[A-Za-z0-9_-]{8,}/g, '[REDACTED]')
    .replace(/hsk_[A-Za-z0-9_-]{8,}/g, '[REDACTED]');
  console.error(`[API Error ${status}]`, safeMessage);
  res.status(status).json({ ok: false, error: safeMessage });
});

app.listen(PORT, () => {
  const st = memory.getStatus();
  const lm = llm.getStatus();
  console.log(`\nDejaOps API running on http://localhost:${PORT}`);
  console.log(`  Memory Engine : ${st.mode} (bank: ${st.bankId}, ${st.memoryCount} local memories | sample: ${st.sampleCount}, user: ${st.userCount})`);
  console.log(`  LLM Engine    : ${lm.provider} (${lm.model})\n`);
});
