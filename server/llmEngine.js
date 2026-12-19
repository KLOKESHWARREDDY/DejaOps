/**
 * xAI Grok LLM Engine for DejaOps
 * Uses the official xAI Responses API (`POST /v1/responses`) with structured JSON outputs.
 * Does NOT use Groq, Gemini, or any silent third-party LLM fallback.
 * When XAI_API_KEY is absent or unavailable, falls back strictly to deterministic
 * local structured rules clearly labeled as `local-fallback`.
 */

const DEFAULT_XAI_BASE_URL = 'https://api.x.ai/v1';
const DEFAULT_XAI_MODEL = 'grok-4.7';
const REQUEST_TIMEOUT_MS = 28000;
const MAX_RETRIES = 2;

function extractJsonObject(raw = '') {
  const cleaned = String(raw || '').trim();
  if (!cleaned) return null;
  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : cleaned;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(candidate.slice(start, end + 1));
  } catch {
    return null;
  }
}

function clamp(n, min, max, fallback = min) {
  const val = Number(n);
  if (!Number.isFinite(val)) return fallback;
  return Math.min(max, Math.max(min, val));
}

function toStringArray(v, fallback = []) {
  if (Array.isArray(v)) return v.map((s) => String(s).trim()).filter(Boolean);
  if (typeof v === 'string' && v.trim()) return [v.trim()];
  return fallback;
}

function extractResponseText(data) {
  if (!data) return '';
  if (typeof data.output_text === 'string' && data.output_text.trim()) {
    return data.output_text;
  }
  if (Array.isArray(data.output)) {
    const parts = [];
    for (const item of data.output) {
      if (item?.type === 'message' && Array.isArray(item.content)) {
        for (const c of item.content) {
          if (typeof c?.text === 'string') parts.push(c.text);
        }
      } else if (typeof item?.text === 'string') {
        parts.push(item.text);
      }
    }
    if (parts.length > 0) return parts.join('\n');
  }
  // Defensive fallback if endpoint returned chat.completions envelope
  if (typeof data?.choices?.[0]?.message?.content === 'string') {
    return data.choices[0].message.content;
  }
  return '';
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

const TRIAGE_JSON_SCHEMA = {
  type: 'object',
  properties: {
    stateless: {
      type: 'object',
      properties: {
        headline: { type: 'string' },
        hypothesis: { type: 'string' },
        steps: { type: 'array', items: { type: 'string' } },
        estimatedMttrMin: { type: 'number' },
        warnings: { type: 'array', items: { type: 'string' } },
      },
      required: ['headline', 'hypothesis', 'steps', 'estimatedMttrMin', 'warnings'],
      additionalProperties: false,
    },
    memory: {
      type: 'object',
      properties: {
        headline: { type: 'string' },
        confidence: { type: 'number' },
        uncertaintyNote: { type: 'string' },
        confirmedFacts: { type: 'array', items: { type: 'string' } },
        hypotheses: { type: 'array', items: { type: 'string' } },
        rootCause: { type: 'string' },
        temporalCorrelation: { type: 'string' },
        verifiedRunbook: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              step: { type: 'string' },
              preconditions: { type: 'string' },
              risks: { type: 'string' },
              rollback: { type: 'string' },
              verification: { type: 'string' },
            },
            required: ['step', 'preconditions', 'risks', 'rollback', 'verification'],
            additionalProperties: false,
          },
        },
        deadEndsToAvoid: { type: 'array', items: { type: 'string' } },
        citations: { type: 'array', items: { type: 'string' } },
        estimatedMttrMin: { type: 'number' },
        deltaSummary: { type: 'string' },
      },
      required: [
        'headline',
        'confidence',
        'uncertaintyNote',
        'confirmedFacts',
        'hypotheses',
        'rootCause',
        'temporalCorrelation',
        'verifiedRunbook',
        'deadEndsToAvoid',
        'citations',
        'estimatedMttrMin',
        'deltaSummary',
      ],
      additionalProperties: false,
    },
  },
  required: ['stateless', 'memory'],
  additionalProperties: false,
};

const PR_SCAN_JSON_SCHEMA = {
  type: 'object',
  properties: {
    riskScore: { type: 'number' },
    verdict: { type: 'string', enum: ['BLOCK DEPLOY', 'CAUTION', 'GO'] },
    summary: { type: 'string' },
    finalRecommendation: { type: 'string' },
    statelessMiss: { type: 'string' },
    deadEndWarnings: { type: 'array', items: { type: 'string' } },
    checklist: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          category: {
            type: 'string',
            enum: ['Tests', 'Monitoring', 'Rollback', 'Config', 'Regression'],
          },
          item: { type: 'string' },
          priority: { type: 'string', enum: ['required', 'recommended'] },
        },
        required: ['category', 'item', 'priority'],
        additionalProperties: false,
      },
    },
    matchedRegressions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          title: { type: 'string' },
          historicalFailure: { type: 'string' },
          similarPattern: { type: 'string' },
          reason: { type: 'string' },
        },
        required: ['id', 'title', 'historicalFailure', 'similarPattern', 'reason'],
        additionalProperties: false,
      },
    },
    scoreBreakdown: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          criterion: { type: 'string' },
          points: { type: 'number' },
          maxPoints: { type: 'number' },
          evidence: { type: 'string' },
        },
        required: ['criterion', 'points', 'maxPoints', 'evidence'],
        additionalProperties: false,
      },
    },
  },
  required: [
    'riskScore',
    'verdict',
    'summary',
    'finalRecommendation',
    'statelessMiss',
    'deadEndWarnings',
    'checklist',
    'matchedRegressions',
    'scoreBreakdown',
  ],
  additionalProperties: false,
};

