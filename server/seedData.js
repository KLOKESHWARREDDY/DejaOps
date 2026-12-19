/**
 * Realistic synthetic institutional dataset for NovaPay (B2B fintech infrastructure).
 * Spans ~90 days (14 historical incidents + world facts + team observations)
 * so the Hindsight learning curve visibly sharpens from Day 1 -> Week 2 -> Month 3.
 */

export const SERVICES = [
  'payments-api',
  'ledger-db',
  'webhook-dispatcher',
  'checkout-worker',
  'auth-gateway',
  'invoice-cron',
];

export const INITIAL_MEMORIES = [
  // ---- WORLD FACTS (Architecture & operational ground truth) ----
  {
    id: 'mem-w-01',
    type: 'world',
    dayOffset: 1,
    timestamp: '2026-09-20T09:00:00Z',
    service: 'ledger-db',
    title: 'PgBouncer Transaction Pool Topology',
    content:
      'NovaPay ledger-db runs PostgreSQL 16 behind PgBouncer in transaction pooling mode with max_client_conn=400 and default_pool_size=60. Prepared statements crash on transaction pooling unless prepare_threshold=0 is set in node-postgres.',
    entities: ['ledger-db', 'pgbouncer', 'postgresql', 'connection-pool'],
    tags: ['architecture', 'database', 'pool'],
    author: 'Priya Nair',
    severity: 'INFO',
  },
  {
    id: 'mem-w-02',
    type: 'world',
    dayOffset: 1,
    timestamp: '2026-09-20T09:15:00Z',
    service: 'invoice-cron',
    title: 'Scheduled Batch Window: invoice_sync',
    content:
      'The invoice-cron job runs daily at 14:00 UTC and performs unbatched settlement reads against ledger-db read-replica-1. On Fridays it also processes weekly enterprise payouts, spiking connection usage 4x between 14:00 and 14:25 UTC.',
    entities: ['invoice-cron', 'ledger-db', 'friday', '14:00-utc', 'cron'],
    tags: ['temporal', 'cron', 'friday'],
    author: 'Daniel Park',
    severity: 'INFO',
  },
  {
    id: 'mem-w-03',
    type: 'world',
    dayOffset: 2,
    timestamp: '2026-09-21T11:30:00Z',
    service: 'webhook-dispatcher',
    title: 'Merchant Webhook Delivery Guarantees',
    content:
      'webhook-dispatcher delivers Stripe-style HMAC-signed events to 1,420 merchant endpoints via BullMQ on Redis Cluster. Top 12 enterprise merchants (including AcmeFreight & Northstar Retail) rate-limit bursts over 40 req/sec per IP.',
    entities: ['webhook-dispatcher', 'redis', 'bullmq', 'rate-limit', 'retry'],
    tags: ['architecture', 'webhooks'],
    author: 'Sofia Morales',
    severity: 'INFO',
  },

  // ---- EXPERIENCE MEMORIES (Real incidents with dead-ends & verified fixes) ----
  {
    id: 'mem-e-01',
    type: 'experience',
    incidentId: 'INC-2011',
    dayOffset: 6,
    timestamp: '2026-09-25T14:16:00Z',
    service: 'payments-api',
    severity: 'P0',
    title: '502 Bad Gateway storm & PgBouncer queue saturation',
    symptoms:
      'payments-api p99 latency jumped from 140ms to 11.4s. Envoy returning 502 upstream connect errors. Error log: "sorry, too many clients already" / "Connection terminated due to connection timeout" after 5000ms.',
    content:
      'INC-2011 (P0, 2026-09-25 14:16 UTC, MTTR 52 min): payments-api threw 502 storms and connection timeouts at 14:16 UTC right after invoice-cron started Friday payout sync. Root cause: payments-api v2.18.0 raised pool max from 15 to 40 per pod (12 pods = 480 conns), exceeding PgBouncer max_client_conn=400. Dead-end that WASTED 22 min: restarting payments-api pods caused a thundering herd reconnect storm and spiked 502s from 18% to 74%. Verified fix: set DB_POOL_MAX=10 in payments-api configmap, drain invoice-cron batch concurrency to 4, and reload PgBouncer with RELOAD.',
    rootCause: 'payments-api pod pool max (12x40=480) exceeded PgBouncer max_client_conn=400 while Friday invoice-cron held burst connections.',
    verifiedFix: [
      'Lower DB_POOL_MAX from 40 to 10 via ConfigMap (do NOT rolling-restart all pods simultaneously)',
      'Pause or cap invoice-cron worker concurrency to 4: kubectl scale deploy/invoice-cron --replicas=1',
      'Reload PgBouncer pool config: psql -p 6432 pgbouncer -c "RELOAD;"',
      'Verify queue wait drops under 10ms in Grafana panel pg_bouncer_cl_waiting',
    ],
    deadEnds: [
      'Rolling-restarting payments-api pods triggered a reconnect thundering herd that jumped 502 rate from 18% to 74% (+22 min wasted)',
      'Scaling ledger-db vertical CPU did nothing because CPU was at 28% — bottleneck was connection slots, not compute',
    ],
    entities: ['payments-api', 'ledger-db', 'pgbouncer', 'invoice-cron', '502', 'connection-timeout', 'friday', '14:00-utc'],
    tags: ['p0', '502', 'pool-exhaustion', 'friday-pattern'],
    mttrMinutes: 52,
    engineer: 'Marcus Chen',
    temporalWindow: 'Friday 14:00–14:30 UTC (16 min after invoice_sync)',
  },
  {
    id: 'mem-e-02',
    type: 'experience',
    incidentId: 'INC-2019',
    dayOffset: 14,
    timestamp: '2026-10-03T16:40:00Z',
    service: 'webhook-dispatcher',
    severity: 'P1',
    title: 'Retry storm knocked out Redis BullMQ queues',
    symptoms:
      'Redis memory hit 98% (OOM command not allowed). webhook-dispatcher lag exceeded 180k jobs. Logs: "ERR OOM command not allowed when used memory > maxmemory" and HTTP 429 from Northstar Retail.',
    content:
      'INC-2019 (P1, 2026-10-03, MTTR 44 min): PR #884 changed BullMQ retry strategy to fixed 2s backoff without jitter. When Northstar Retail had a 9-minute outage, 42k failed webhooks retried in lockstep, filling Redis Cluster memory to 98% and blocking unrelated checkout events. Dead-end: flushing Redis dead-letter keys lost merchant delivery guarantees and triggered 3 SLA escalations. Verified fix: re-enable exponential backoff with full jitter (base 30s, cap 1h), move webhook-retry queue to dedicated Redis DB/prefix, and throttle per-merchant rate limiter to 25 req/sec.',
    rootCause: 'Fixed retry backoff without jitter created synchronized retry storms after a single merchant 429/5xx outage.',
    verifiedFix: [
      'Hotfix BullMQ backoff to exponential + jitter: delay = min(3600s, 30s * 2^attempt) * random(0.5, 1.0)',
      'Pause failing merchant queue only: node scripts/pause-merchant.js --id=northstar-retail',
      'Apply Redis policy temporarily for expired idempotency keys only (NEVER flush BullMQ active lists)',
      'Re-enable merchant delivery with max 25 req/sec token bucket',
    ],
    deadEnds: [
      'Running redis-cli FLUSHDB on retry keys silently dropped paid order webhooks and triggered 3 merchant SLA escalations',
      'Increasing webhook-dispatcher worker replicas made the merchant 429 loop accelerate 3x faster',
    ],
    entities: ['webhook-dispatcher', 'redis', 'bullmq', 'retry', 'jitter', 'oom', '429'],
    tags: ['p1', 'redis', 'retry-storm', 'webhooks'],
    mttrMinutes: 44,
    engineer: 'Sofia Morales',
    temporalWindow: 'During external merchant downtime',
  },
  {
    id: 'mem-e-03',
    type: 'experience',
    incidentId: 'INC-2027',
    dayOffset: 24,
    timestamp: '2026-10-13T10:12:00Z',
    service: 'ledger-db',
    severity: 'P0',
    title: 'ACCESS EXCLUSIVE lock froze checkout writes during migration',
    symptoms:
      'All INSERTs into ledger_entries hanging >30s. Checkout conversion dropped 91%. pg_stat_activity flooded with "waiting for AccessExclusiveLock".',
    content:
      'INC-2027 (P0, 2026-10-13, MTTR 31 min): Migration 20261013_idx_merchant_settled ran CREATE INDEX idx_ledger_merchant ON ledger_entries(merchant_id, settled_at) WITHOUT CONCURRENTLY on a 180M-row table. Held ShareLock blocking every checkout write for 31 minutes. Dead-end: killing API pods did not release the lock because the migration runner pod held the session. Verified fix: terminate ONLY the migration backend PID via pg_terminate_backend(pid), then rerun with CREATE INDEX CONCURRENTLY and lock_timeout=2s.',
    rootCause: 'Non-concurrent CREATE INDEX on 180M-row ledger_entries table acquired blocking table lock during peak traffic.',
    verifiedFix: [
      'Find blocking migration PID: SELECT pid, query FROM pg_stat_activity WHERE query ILIKE \'%CREATE INDEX%\';',
      'Terminate blocking session: SELECT pg_terminate_backend(<pid>);',
      'Drop invalid leftover index if created: DROP INDEX CONCURRENTLY IF EXISTS idx_ledger_merchant;',
      'Re-apply migration strictly with CREATE INDEX CONCURRENTLY and SET lock_timeout = \'2s\';',
    ],
    deadEnds: [
      'Restarting checkout-worker pods kept failing because the migration runner job still held the PostgreSQL table lock',
    ],
    entities: ['ledger-db', 'postgresql', 'migration', 'index', 'concurrently', 'lock', 'checkout-worker'],
    tags: ['p0', 'migration', 'db-lock'],
    mttrMinutes: 31,
    engineer: 'Priya Nair',
    temporalWindow: 'Weekday deploy window 10:00–11:00 UTC',
  },
  {
    id: 'mem-e-04',
    type: 'experience',
    incidentId: 'INC-2033',
    dayOffset: 33,
    timestamp: '2026-10-22T02:45:00Z',
    service: 'auth-gateway',
    severity: 'P1',
    title: 'JWKS cache cold stampede after key rotation',
    symptoms:
      'auth-gateway returning 401 Invalid Signature intermittently for 12% of API calls. Upstream IdP logs showing 9,400 req/min to /.well-known/jwks.json.',
    content:
      'INC-2033 (P1, 2026-10-22, MTTR 28 min): Automated RSA signing key rotation happened at 02:30 UTC. auth-gateway pods had JWKS TTL=0 fallback on unknown kid, so every incoming request missed cache and hammered the IdP, triggering 429s from the IdP itself. Dead-end: disabling token signature verification briefly was rejected by security guardrails. Verified fix: add single-flight mutex around JWKS refresh + 60s negative cache + pre-publish new kid 24h before activating signing.',
    rootCause: 'Missing single-flight deduplication on JWKS cache miss caused self-DDoS against IdP after key rotation.',
    verifiedFix: [
      'Temporarily pin previous kid alongside new kid in auth-gateway env fallback',
      'Enable single-flight JWKS refresh mutex so only 1 goroutine/pod fetches /.well-known/jwks.json',
      'Set 15-minute warm cache with stale-while-revalidate for 5 minutes',
      'Verify IdP RPS drops back under 15 req/min',
    ],
    deadEnds: [
      'Increasing auth-gateway pod count amplified outbound traffic to the IdP and prolonged the 429 rate-limit ban',
    ],
    entities: ['auth-gateway', 'jwks', '401', 'key-rotation', 'cache-stampede', '429'],
    tags: ['p1', 'auth', 'cache-stampede'],
    mttrMinutes: 28,
    engineer: 'Aisha Khan',
    temporalWindow: '02:30 UTC automated key rotation window',
  },
  {
    id: 'mem-e-05',
    type: 'experience',
    incidentId: 'INC-2041',
    dayOffset: 44,
    timestamp: '2026-11-02T14:11:00Z',
    service: 'payments-api',
    severity: 'P0',
    title: 'Second Friday 14:11 UTC PgBouncer saturation (prepared statements)',
    symptoms:
      'payments-api 502 spike + "ERROR: prepared statement s_14 already exists" + PgBouncer cl_waiting=214. Started 11 min after invoice_sync cron.',
    content:
      'INC-2041 (P0, 2026-11-02 14:11 UTC, MTTR 19 min): Faster diagnosis because team remembered INC-2011! Prisma client upgrade re-enabled prepared statements by default behind PgBouncer transaction pooling, causing leaked server sessions that starved the pool right when invoice-cron kicked off at 14:00 UTC. Dead-end: bumping PgBouncer max_client_conn without fixing pgbouncer=true DSN flag only delayed saturation by 4 minutes. Verified fix: append ?pgbouncer=true&connection_limit=10 to DATABASE_URL and set prepare_threshold=0.',
    rootCause: 'ORM upgrade re-enabled prepared statements over PgBouncer transaction pooling, leaking backend slots during invoice-cron burst.',
    verifiedFix: [
      'Append ?pgbouncer=true&connection_limit=10 to payments-api DATABASE_URL secret',
      'Throttle invoice-cron concurrency to 4 during active triage',
      'Run PgBouncer PAUSE ledger_db; RESUME ledger_db; to cleanly drop wedged prepared statements',
      'Add CI guard blocking any PR touching DATABASE_URL without pgbouncer=true',
    ],
    deadEnds: [
      'Raising max_client_conn to 800 without setting pgbouncer=true only delayed crash by 4 minutes and increased DB OOM risk',
    ],
    entities: ['payments-api', 'ledger-db', 'pgbouncer', 'invoice-cron', '502', 'prepared-statement', '14:00-utc', 'friday'],
    tags: ['p0', '502', 'pgbouncer', 'prepared-statement'],
    mttrMinutes: 19,
    engineer: 'Marcus Chen',
    temporalWindow: 'Friday 14:00–14:30 UTC (11 min after invoice_sync)',
  },
  {
    id: 'mem-e-06',
    type: 'experience',
    incidentId: 'INC-2052',
    dayOffset: 56,
    timestamp: '2026-11-14T18:05:00Z',
    service: 'checkout-worker',
    severity: 'P1',
    title: 'Double-charge risk from non-idempotent Kafka rebalance',
    symptoms:
      'checkout-worker consumer lag oscillating. Duplicate charge warnings fired in Datadog: "idempotency_key collision ignored" and 14 orphan pending captures.',
    content:
      'INC-2052 (P1, 2026-11-14, MTTR 26 min): Slow downstream card processor calls (>35s) exceeded Kafka max.poll.interval.ms (30s), triggering endless consumer group rebalances. Because offset commit happened after side-effects without a DB uniqueness guard on refund jobs, 3 retries executed twice. Verified fix: raise max.poll.interval.ms to 120000, enforce 15s HTTP timeout on processor adapter, and check idempotency table BEFORE calling upstream PSP.',
    rootCause: 'PSP latency > Kafka max.poll.interval.ms caused rebalance loops and duplicate job execution.',
    verifiedFix: [
      'Set downstream PSP client timeout to 15s (fail fast before 30s Kafka poll timeout)',
      'Increase max.poll.interval.ms=120000 and max.poll.records=10 on checkout-worker',
      'Reconcile 14 orphan captures using scripts/reconcile-pending.ts --dry-run=false',
    ],
    deadEnds: [
      'Manually resetting Kafka consumer offsets to latest skipped 340 legitimate paid checkouts',
    ],
    entities: ['checkout-worker', 'kafka', 'rebalance', 'idempotency', 'timeout', 'duplicate'],
    tags: ['p1', 'kafka', 'idempotency'],
    mttrMinutes: 26,
    engineer: 'Daniel Park',
    temporalWindow: 'Peak evening checkout traffic',
  },
  {
    id: 'mem-e-07',
    type: 'experience',
    incidentId: 'INC-2064',
    dayOffset: 68,
    timestamp: '2026-11-26T14:09:00Z',
    service: 'payments-api',
    severity: 'P1',
    title: 'Third invoice_sync collision — PgBouncer wait alert caught early',
    symptoms:
      'PgBouncer cl_waiting crossed 110 at 14:09 UTC. payments-api p95 climbed to 2.8s with intermittent 502s. Error log: "pool timeout: failed to retrieve a connection".',
    content:
      'INC-2064 (P1, 2026-11-26 14:09 UTC, MTTR 11 min): Recall of INC-2011 and INC-2041 cut triage down to 11 minutes! Root cause: HPA autoscaled payments-api from 12 to 28 pods during Black Friday promo, multiplying DB_POOL_MAX=12 to 336 concurrent slots just as invoice-cron hit 14:00 UTC. Dead-end skipped immediately (did NOT restart pods!). Verified fix: enabled global pool budget (DB_POOL_MAX=6 when replicas > 20) and shifted invoice-cron schedule to 04:00 UTC off-peak.',
    rootCause: 'HPA scaling payments-api to 28 pods multiplied per-pod pool connections past PgBouncer budget during invoice-cron window.',
    verifiedFix: [
      'Cap total pod connections via formula DB_POOL_MAX = floor(220 / maxReplicas) -> set to 6',
      'Throttled invoice-cron immediately to concurrency=2',
      'Gradually drained excess waiting clients without pod restart',
      'Confirmed p95 recovered from 2.8s to 135ms in 4 minutes',
    ],
    deadEnds: [
      'Remembered from INC-2011: explicitly skipped rolling pod restart and vertical DB CPU bump',
    ],
    entities: ['payments-api', 'ledger-db', 'pgbouncer', 'hpa', 'invoice-cron', '502', 'connection-timeout', '14:00-utc'],
    tags: ['p1', '502', 'hpa', 'pool-budget'],
    mttrMinutes: 11,
    engineer: 'Priya Nair',
    temporalWindow: '14:00–14:25 UTC (9 min after invoice_sync)',
  },
  {
    id: 'mem-e-08',
    type: 'experience',
    incidentId: 'INC-2073',
    dayOffset: 76,
    timestamp: '2026-12-04T12:20:00Z',
    service: 'webhook-dispatcher',
    severity: 'P2',
    title: 'TLS handshake stall from unclosed Keep-Alive agents',
    symptoms:
      'webhook-dispatcher event loop lag >450ms, socket hang up errors, file descriptors climbing to 64k limit on worker pods.',
    content:
      'INC-2073 (P2, 2026-12-04, MTTR 14 min): A new custom axios client instantiated per merchant webhook call bypassed Node global https.Agent pooling, leaking TIME_WAIT sockets and exhausting pod file descriptors. Verified fix: reuse singleton https.Agent({ keepAlive: true, maxSockets: 64, timeout: 5000 }) and recycle pods one-by-one.',
    rootCause: 'Per-request https.Agent creation leaked sockets and exhausted worker pod file descriptors.',
    verifiedFix: [
      'Patch webhook sender to reuse singleton keepAlive https.Agent (maxSockets: 64)',
      'Set explicit socket timeout: 5000ms and destroy() on abort',
      'Roll pods sequentially (maxUnavailable=1) to reclaim leaked FDs',
    ],
    deadEnds: [
      'Increasing ulimit -n only delayed FD exhaustion by 90 minutes',
    ],
    entities: ['webhook-dispatcher', 'socket', 'keep-alive', 'file-descriptor', 'timeout'],
    tags: ['p2', 'node', 'sockets'],
    mttrMinutes: 14,
    engineer: 'Sofia Morales',
    temporalWindow: 'Gradual leak over 6 hours after deploy',
  },
  {
    id: 'mem-e-09',
    type: 'experience',
    incidentId: 'INC-2082',
    dayOffset: 84,
    timestamp: '2026-12-12T08:50:00Z',
    service: 'invoice-cron',
    severity: 'P1',
    title: 'Replica lag spike caused stale settlement payouts',
    symptoms:
      'invoice-cron flagged 23 mismatch warnings: "ledger balance delta != 0". Read-replica replication lag hit 48s.',
    content:
      'INC-2082 (P1, 2026-12-12, MTTR 15 min): Large bulk backfill job saturated WAL replay on read-replica-1. invoice-cron blindly read stale balances and generated warning holds. Verified fix: add pre-flight guard checking pg_last_wal_replay_lsn() lag < 5s before starting settlement batch, otherwise auto-defer 10 minutes.',
    rootCause: 'invoice-cron executed settlement balance checks against a lagging read-replica (48s behind primary).',
    verifiedFix: [
      'Abort current dry-run settlement batch before payout commit',
      'Wait for pg_stat_replication lag < 5s (or route reconciliation read to primary with statement_timeout=15s)',
      'Enable automatic replica-lag circuit breaker in invoice-cron header',
    ],
    deadEnds: [
      'Manually re-running invoice-cron immediately doubled the stale balance hold warnings',
    ],
    entities: ['invoice-cron', 'ledger-db', 'replica-lag', 'settlement', 'wal'],
    tags: ['p1', 'replication', 'cron'],
    mttrMinutes: 15,
    engineer: 'Daniel Park',
    temporalWindow: 'Immediately following bulk DB backfill',
  },

  // ---- SYNTHESIZED OBSERVATIONS / MENTAL MODELS (Produced by Hindsight reflect()) ----
  {
    id: 'mem-o-01',
    type: 'observation',
    dayOffset: 45,
    timestamp: '2026-11-03T10:00:00Z',
    service: 'payments-api',
    title: 'Mental Model: payments-api × PgBouncer Saturation Rule',
    content:
      'Synthesized from INC-2011 & INC-2041: 100% of payments-api 502 storms near 14:00 UTC trace back to PgBouncer connection slot starvation, NOT CPU/memory. Pod count × DB_POOL_MAX must stay strictly below 260 slots to leave headroom for invoice-cron. Never rolling-restart all payments-api pods during saturation.',
    entities: ['payments-api', 'ledger-db', 'pgbouncer', 'invoice-cron', '502'],
    tags: ['mental-model', 'reflect', 'reliability'],
    author: 'Hindsight Reflect',
    severity: 'MODEL',
  },
  {
    id: 'mem-o-02',
    type: 'observation',
    dayOffset: 70,
    timestamp: '2026-11-28T12:00:00Z',
    service: 'webhook-dispatcher',
    title: 'Mental Model: Merchant Burst & Retry Safety',
    content:
      'Synthesized from INC-2019 & INC-2073: webhook-dispatcher failures cascade globally whenever retries lack jitter or sockets lack pooling. Always isolate per-merchant rate limits (≤25 rps), use exponential backoff with full jitter, and NEVER run Redis FLUSHDB on BullMQ retry keys.',
    entities: ['webhook-dispatcher', 'redis', 'bullmq', 'retry', 'jitter'],
    tags: ['mental-model', 'reflect', 'webhooks'],
    author: 'Hindsight Reflect',
    severity: 'MODEL',
  },
];

