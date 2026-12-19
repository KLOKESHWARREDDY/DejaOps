# How I Stopped My Incident Agent From Repeating Failed Fixes Using Hindsight

The first time our payments service started throwing 502s at 14:16 UTC on a Friday, an LLM told us to rolling-restart the pods. We did, and the error rate jumped from 18% to 74% because every pod reconnected to PgBouncer at once.

Two weeks later, the same pattern happened again. The model still had no idea the previous restart made things worse. That was the moment I stopped treating incident triage as a stateless prompt problem and built DejaOps around persistent memory.

## How the System Fits Together

DejaOps is an incident response and pre-deployment risk analyzer built with React, TypeScript, Express, the official `@vectorize-io/hindsight-client` SDK, and the xAI Grok Responses API. Instead of sending raw logs straight to a language model and throwing away the context when the chat closes, every interaction runs through a persistent memory layer backed by [Hindsight](https://hindsight.vectorize.io/).

There are two workflows wired to the same memory bank:

- **War-Room (reactive):** When an alert arrives, DejaOps calls `recall()` first, pulls past incidents and synthesized service playbooks, then hands both the live alert and the retrieved history to Grok. It displays a side-by-side view comparing what a stateless model suggests against what a memory-backed diagnosis recommends—specifically highlighting dead ends that failed before.
- **Pre-Flight Radar (proactive):** Before a pull request merges, DejaOps scans the git diff against the same memory bank and scores risk from 0 to 100 using an explicit 4-factor rubric: known outage pattern (40 pts), removed guardrail or failed fix (25 pts), blast radius (20 pts), and similarity to prior incidents (15 pts).

Closing the loop is intentional: a model's suggestion is never saved as truth. An engineer has to open the resolution drawer, enter the confirmed root cause and verification details, check a confirmation box, and submit. Only then does DejaOps call `retain()` and optionally trigger `reflect()` to update the service playbook.

## Why Blocking Dead Ends Mattered More Than Root Cause Guessing

Most writing about [Vectorize agent memory](https://vectorize.io/what-is-agent-memory) focuses on recalling facts accurately. What surprised me in DevOps workflows is that **remembering what failed** saves more time than remembering what succeeded.

During an outage, engineers and LLMs share the same bad instincts: restart the pods, bump vertical database CPU, raise `max_client_conn`, or flush a stuck Redis queue. Every one of those fixes sounds reasonable in a vacuum and caused a measurable regression in our test scenarios.

When I built the `retain()` path in `server/memoryEngine.js`, I separated `verifiedFix` and `deadEnds` as explicit fields alongside the incident narrative, root cause, affected service, MTTR, and temporal window. I also added content hashing so repeated submissions never pollute the bank with duplicate entries:

```javascript
const contentHash = hashContent(
  `${memoryInput.service}|${memoryInput.title}|${memoryInput.rootCause || ''}|${memoryInput.content}`
);

const existing = this.state.memories.find(
  (m) => m.contentHash === contentHash && m.type === (memoryInput.type || 'experience')
);
if (existing) {
  return { record: existing, duplicate: true, syncStatus: existing.syncStatus };
}
```

When cloud credentials are configured, the backend pushes the confirmed resolution straight to the [Hindsight GitHub](https://github.com/vectorize-io/hindsight) SDK client with tags and a deterministic `documentId`, while keeping a local JSON mirror so records are never lost during transient API failures:

```javascript
await this.ensureBank();
remoteResult = await this.client.retain(
  this.config.bankId,
  `${record.incidentId ? `[${record.incidentId}] ` : ''}${record.title}\n` +
    `Root Cause: ${record.rootCause}\n` +
    `Verified Fix: ${record.verifiedFix.join(' | ')}\n` +
    `Dead Ends to AVOID: ${record.deadEnds.join(' | ')}`,
  {
    context: `origin:user service:${record.service} severity:${record.severity} type:${record.type}`,
    timestamp: record.timestamp,
    documentId: record.id,
    tags: Array.from(new Set([...record.tags, `service:${record.service}`, 'origin:user'])),
  }
);
```

Notice `ensureBank()` runs first. It calls `getBankProfile()` and only creates the bank on a `404`—it never overwrites or deletes an existing bank's memories. That guardrail saved me from accidentally wiping test data during local resets.

## Being Honest About Recall Telemetry and Fallbacks

One design mistake I nearly made was faking telemetry when running offline. When `recall()` hits Hindsight Cloud, we request `trace: true` and `includeEntities: true`:

```javascript
const res = await this.client.recall(this.config.bankId, query, {
  budget: 'mid',
  trace: true,
  includeEntities: true,
});
```

When the cloud API isn't connected—for example, when someone uses an inference-scoped key by mistake or scrubs the Time-Machine slider back to Day 1 to inspect historical state—DejaOps falls back to a deterministic local mirror that computes concept overlap, keyword overlap, entity matching, and temporal window matching.

Rather than passing those local numbers off as official cloud scores, the API response explicitly sets `telemetrySource: 'local-approximation'`, and the UI badges them as local approximations. The same rule applies to the reasoning layer in `server/llmEngine.js`: when `XAI_API_KEY` isn't present or hits HTTP `429`, the response is clearly labeled `local-fallback` rather than silently routing to a different provider.

I also enforced a strict schema on xAI Grok's `/v1/responses` call using `text.format: { type: 'json_schema', strict: true }` so triage output separates `confirmedFacts`, `hypotheses`, and `uncertaintyNote`:

```javascript
const payload = {
  model: this.config.model,
  instructions,
  input,
  temperature,
  max_output_tokens: maxOutputTokens,
  store: false,
  text: {
    format: { type: 'json_schema', name: schemaName, strict: true, schema },
  },
};
```

Setting `store: false` keeps incident logs and stack traces from being persisted server-side on the model endpoint.

## Concrete Before-and-After Behavior

With the 14-record synthetic NovaPay incident dataset loaded, here is what happens on the same `payments-api` P0 alert (`sorry, too many clients already`, `cl_waiting=187`, Friday `14:14 UTC` right after `invoice_sync` starts):

- **At Day 1 (0 stored memories):** Recall returns zero matches. Confidence stays at 16%, no dead ends are flagged, and the estimated fix time matches the generic stateless baseline (~49 minutes). It suggests checking CPU and rolling-restarting pods.
- **At Live Now (full memory bank):** Recall retrieves prior incidents (`INC-2011`, `INC-2041`, `INC-2064`). DejaOps warns against rolling-restarting pods (which turned an 18% error rate into 74% previously) and raising `max_client_conn` without `?pgbouncer=true`. It surfaces the pool budget formula (`DB_POOL_MAX <= floor(220 / HPA_MAX_REPLICAS)`) and drops the estimated diagnosis window to ~10 minutes.
- **On Pre-Flight Radar:** Scanning `PR #1084` (which raises `DB_POOL_MAX` from `8` to `25` and strips `?pgbouncer=true`) scores **88 / 100 — BLOCK DEPLOY** with citations to all three prior outages. Scanning `PR #1102` (a receipt footer text change) scores **2 / 100 — GO**.

To be clear, Pre-Flight Radar is advisory—the UI explicitly states that a `BLOCK DEPLOY` verdict is a recommendation and does not halt a CI/CD pipeline unless wired into branch protection.

## What I Learned Building With Persistent Memory

1. **Store negative knowledge as a first-class field.** Dead ends are just as valuable as verified fixes. If you only store happy-path runbooks, the model still improvises dangerous shortcuts during incidents.
2. **Gate writes behind human confirmation.** Never retain an unverified LLM hypothesis as institutional memory. One bad assumption baked into memory compounds across every future incident and PR scan.
3. **Never blur live telemetry with local approximations.** Labeling fallback modes, API key scope errors, and synthetic datasets directly in the UI makes debugging dramatically faster—for instance, immediately surfacing when a Hindsight key is scoped to the inference API instead of the Cloud API.
4. **Make the bank safe by default.** Resetting demo data in the UI only clears records flagged `origin: 'sample'`; it never touches user-entered records or calls delete endpoints on the remote Hindsight bank.
5. **Pair `retain()` with `reflect()` and a rubric.** Raw incident logs help during live triage, while synthesized service playbooks (`reflect()`) and an explicit 0–100 scoring rubric keep PR reviews consistent and explainable.

Giving an incident agent memory changed the entire architecture from prompt engineering to feedback-loop engineering. Once your agent can recall what hurt you last Friday, the difference shows up immediately—both during outages and before the next risky diff ever gets merged.