const REFLECT_JSON_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    recurringRootCauses: { type: 'array', items: { type: 'string' } },
    riskWindows: { type: 'array', items: { type: 'string' } },
    commonFailurePatterns: { type: 'array', items: { type: 'string' } },
    recommendedPlaybooks: { type: 'array', items: { type: 'string' } },
  },
  required: [
    'summary',
    'recurringRootCauses',
    'riskWindows',
    'commonFailurePatterns',
    'recommendedPlaybooks',
  ],
  additionalProperties: false,
};

/**
 * Explicit, documented PR Risk Scoring rubric (max 100 points).
 * Used directly by local-fallback and as the reference rubric for Grok.
 */
export const PR_RISK_RUBRIC = [
  { key: 'knownAntiPattern', label: 'Reproduces known historical outage pattern', maxPoints: 40 },
  { key: 'deadEndRegression', label: 'Reintroduces previously failed fix / removed guardrail', maxPoints: 25 },
  { key: 'highBlastRadius', label: 'High-blast-radius infrastructure/schema/traffic change', maxPoints: 20 },
  { key: 'memorySimilarity', label: 'Semantic/entity overlap with prior service incidents', maxPoints: 15 },
];

export class LLMEngine {
  constructor(config = {}) {
    this.config = {
      apiKey: config.apiKey || process.env.XAI_API_KEY || '',
      baseUrl: (config.baseUrl || process.env.XAI_BASE_URL || DEFAULT_XAI_BASE_URL).replace(/\/+$/, ''),
      model: config.model || process.env.XAI_MODEL || DEFAULT_XAI_MODEL,
    };
    this.lastError = null;
    this.lastRateLimit = null;
    this.lastHealthy = null;
    this.usageTotals = { requests: 0, inputTokens: 0, outputTokens: 0 };
  }

  isConfigured() {
    return Boolean(this.config.apiKey && this.config.apiKey.trim());
  }

  getStatus() {
    const configured = this.isConfigured();
    return {
      configured,
      provider: configured ? 'xai-grok' : 'local-fallback',
      endpoint: configured ? `${this.config.baseUrl}/responses` : 'local-deterministic-rules',
      model: this.config.model,
      healthy: configured ? this.lastHealthy : null,
      lastError: this.lastError,
      rateLimited: Boolean(this.lastRateLimit),
      usage: { ...this.usageTotals },
    };
  }

  updateConfig(next = {}) {
    if (typeof next.xaiApiKey === 'string') {
      this.config.apiKey = next.xaiApiKey.trim();
    }
    if (typeof next.xaiModel === 'string' && next.xaiModel.trim()) {
      this.config.model = next.xaiModel.trim();
    }
    if (typeof next.xaiBaseUrl === 'string' && next.xaiBaseUrl.trim()) {
      const candidate = next.xaiBaseUrl.trim().replace(/\/+$/, '');
      if (candidate.includes('groq.com')) {
        throw new Error('Groq endpoint is not supported. DejaOps uses the xAI Grok API (https://api.x.ai/v1).');
      }
      this.config.baseUrl = candidate;
    }
    this.lastError = null;
    this.lastRateLimit = null;
    this.lastHealthy = null;
    return this.getStatus();
  }