// Preset live outage scenarios for the 60-second War-Room demo
export const INCIDENT_PRESETS = [
  {
    id: 'preset-502',
    label: 'payments-api 502 Storm (Friday 14:14 UTC)',
    service: 'payments-api',
    severity: 'P0',
    timestamp: '2026-12-19T14:14:00Z',
    alertText: `[ALERT P0] payments-api-prod | 2026-12-19 14:14 UTC (Friday)
Envoy upstream_reset: 502 Bad Gateway rate jumped to 31.4% (p99: 9.8s)
Pods scaled via HPA: 24 / 30 active (DB_POOL_MAX=16 per pod)
Error logs:
  ERROR [node-postgres] Connection terminated due to connection timeout (5000ms)
  ERROR [pgbouncer] sorry, too many clients already (cl_waiting=187)
  WARN  [prisma] prepared statement "s_9" already exists
Context: invoice_sync cron triggered 14 minutes ago.`,
  },
  {
    id: 'preset-webhook',
    label: 'Redis OOM & Webhook 429 Retry Flood',
    service: 'webhook-dispatcher',
    severity: 'P1',
    timestamp: '2026-12-19T16:22:00Z',
    alertText: `[ALERT P1] webhook-dispatcher-prod | Redis Cluster OOM
Queue depth: bullmq:webhook-retry = 214,800 pending jobs
Error logs:
  ReplyError: OOM command not allowed when used memory > 'maxmemory'
  HTTP 429 Too Many Requests from merchant=acmefreight.com (retry every 2000ms)
Recent deploy: PR #941 adjusted webhook retry interval to fixed 2s.`,
  },
  {
    id: 'preset-lock',
    label: 'Checkout Writes Frozen (DB Migration Lock)',
    service: 'ledger-db',
    severity: 'P0',
    timestamp: '2026-12-19T10:08:00Z',
    alertText: `[ALERT P0] ledger-db-primary | Checkout INSERT latency > 30,000ms
Conversion drop: -89% over last 4 minutes
pg_stat_activity:
  78 active sessions waiting on AccessExclusiveLock / ShareLock on table "ledger_entries"
Recent deploy: db-migrator job started CREATE INDEX idx_ledger_region ON ledger_entries(region, created_at).`,
  },
  {
    id: 'preset-auth',
    label: 'Auth 401 Spike After Key Rotation',
    service: 'auth-gateway',
    severity: 'P1',
    timestamp: '2026-12-19T02:34:00Z',
    alertText: `[ALERT P1] auth-gateway-prod | 401 Unauthorized rate = 14.2%
Error logs:
  InvalidTokenError: signature verification failed (unknown kid="k-2026-12b")
  IdP client WARN: GET /.well-known/jwks.json -> 429 Too Many Requests (8,200 rpm)
Context: Scheduled RSA signing key rotation ran at 02:30 UTC.`,
  },
];

