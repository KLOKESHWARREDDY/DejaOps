# DejaOps — Incident & Release Guardian with Institutional Memory

> **Hackathon Theme:** *AI Agents That Learn Using Hindsight*  
> **Memory Engine:** [Vectorize Hindsight](https://hindsight.vectorize.io/) (`@vectorize-io/hindsight-client`)  
> **LLM Support:** [Groq](https://groq.com/) (`openai/gpt-oss-120b` / `qwen/qwen3-32b`) + zero-key structured fallback

Stateless AI chatbots forget every outage the moment the Slack thread closes. **DejaOps** gives engineering teams **institutional memory** that compounds over time — turning yesterday's painful postmortem into today's 5-minute fix and tomorrow's blocked regression.

---

## Why DejaOps Stands Out

1. **Not Another Chatbot** — It is a dual-mode SRE command center:
   - **War-Room (Reactive):** Paste an outage alert/stack trace and watch a side-by-side **Before (Stateless LLM)** vs **After (DejaOps + Hindsight)** diagnosis.
   - **Pre-Flight Risk Radar (Proactive):** Scan pull request diffs *before* deploy and block changes that match past outages.
2. **Dead-End Blocking (Unique Innovation):** Most AI agents only suggest what to try. DejaOps remembers **what failed before and made outages worse** (e.g., *"Rolling-restarting `payments-api` pods triggered a reconnect storm that jumped 502s from 18% to 74%"*) and explicitly blocks teammates from repeating it.
3. **Visible Learning Curve ("Memory Time-Machine"):** Scrub the slider from **Day 1 (Cold Start)** → **Week 1** → **Month 1** → **Month 2** → **Live Now** and watch the exact same alert evolve from generic 20% confidence to pinpoint 95%+ root-cause diagnosis in real time.

---

## Architecture

```mermaid
flowchart LR
    UI["React + Vite + Tailwind UI<br/>(War-Room • Risk Radar • Memory Brain)"] -->|REST /api/*| API["Express API Server<br/>(server/index.js)"]
    API --> MEM["MemoryEngine<br/>(server/memoryEngine.js)"]
    API --> LLM["LLMEngine<br/>(Groq openai/gpt-oss-120b)"]
    MEM -->|Live Mode| HS["Vectorize Hindsight Cloud / Docker<br/>retain() • recall() • reflect()"]
    MEM -->|Zero-Key Fallback| LOCAL["Local Mirror Engine<br/>(data/memory-store.json + 4-way TEMPR)"]
```

---

## How Hindsight Memory Is Used

Hindsight is not bolted on — it is the **core brain** of DejaOps across all three primitives:

| Hindsight Primitive | Where DejaOps Uses It |
| :--- | :--- |
| **`retain()`** | When an engineer closes an incident in the War-Room (*"Resolve & Teach Hindsight"*), DejaOps persists the **confirmed root cause**, **verified runbook**, **dead-end anti-patterns**, **engineer**, **MTTR**, and **temporal window** into the team's Hindsight bank. |
| **`recall()`** | Every War-Room triage and Pre-Flight PR scan runs Hindsight retrieval (semantic, BM25 keyword, entity graph, and temporal correlation) to pull exact matching past incidents, architecture world facts, and mental models. The **4-Way TEMPR Recall Trace** exposes the live scores right in the UI. |
| **`reflect()`** | After retaining new incidents (or on-demand from the Memory Brain), DejaOps triggers `reflect()` to synthesize durable **Service Mental Models** (e.g., *"100% of `payments-api` 502 storms near 14:00 UTC trace to PgBouncer slot starvation, not CPU — keep `podCount × DB_POOL_MAX ≤ 260`"*). |

---

## Quick Start (Works Immediately — Zero Keys Required!)

```bash
npm install
npm run dev
```

Open **http://localhost:5173**!

Out of the box, DejaOps loads **NovaPay's realistic 90-day incident history** (14 memories: world facts, 9 real-style P0/P1/P2 postmortems, and 2 synthesized mental models) using its persistent Local Mirror Engine so judges can demo instantly without setup friction.

### Connect Live Hindsight Cloud & Groq (Recommended for Judging)

1. Copy `.env.example` to `.env` **or** click the **Settings icon** in the top-right corner of the app!
2. Register on [Hindsight Cloud](https://ui.hindsight.vectorize.io) and redeem promo code `MEMHACK1218` for **$50 free credits**.
3. Paste:
   - `HINDSIGHT_BASE_URL=https://api.hindsight.vectorize.io` (or `http://localhost:8888` for self-hosted Docker)
   - `HINDSIGHT_API_KEY=hsk_...`
   - `HINDSIGHT_BANK_ID=dejaops-novapay`
   - `GROQ_API_KEY=gsk_...`
4. Click **Test**, then **Seed Hindsight** to push all NovaPay memories directly into your live Hindsight Cloud bank via `retain()`.

---

## 60-Second Judge Demo Script

1. **0:00–0:15 (Problem + Before/After):** On **War-Room**, look at the `payments-api 502 Storm (Friday 14:14 UTC)` alert. Point to **Left (Stateless LLM)**: generic textbook steps that *literally recommend rolling-restarting pods*. Point to **Right (DejaOps + Hindsight)**: identifies PgBouncer saturation + `invoice_sync` correlation, **blocks the pod-restart dead-end**, and gives the exact runbook (`~8m` vs `~49m`).
2. **0:15–0:30 (Learning Curve):** Drag the **Memory Time-Machine** slider from **Live Now** back to **Day 1 (Cold Start)** — watch confidence drop and the warning disappear. Drag forward to **Month 2** and **Live Now** — watch it lock back onto the exact root cause!
3. **0:30–0:45 (Closed-Loop Learning + Proactive Radar):** Click **Resolve & Teach Hindsight** → commit a resolution → live `retain()` + `reflect()` fires. Switch to **Pre-Flight Radar** and click `PR #1084` — watch DejaOps return **BLOCK DEPLOY (Risk 94)** citing `INC-2011`, `INC-2041`, and `INC-2064`.
4. **0:45–1:00 (Memory Brain Proof):** Open **Memory Brain** → click a node in the **Entity-Incident Graph**, show the **MTTR Learning Curve** (`52m → 11m`), hit **Reflect**, and inspect the live **Hindsight API Trace**.

---

## Production Build

```bash
npm run typecheck
npm run build
npm start
```

The Express server serves both `/api/*` and the compiled `dist/` frontend on `http://localhost:3001`.