  async _responsesCall({ instructions, input, maxOutputTokens = 2600, temperature = 0.15, schema = null, schemaName = 'DejaOpsOutput' }) {
    if (!this.isConfigured()) {
      return { ok: false, error: 'XAI_API_KEY is not configured.', rateLimited: false, text: null, usage: null };
    }

    const payload = {
      model: this.config.model,
      instructions,
      input,
      temperature,
      max_output_tokens: maxOutputTokens,
      store: false,
    };

    if (schema) {
      payload.text = {
        format: {
          type: 'json_schema',
          name: schemaName,
          strict: true,
          schema,
        },
      };
    }

    let lastErr = null;
    let isRateLimited = false;

    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
      try {
        const res = await fetch(`${this.config.baseUrl}/responses`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${this.config.apiKey}`,
          },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });

        clearTimeout(timer);

        if (res.status === 429) {
          isRateLimited = true;
          const retryAfter = Number(res.headers.get('retry-after')) || 0;
          lastErr = `xAI Grok rate limit reached (HTTP 429). Please wait and retry shortly.`;
          if (attempt < MAX_RETRIES) {
            await sleep(Math.min(4000, (retryAfter || 1) * 1000 * (attempt + 1)));
            continue;
          }
          break;
        }

        if (res.status >= 500 && attempt < MAX_RETRIES) {
          lastErr = `xAI Grok temporary server error (HTTP ${res.status}).`;
          await sleep(800 * (attempt + 1));
          continue;
        }

        if (!res.ok) {
          const errBody = await res.text();
          // Avoid leaking any echoed secrets
          const sanitized = errBody.replace(/xai-[A-Za-z0-9_-]{8,}/g, '[REDACTED]').slice(0, 220);
          lastErr = `xAI Grok API error (HTTP ${res.status}): ${sanitized}`;
          break;
        }

        const data = await res.json();
        const text = extractResponseText(data);
        const usage = data?.usage
          ? {
              inputTokens: Number(data.usage.input_tokens || data.usage.prompt_tokens || 0),
              outputTokens: Number(data.usage.output_tokens || data.usage.completion_tokens || 0),
            }
          : null;

        this.usageTotals.requests += 1;
        if (usage) {
          this.usageTotals.inputTokens += usage.inputTokens;
          this.usageTotals.outputTokens += usage.outputTokens;
        }

        this.lastHealthy = true;
        this.lastError = null;
        this.lastRateLimit = null;
        return { ok: true, text, usage, rateLimited: false, error: null };
      } catch (err) {
        clearTimeout(timer);
        if (err?.name === 'AbortError') {
          lastErr = `xAI Grok request timed out after ${REQUEST_TIMEOUT_MS / 1000}s.`;
        } else {
          lastErr = err?.message || String(err);
        }
        if (attempt < MAX_RETRIES) {
          await sleep(600 * (attempt + 1));
        }
      }
    }

    this.lastHealthy = false;
    this.lastError = lastErr;
    this.lastRateLimit = isRateLimited ? new Date().toISOString() : null;
    return { ok: false, error: lastErr, rateLimited: isRateLimited, text: null, usage: null };
  }

  async testConnection() {
    if (!this.isConfigured()) {
      return {
        ok: false,
        provider: 'local-fallback',
        model: this.config.model,
        message: 'XAI_API_KEY is not configured. Add it to backend .env to enable live xAI Grok reasoning.',
      };
    }
    const t0 = Date.now();
    const res = await this._responsesCall({
      instructions: 'Reply with the single word OK.',
      input: 'Health check ping for DejaOps.',
      maxOutputTokens: 16,
      temperature: 0,
    });
    const latencyMs = Date.now() - t0;
    if (res.ok) {
      return {
        ok: true,
        provider: 'xai-grok',
        model: this.config.model,
        latencyMs,
        usage: res.usage,
        message: `Connected to xAI Grok (${this.config.model}) via Responses API in ${latencyMs}ms.`,
      };
    }
    return {
      ok: false,
      provider: 'xai-grok',
      model: this.config.model,
      latencyMs,
      rateLimited: res.rateLimited,
      message: res.error || 'Failed to connect to xAI Grok API.',
    };
  }

  _normalizeRunbook(runbook) {
    if (!Array.isArray(runbook)) return [];
    return runbook
      .map((item) => {
        if (typeof item === 'string') {
          return {
            step: item.trim(),
            preconditions: 'Confirm service identity and current incident window before applying.',
            risks: 'Verify impact on active traffic before scaling or modifying limits.',
            rollback: 'Revert config/change immediately if error rate rises.',
            verification: 'Monitor p99 latency and error rate for 5 minutes.',
          };
        }
        return {
          step: String(item?.step || '').trim(),
          preconditions: String(item?.preconditions || 'Confirm current state and change freeze status.'),
          risks: String(item?.risks || 'Potential transient disruption during apply.'),
          rollback: String(item?.rollback || 'Revert to previous known-good configuration.'),
          verification: String(item?.verification || 'Check error rate and latency dashboards.'),
        };
      })
      .filter((r) => r.step.length > 0);
  }

  async triageIncident({
    alertText,
    title = '',
    description = '',
    errorLogs = '',
    stackTrace = '',
    service,
    severity,
    environment = 'production',
    timestamp = '',
    recalledMemories = [],
  }) {
    const hasMemory = recalledMemories.length > 0;
    const topScore = recalledMemories[0]?.score || 0;
    const fullContext = [
      title && `Title: ${title}`,
      `Service: ${service} | Environment: ${environment} | Severity: ${severity}`,
      timestamp && `Timestamp: ${timestamp}`,
      description && `Description:\n${description}`,
      errorLogs && `Error Logs:\n${errorLogs}`,
      stackTrace && `Stack Trace:\n${stackTrace}`,
      !description && !errorLogs && !stackTrace && alertText ? alertText : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    let llmWarning = null;
    let usage = null;

    if (this.isConfigured()) {
      const memContext = hasMemory
        ? recalledMemories
            .map(
              (m, i) =>
                `[Memory ${i + 1} | origin=${m.origin || 'sample'} | type=${m.type} | id=${m.incidentId || m.id} | score=${m.score ?? 'n/a'}]\nTitle: ${m.title}\nService: ${m.service}\nDate: ${m.timestamp || 'unknown'}\nRootCause: ${m.rootCause || m.content}\nVerifiedFix: ${(m.verifiedFix || []).join(' ; ') || 'none'}\nDeadEndsToAvoid: ${(m.deadEnds || []).join(' ; ') || 'none'}\nTemporalWindow: ${m.temporalWindow || 'n/a'}`
            )
            .join('\n\n')
        : 'NO MEMORIES AVAILABLE (Cold start — Day 1 or empty bank).';

      const instructions = [
        'You are DejaOps, an SRE incident response reasoning engine powered by xAI Grok and Vectorize Hindsight institutional memory.',
        'Return ONLY JSON matching the provided schema.',
        'CRITICAL GROUNDING RULES:',
        '1. Never invent historical incidents, citations, or fixes that are not in RECALLED MEMORIES.',
        '2. Never claim an unverified fix worked.',
        '3. Separate confirmedFacts (directly observed in the alert/logs or cited memories) from hypotheses (inferences to verify).',
        '4. Explicitly populate uncertaintyNote explaining what is still unknown or requires live verification.',
        '5. For "stateless", simulate a generic textbook AI with ZERO knowledge of past incidents, PgBouncer limits, cron windows, or team runbooks. Give generic troubleshooting steps and realistic uninformed estimatedMttrMin (40-55 for P0, 30-42 for P1, 20-30 for P2).',
        '6. For "memory", use ONLY the recalled memories provided. If RECALLED MEMORIES is empty, set confidence <= 25, citations=[], deadEndsToAvoid=[], and memory.estimatedMttrMin equal to stateless.estimatedMttrMin.',
        '7. Every item in verifiedRunbook must include step, preconditions, risks, rollback, and verification.',
      ].join('\n');

      const res = await this._responsesCall({
        instructions,
        input: `CURRENT INCIDENT:\n${fullContext}\n\nRECALLED MEMORIES:\n${memContext}`,
        maxOutputTokens: 3000,
        temperature: 0.15,
        schema: TRIAGE_JSON_SCHEMA,
        schemaName: 'IncidentTriage',
      });

      usage = res.usage;
      if (res.ok) {
        const parsed = extractJsonObject(res.text);
        if (parsed?.stateless && parsed?.memory) {
          const validIds = new Set(recalledMemories.map((m) => m.incidentId || m.id));
          const safeCitations = toStringArray(parsed.memory.citations).filter(
            (c) => validIds.size === 0 ? false : recalledMemories.some((m) => (m.incidentId && c.includes(m.incidentId)) || c.includes(m.id) || c.toLowerCase().includes('mental model'))
          );

          return {
            stateless: {
              headline: String(parsed.stateless.headline || 'Generic Textbook Triage'),
              hypothesis: String(parsed.stateless.hypothesis || ''),
              steps: toStringArray(parsed.stateless.steps),
              estimatedMttrMin: Math.round(clamp(parsed.stateless.estimatedMttrMin, 5, 180, severity === 'P0' ? 49 : 36)),
              warnings: toStringArray(parsed.stateless.warnings),
            },
            memory: {
              headline: String(parsed.memory.headline || 'DejaOps + Hindsight Diagnosis'),
              confidence: Math.round(clamp(parsed.memory.confidence, 5, 98, hasMemory ? 65 : 20)),
              uncertaintyNote: String(parsed.memory.uncertaintyNote || 'Verify root cause against live telemetry before executing changes.'),
              confirmedFacts: toStringArray(parsed.memory.confirmedFacts),
              hypotheses: toStringArray(parsed.memory.hypotheses),
              rootCause: String(parsed.memory.rootCause || ''),
              temporalCorrelation: String(parsed.memory.temporalCorrelation || 'No strong temporal correlation detected.'),
              verifiedRunbook: this._normalizeRunbook(parsed.memory.verifiedRunbook),
              deadEndsToAvoid: hasMemory ? toStringArray(parsed.memory.deadEndsToAvoid) : [],
              citations: hasMemory ? (safeCitations.length ? safeCitations : toStringArray(parsed.memory.citations).slice(0, 4)) : [],
              estimatedMttrMin: Math.round(clamp(parsed.memory.estimatedMttrMin, 3, 180, 12)),
              deltaSummary: String(parsed.memory.deltaSummary || 'Informed by recalled institutional memories.'),
            },
            llmSource: `xai-grok:${this.config.model}`,
            llmWarning: null,
            usage,
          };
        }
        llmWarning = 'xAI Grok returned malformed JSON; displaying clearly labeled local structured fallback.';
      } else {
        llmWarning = res.error || 'xAI Grok unavailable; displaying local structured fallback.';
      }
    }

    // Deterministic Local Structured Fallback (never pretends to be Grok!)
    const stateless = {
      headline: 'Generic Textbook Triage (Zero Institutional Memory)',
      hypothesis: `Service ${service} (${environment}) is reporting ${severity} symptoms. Potential causes include CPU/memory saturation, recent deployment regression, network blip, or downstream dependency timeout.`,
      steps: [
        `Check CPU, memory, and disk utilization across ${service} pods`,
        'Inspect recent application logs for unhandled exceptions',
        'Attempt a rolling restart of affected pods to clear stuck sockets/connections',
        'Scale up database or worker replicas if latency stays elevated',
        'Escalate to the service owner if unresolved after 20 minutes',
      ],
      estimatedMttrMin: severity === 'P0' ? 49 : severity === 'P1' ? 38 : 26,
      warnings: [
        'Generic advice has no awareness of historical dead-ends (e.g. rolling restart storms).',
        'Zero visibility into service topology, connection pool limits, or recurring cron windows.',
      ],
    };

    const confirmedFacts = [
      `Active alert targets ${service} in ${environment} at severity ${severity}.`,
      timestamp ? `Reported timestamp: ${timestamp}.` : 'Exact incident timestamp was not provided.',
      hasMemory
        ? `Retrieved ${recalledMemories.length} historical memory record(s) for comparison.`
        : 'No matching historical memories were available in the selected Time-Machine window.',
    ];

    if (!hasMemory || topScore < 0.25) {
      return {
        stateless,
        memory: {
          headline: 'Cold Start — No Matching Institutional Memory',
          confidence: Math.round(16 + topScore * 35),
          uncertaintyNote: 'Insufficient institutional history at this point in time. Root cause cannot be confirmed without live metrics and investigation.',
          confirmedFacts,
          hypotheses: [
            `No historical signature matched this ${service} alert closely enough to narrow the root cause.`,
            'Standard observability checks (logs, metrics, recent deploys) are required first.',
          ],
          rootCause: `0 strong historical matches found for ${service}. DejaOps operates as a stateless baseline until incidents are confirmed resolved and retained.`,
          temporalCorrelation: 'Insufficient historical timestamps to detect recurring windows.',
          verifiedRunbook: this._normalizeRunbook(stateless.steps.slice(0, 4)),
          deadEndsToAvoid: [],
          citations: [],
          estimatedMttrMin: stateless.estimatedMttrMin,
          deltaSummary: 'Cold start baseline — confirm resolution to teach Hindsight.',
        },
        llmSource: 'local-fallback',
        llmWarning: llmWarning || (this.isConfigured() ? null : 'XAI_API_KEY not configured — using local structured fallback.'),
        usage,
      };
    }

    const experiences = recalledMemories.filter((m) => m.type === 'experience');
    const primary = experiences[0] || recalledMemories[0];
    const citations = Array.from(
      new Set(recalledMemories.map((m) => m.incidentId || (m.type === 'observation' ? `Model:${m.service}` : m.id)))
    ).slice(0, 5);
    const deadEnds = Array.from(new Set(experiences.flatMap((e) => e.deadEnds || []))).slice(0, 4);

    const rawRunbook =
      primary.verifiedFix?.length > 0
        ? primary.verifiedFix
        : [
            `Inspect ${service} configuration changes relative to ${primary.title}`,
            'Apply targeted mitigation before restarting fleet pods',
          ];

    const verifiedRunbook = rawRunbook.map((step, idx) => ({
      step,
      preconditions: idx === 0 ? `Confirm live symptoms match ${primary.incidentId || primary.title} before executing.` : `Previous step (${idx}) completed cleanly.`,
      risks: deadEnds.length > 0 ? `Avoid known dead-end: ${deadEnds[0]}` : 'Monitor active error rate during execution.',
      rollback: `Revert ${service} config or scaling adjustment if p99 latency or error rate degrades.`,
      verification: idx === rawRunbook.length - 1 ? 'Verify error rate and saturation metrics stay nominal for 10 min.' : 'Check logs/metrics for immediate stabilization before next step.',
    }));

    const confidence = Math.round(clamp(32 + topScore * 60 + Math.min(10, experiences.length * 3), 25, 94, 55));
    const estimatedMttrMin = Math.max(
      5,
      Math.round(stateless.estimatedMttrMin * (1 - Math.min(0.84, (confidence - 15) / 100)))
    );
    const temporalMem = recalledMemories.find((m) => m.temporalWindow && (m.tempr?.temporal || 0) >= 0.45) || primary;
    const savedPct = Math.round(((stateless.estimatedMttrMin - estimatedMttrMin) / stateless.estimatedMttrMin) * 100);

    return {
      stateless,
      memory: {
        headline: `Matched ${experiences.length || 1} Historical Incident${experiences.length === 1 ? '' : 's'} (Local Fallback)`,
        confidence,
        uncertaintyNote: 'Generated by deterministic local fallback while xAI Grok is unavailable. Verify all hypotheses against live production metrics before executing.',
        confirmedFacts: [
          ...confirmedFacts,
          `Top recalled record is ${primary.incidentId || primary.id} (${primary.origin === 'user' ? 'user-entered' : primary.origin === 'hindsight-cloud' ? 'Hindsight Cloud' : 'synthetic sample'}).`,
        ],
        hypotheses: [
          `Likely shared failure mechanism with ${primary.incidentId || primary.title}: ${primary.rootCause || primary.content}`,
          temporalMem.temporalWindow ? `Timing may correlate with known window: ${temporalMem.temporalWindow}.` : 'Confirm whether a scheduled job or deploy preceded the alert.',
        ],
        rootCause: primary.rootCause || primary.content,
        temporalCorrelation: temporalMem.temporalWindow || 'No strong recurring time window identified.',
        verifiedRunbook,
        deadEndsToAvoid: deadEnds,
        citations,
        estimatedMttrMin,
        deltaSummary: `Est. ${savedPct}% faster MTTR (${stateless.estimatedMttrMin}m -> ${estimatedMttrMin}m) • ${deadEnds.length} dead-end${deadEnds.length === 1 ? '' : 's'} flagged`,
      },
      llmSource: 'local-fallback',
      llmWarning: llmWarning || (this.isConfigured() ? null : 'XAI_API_KEY not configured — using local structured fallback.'),
      usage,
    };
  }

  async scanPR({
    title = '',
    description = '',
    service = 'payments-api',
    diff = '',
    changedFiles = '',
    deploymentContext = '',
    recalledMemories = [],
  }) {
    const combined = `${title}\n${description}\n${changedFiles}\n${deploymentContext}\n${diff}`;
    const lower = combined.toLowerCase();
    let llmWarning = null;
    let usage = null;

    const PIPELINE_NOTE =
      'Advisory recommendation only: DejaOps Pre-Flight Radar does not control or block a production CI/CD pipeline unless integrated via a webhook or branch-protection check.';

    if (this.isConfigured()) {
      const memCtx = recalledMemories.length
        ? recalledMemories
            .map(
              (m) =>
                `[id=${m.incidentId || m.id} | origin=${m.origin || 'sample'} | score=${m.score ?? 'n/a'}]\nTitle: ${m.title}\nRootCause: ${m.rootCause || m.content}\nDeadEnds: ${(m.deadEnds || []).join('; ') || 'none'}\nVerifiedFix: ${(m.verifiedFix || []).join('; ') || 'none'}`
            )
            .join('\n\n')
        : 'No historical memories matched.';

      const instructions = [
        'You are DejaOps Pre-Flight Radar, a proactive PR deployment risk analyzer.',
        'Score the PR strictly from 0-100 using this rubric (total = sum of scoreBreakdown.points, clamped 0-100):',
        ...PR_RISK_RUBRIC.map((r) => `- ${r.label}: 0 to ${r.maxPoints} pts`),
        'Verdict thresholds: >=75 -> "BLOCK DEPLOY", 40-74 -> "CAUTION", <40 -> "GO".',
        'Never invent historical incidents not listed in RECALLED MEMORIES.',
        'State clearly that BLOCK DEPLOY is a recommendation, not an automated production pipeline block.',
        'Return ONLY JSON matching the provided schema.',
      ].join('\n');

      const res = await this._responsesCall({
        instructions,
        input: `SERVICE: ${service}\nPR TITLE: ${title}\nDESCRIPTION: ${description}\nCHANGED FILES: ${changedFiles}\nDEPLOYMENT CONTEXT: ${deploymentContext}\n\nGIT DIFF:\n${diff.slice(0, 12000)}\n\nRECALLED MEMORIES:\n${memCtx}`,
        maxOutputTokens: 2600,
        temperature: 0.1,
        schema: PR_SCAN_JSON_SCHEMA,
        schemaName: 'PRRiskScan',
      });

      usage = res.usage;
      if (res.ok) {
        const parsed = extractJsonObject(res.text);
        if (parsed && typeof parsed.riskScore === 'number' && parsed.verdict) {
          const score = Math.round(clamp(parsed.riskScore, 0, 100, 0));
          const verdict = score >= 75 ? 'BLOCK DEPLOY' : score >= 40 ? 'CAUTION' : 'GO';
          return {
            riskScore: score,
            verdict,
            summary: String(parsed.summary || ''),
            finalRecommendation: String(parsed.finalRecommendation || ''),
            statelessMiss: String(parsed.statelessMiss || ''),
            deadEndWarnings: toStringArray(parsed.deadEndWarnings),
            checklist: Array.isArray(parsed.checklist) ? parsed.checklist : [],
            matchedRegressions: Array.isArray(parsed.matchedRegressions) ? parsed.matchedRegressions : [],
            scoreBreakdown: Array.isArray(parsed.scoreBreakdown) ? parsed.scoreBreakdown : [],
            rubric: PR_RISK_RUBRIC,
            pipelineDisclaimer: PIPELINE_NOTE,
            llmSource: `xai-grok:${this.config.model}`,
            llmWarning: null,
            usage,
          };
        }
        llmWarning = 'xAI Grok returned malformed JSON; displaying local rule-based risk analysis.';
      } else {
        llmWarning = res.error || 'xAI Grok unavailable; displaying local rule-based risk analysis.';
      }
    }

    // Explicit deterministic rubric-based fallback (no random scores!)
    const scoreBreakdown = [
      { criterion: PR_RISK_RUBRIC[0].label, points: 0, maxPoints: 40, evidence: 'No exact historical failure signature detected.' },
      { criterion: PR_RISK_RUBRIC[1].label, points: 0, maxPoints: 25, evidence: 'No removed guardrail or known dead-end workaround detected.' },
      { criterion: PR_RISK_RUBRIC[2].label, points: 0, maxPoints: 20, evidence: 'Limited blast radius based on diff patterns.' },
      { criterion: PR_RISK_RUBRIC[3].label, points: 0, maxPoints: 15, evidence: 'Minimal overlap with prior incident memories.' },
    ];

    const matchedRegressions = [];
    const deadEndWarnings = [];
    const checklist = [];
    let summary = 'No high-risk historical regression pattern matched this PR diff.';
    let statelessMiss = 'Low-risk change — both standard code review and institutional memory see minimal risk.';
    let finalRecommendation = 'Recommended GO: proceed with normal CI checks and standard canary monitoring.';

    const topMem = recalledMemories[0];
    if (topMem && (topMem.score || 0) >= 0.35) {
      const memPts = Math.round(clamp((topMem.score || 0) * 15, 0, 15, 0));
      scoreBreakdown[3].points = memPts;
      scoreBreakdown[3].evidence = `Top recalled memory ${topMem.incidentId || topMem.id} scored ${Math.round((topMem.score || 0) * 100)}% local relevance.`;
    }

    // Pattern 1: PgBouncer pool budget / removed pgbouncer=true
    const raisesPool = /db_pool_max["']?\s*[:=]\s*["']?(1[5-9]|[2-9]\d|\d{3,})/i.test(diff) && !/-\s*db_pool_max["']?\s*[:=]\s*["']?(2[5-9]|[3-9]\d)/i.test(diff);
    const stripsPgbouncer = /^-\s*.*pgbouncer=true/im.test(diff) && !/^\+\s*.*pgbouncer=true/im.test(diff);
    if (raisesPool || stripsPgbouncer) {
      scoreBreakdown[0].points = 38;
      scoreBreakdown[0].evidence = 'Matches prior PgBouncer connection slot saturation & prepared statement leak pattern (INC-2011 / INC-2041 / INC-2064).';
      scoreBreakdown[1].points = stripsPgbouncer ? 24 : 16;
      scoreBreakdown[1].evidence = stripsPgbouncer
        ? 'Removes ?pgbouncer=true safeguard previously mandated after INC-2041.'
        : 'Violates global pool budget rule established after INC-2064.';
      scoreBreakdown[2].points = 18;
      scoreBreakdown[2].evidence = 'ConfigMap/connection-pool change affects every autoscaled payments-api pod simultaneously.';
      summary = 'Critical PgBouncer saturation risk: raising per-pod pool max with high HPA replicas can exhaust max_client_conn=400, and removing ?pgbouncer=true re-enables prepared statement leaks.';
      statelessMiss = 'Standard linters validate YAML syntax and assume larger connection pools improve peak throughput, missing the pod_count × pool_max vs PgBouncer limit interaction.';
      matchedRegressions.push(
        { id: 'INC-2011', title: '502 storm & PgBouncer saturation', historicalFailure: '12 pods × 40 conns exceeded max_client_conn=400 (MTTR 52m).', similarPattern: 'DB_POOL_MAX raised past safe fleet budget', reason: 'Reproduces exact connection-slot exhaustion during peak traffic.' },
        { id: 'INC-2041', title: 'Prepared statements leak behind PgBouncer', historicalFailure: 'Prepared statements starved transaction pool (MTTR 19m).', similarPattern: 'DATABASE_URL drops ?pgbouncer=true', reason: 'Removes the verified fix that prevents wedged backend sessions.' },
        { id: 'INC-2064', title: 'HPA autoscaling multiplied pool budget', historicalFailure: '28 pods × 12 conns caused saturation during invoice_sync (MTTR 11m).', similarPattern: 'High HPA_MAX_REPLICAS paired with raised DB_POOL_MAX', reason: 'Violates DB_POOL_MAX <= floor(220 / maxReplicas).' }
      );
      deadEndWarnings.push(
        'Do NOT rely on rolling pod restarts if saturation happens — INC-2011 proved it amplifies 502s from 18% to 74%.',
        'Do NOT bump PgBouncer max_client_conn without ?pgbouncer=true — INC-2041 showed it only delayed outage by 4 min.'
      );
      checklist.push(
        { category: 'Config', item: 'Cap DB_POOL_MAX <= floor(220 / HPA_MAX_REPLICAS) (<= 8 for 26 replicas).', priority: 'required' },
        { category: 'Config', item: 'Restore ?pgbouncer=true&connection_limit=8 on DATABASE_URL.', priority: 'required' },
        { category: 'Tests', item: 'Run load test simulating Friday 14:00 UTC invoice_sync concurrency.', priority: 'required' },
        { category: 'Monitoring', item: 'Alert on pg_bouncer_cl_waiting > 25 before full rollout.', priority: 'required' },
        { category: 'Rollback', item: 'Prepare one-step ConfigMap rollback + PgBouncer RELOAD command.', priority: 'required' }
      );
      finalRecommendation = 'Recommended BLOCK DEPLOY: hold merge until pool budget formula and ?pgbouncer=true flag are restored.';
    }
    // Pattern 2: Non-concurrent CREATE INDEX
    else if (/create\s+(unique\s+)?index\b/i.test(lower) && !/concurrently/i.test(lower)) {
      scoreBreakdown[0].points = 38;
      scoreBreakdown[0].evidence = 'Matches non-concurrent CREATE INDEX outage on large table (INC-2027).';
      scoreBreakdown[1].points = 20;
      scoreBreakdown[1].evidence = 'Omits CONCURRENTLY keyword mandated after INC-2027.';
      scoreBreakdown[2].points = 20;
      scoreBreakdown[2].evidence = 'Database DDL lock can block writes across all checkout traffic.';
      summary = 'Blocking PostgreSQL migration detected: CREATE INDEX without CONCURRENTLY acquires a write-blocking lock that can freeze checkout writes on large production tables.';
      statelessMiss = 'CI migration tests against small/empty databases complete instantly and pass SQL syntax validation.';
      matchedRegressions.push({
        id: 'INC-2027',
        title: 'ACCESS EXCLUSIVE lock froze checkout writes',
        historicalFailure: 'Non-concurrent index build on 180M-row ledger_entries froze writes for 31m (-91% conversion).',
        similarPattern: 'CREATE INDEX without CONCURRENTLY',
        reason: 'Same table/migration pattern triggers lock waits on production traffic.',
      });
      deadEndWarnings.push('Restarting checkout-worker pods during a migration lock does NOT release the lock held by the migration runner session (INC-2027).');
      checklist.push(
        { category: 'Regression', item: 'Rewrite migration to use CREATE INDEX CONCURRENTLY.', priority: 'required' },
        { category: 'Config', item: "Prepend SET lock_timeout = '2s'; and SET statement_timeout = '0';", priority: 'required' },
        { category: 'Monitoring', item: 'Watch pg_stat_activity for AccessExclusiveLock / ShareLock waits.', priority: 'required' },
        { category: 'Rollback', item: 'Document DROP INDEX CONCURRENTLY IF EXISTS rollback command.', priority: 'required' }
      );
      finalRecommendation = 'Recommended BLOCK DEPLOY: migrate to CONCURRENTLY with lock_timeout before running in production.';
    }
    // Pattern 3: Fixed retry backoff without jitter
    else if (/backoff/i.test(lower) && /fixed/i.test(lower) && /(webhook|retry|bullmq)/i.test(lower)) {
      scoreBreakdown[0].points = 36;
      scoreBreakdown[0].evidence = 'Reproduces synchronized webhook retry storm (INC-2019).';
      scoreBreakdown[1].points = 22;
      scoreBreakdown[1].evidence = 'Replaces exponential-jitter backoff and/or removes perMerchantRps limiter.';
      scoreBreakdown[2].points = 17;
      scoreBreakdown[2].evidence = 'Queue retry storm can exhaust shared Redis Cluster memory.';
      summary = 'Retry storm hazard: fixed backoff without jitter combined with removed per-merchant rate limits reproduces the Redis BullMQ OOM pattern from INC-2019.';
      statelessMiss = 'Conventional reviewers often view shorter fixed retry delays as faster SLA recovery, overlooking synchronized herd effects during merchant 429/5xx outages.';
      matchedRegressions.push({
        id: 'INC-2019',
        title: 'Retry storm knocked out Redis BullMQ queues',
        historicalFailure: 'Fixed 2s retry caused 42k lockstep retries and Redis OOM (MTTR 44m).',
        similarPattern: "backoff: { type: 'fixed', delay: 2000 }",
        reason: 'Synchronizes retries across failing merchant endpoints.',
      });
      deadEndWarnings.push(
        'Do NOT flush Redis retry keys during OOM — INC-2019 lost merchant webhooks and triggered 3 SLA escalations.',
        'Do NOT scale up webhook-dispatcher replicas during a 429 loop — it accelerates the storm 3x.'
      );
      checklist.push(
        { category: 'Regression', item: 'Restore exponential backoff with full jitter (base 30s, max 3600s).', priority: 'required' },
        { category: 'Config', item: 'Keep perMerchantRps rate limiter capped at 25 req/sec.', priority: 'required' },
        { category: 'Tests', item: 'Add chaos test simulating a 10-minute merchant HTTP 429 outage.', priority: 'required' },
        { category: 'Monitoring', item: 'Track bullmq:webhook-retry depth and Redis memory % during canary.', priority: 'recommended' }
      );
      finalRecommendation = 'Recommended BLOCK DEPLOY: restore jittered exponential backoff and per-merchant rate limiting.';
    }
    // Pattern 4: Safe copy/template/doc changes
    else if (/(receipt|footer|disclaimer|tax|copy|readme|docs|css|\.hbs$)/i.test(lower) && !/(db_|pool|index|retry|auth|jwks|kafka|redis)/i.test(lower)) {
      scoreBreakdown[0].points = 0;
      scoreBreakdown[1].points = 0;
      scoreBreakdown[2].points = 2;
      scoreBreakdown[2].evidence = 'Low-risk template/copy change with minimal runtime blast radius.';
      scoreBreakdown[3].points = 0;
      scoreBreakdown[3].evidence = 'No meaningful similarity to past infrastructure incidents.';
      summary = 'Low-risk template/copy update. No historical regression signatures matched in institutional memory.';
      statelessMiss = 'Both stateless reviewers and institutional memory agree this change is safe to ship.';
      checklist.push(
        { category: 'Tests', item: 'Verify rendered template preview passes unit/snapshot test.', priority: 'recommended' },
        { category: 'Monitoring', item: 'Confirm standard CI pipeline checks pass before merge.', priority: 'recommended' }
      );
      finalRecommendation = 'Recommended GO: safe to deploy under standard review.';
    }
    // Pattern 5: Moderate memory overlap
    else if (topMem && (topMem.score || 0) >= 0.42) {
      const overlapPts = Math.round(clamp((topMem.score || 0) * 32, 14, 30, 18));
      scoreBreakdown[0].points = overlapPts;
      scoreBreakdown[0].evidence = `Partial overlap with ${topMem.incidentId || topMem.id} (${topMem.title}).`;
      scoreBreakdown[2].points = 10;
      scoreBreakdown[2].evidence = `Touches ${service}, which has prior recorded incidents.`;
      summary = `Moderate overlap with prior incident ${topMem.incidentId || topMem.id}. Review safeguards and deploy with canary monitoring.`;
      statelessMiss = `No obvious syntax defect, but this diff touches ${service} paths tied to past outages.`;
      matchedRegressions.push({
        id: topMem.incidentId || topMem.id,
        title: topMem.title,
        historicalFailure: topMem.rootCause || topMem.content.slice(0, 140),
        similarPattern: `Shared service/keywords (${(topMem.entities || []).slice(0, 4).join(', ')})`,
        reason: 'Touches components involved in prior production incident.',
      });
      if (topMem.deadEnds?.length) {
        deadEndWarnings.push(...topMem.deadEnds.slice(0, 2));
      }
      checklist.push(
        { category: 'Monitoring', item: `Monitor ${service} error rate and p99 latency for 15 min post-deploy.`, priority: 'required' },
        { category: 'Rollback', item: 'Verify quick rollback artifact/tag is ready before deploying.', priority: 'required' },
        ...(topMem.verifiedFix || []).slice(0, 2).map((fix) => ({ category: 'Regression', item: fix, priority: 'recommended' }))
      );
      finalRecommendation = 'Recommended CAUTION: verify regression checks and deploy via canary before full rollout.';
    } else {
      checklist.push(
        { category: 'Tests', item: 'Run standard unit and integration test suite.', priority: 'required' },
        { category: 'Rollback', item: 'Confirm standard rollback procedure is available.', priority: 'recommended' }
      );
    }

    const riskScore = Math.round(clamp(scoreBreakdown.reduce((acc, s) => acc + s.points, 0), 0, 100, 10));
    const verdict = riskScore >= 75 ? 'BLOCK DEPLOY' : riskScore >= 40 ? 'CAUTION' : 'GO';

    return {
      riskScore,
      verdict,
      summary,
      finalRecommendation,
      statelessMiss,
      deadEndWarnings,
      checklist,
      matchedRegressions,
      scoreBreakdown,
      rubric: PR_RISK_RUBRIC,
      pipelineDisclaimer: PIPELINE_NOTE,
      llmSource: 'local-fallback',
      llmWarning: llmWarning || (this.isConfigured() ? null : 'XAI_API_KEY not configured — using deterministic rubric fallback.'),
      usage,
    };
  }

  async synthesizeReflection(service, experiences = []) {
    if (!this.isConfigured() || experiences.length === 0) return null;
    const summary = experiences
      .map(
        (e) =>
          `${e.incidentId || e.id} (${e.severity}, MTTR ${e.mttrMinutes}m): ${e.rootCause || e.content} | Window: ${e.temporalWindow || 'n/a'} | Dead-ends: ${(e.deadEnds || []).join('; ')} | Fix: ${(e.verifiedFix || []).join('; ')}`
      )
      .join('\n');

    const res = await this._responsesCall({
      instructions:
        'Synthesize a concise, evidence-grounded SRE Service Mental Model strictly from the provided incidents. Do not invent incidents. Return ONLY JSON matching the schema.',
      input: `Service: ${service}\nIncidents:\n${summary}`,
      maxOutputTokens: 700,
      temperature: 0.2,
      schema: REFLECT_JSON_SCHEMA,
      schemaName: 'ServiceMentalModel',
    });

    if (!res.ok) return null;
    const parsed = extractJsonObject(res.text);
    if (!parsed?.summary) return null;
    return {
      text: String(parsed.summary),
      recurringRootCauses: toStringArray(parsed.recurringRootCauses),
      riskWindows: toStringArray(parsed.riskWindows),
      commonFailurePatterns: toStringArray(parsed.commonFailurePatterns),
      recommendedPlaybooks: toStringArray(parsed.recommendedPlaybooks),
      source: `xai-grok:${this.config.model}`,
    };
  }
}