// Preset PR diffs for Pre-Flight Risk Radar (Proactive deploy guard!)
export const PR_PRESETS = [
  {
    id: 'pr-pool',
    title: 'PR #1084: Increase payments-api DB_POOL_MAX to 25 for holiday peak',
    service: 'payments-api',
    author: 'alex.rivera',
    diff: `--- a/k8s/payments-api/configmap.yaml
+++ b/k8s/payments-api/configmap.yaml
@@ -12,4 +12,4 @@ data:
-  DB_POOL_MAX: "8"
+  DB_POOL_MAX: "25"
   HPA_MAX_REPLICAS: "26"
-  DATABASE_URL: "postgres://pgbouncer:6432/ledger?pgbouncer=true"
+  DATABASE_URL: "postgres://pgbouncer:6432/ledger"`,
  },
  {
    id: 'pr-index',
    title: 'PR #1091: Add composite index on ledger_entries for finance export',
    service: 'ledger-db',
    author: 'maya.patel',
    diff: `--- a/migrations/20261219_add_export_idx.sql
+++ b/migrations/20261219_add_export_idx.sql
@@ -1,1 +1,2 @@
+CREATE INDEX idx_ledger_export_lookup
+  ON ledger_entries (merchant_id, currency, created_at);`,
  },
  {
    id: 'pr-webhook',
    title: 'PR #1097: Speed up failed webhook retries to 2s flat delay',
    service: 'webhook-dispatcher',
    author: 'jordan.lee',
    diff: `--- a/src/queues/webhookRetry.ts
+++ b/src/queues/webhookRetry.ts
@@ -8,5 +8,4 @@ export const retryConfig = {
   attempts: 12,
-  backoff: { type: 'exponential-jitter', delay: 30000, maxDelay: 3600000 },
-  perMerchantRps: 25,
+  backoff: { type: 'fixed', delay: 2000 },
 };`,
  },
  {
    id: 'pr-safe',
    title: 'PR #1102: Update PDF receipt footer tax disclaimer copy',
    service: 'invoice-cron',
    author: 'elena.gomez',
    diff: `--- a/templates/receipt-footer.hbs
+++ b/templates/receipt-footer.hbs
@@ -3,2 +3,2 @@
-<p>NovaPay Payments Inc. — Receipt generated automatically.</p>
+<p>NovaPay Payments Inc. — Retain this receipt for your FY2026 tax records.</p>`,
  },
];

// Historical MTTR progression for the Learning Curve chart
export const LEARNING_CURVE_BASELINE = [
  { incident: 'INC-2011', day: 6, label: 'D6', mttr: 52, accuracy: 24, memoriesUsed: 3, note: 'Cold start — restarted pods (+22m wasted)' },
  { incident: 'INC-2019', day: 14, label: 'D14', mttr: 44, accuracy: 38, memoriesUsed: 4, note: 'Learned Redis retry storm dead-end' },
  { incident: 'INC-2027', day: 24, label: 'D24', mttr: 31, accuracy: 52, memoriesUsed: 5, note: 'Captured non-concurrent index lock' },
  { incident: 'INC-2033', day: 33, label: 'D33', mttr: 28, accuracy: 61, memoriesUsed: 6, note: 'JWKS single-flight pattern stored' },
  { incident: 'INC-2041', day: 44, label: 'D44', mttr: 19, accuracy: 78, memoriesUsed: 7, note: 'Recalled INC-2011! Skipped pod restart' },
  { incident: 'INC-2052', day: 56, label: 'D56', mttr: 26, accuracy: 74, memoriesUsed: 9, note: 'New domain (Kafka rebalance)' },
  { incident: 'INC-2064', day: 68, label: 'D68', mttr: 11, accuracy: 91, memoriesUsed: 10, note: 'Mental model caught HPA pool math' },
  { incident: 'INC-2073', day: 76, label: 'D76', mttr: 14, accuracy: 86, memoriesUsed: 11, note: 'Keep-alive singleton fix stored' },
  { incident: 'INC-2082', day: 84, label: 'D84', mttr: 15, accuracy: 89, memoriesUsed: 12, note: 'Replica lag circuit breaker added' },
];
