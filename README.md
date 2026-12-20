# DejaOps — Incident & Release Guardian with Institutional Memory

> Your engineering team's memory. Your next incident's advantage.

**DejaOps** is an incident response and pull-request risk analysis application built with React 18, TypeScript, Vite 6, Tailwind CSS 3, Recharts, Express 4, the official [`@vectorize-io/hindsight-client`](https://github.com/vectorize-io/hindsight) SDK, and the xAI Grok Responses API.

Stateless LLMs forget every outage as soon as the thread closes. DejaOps keeps persistent [agent memory](https://vectorize.io/what-is-agent-memory) powered by [Hindsight](https://hindsight.vectorize.io/) so teams remember confirmed root causes, verified fixes, and failed approaches (**dead ends**) across both live incidents and code reviews.

---

## Core Capabilities

- **War-Room (Reactive Incident Response)**
  - Side-by-side comparison between a stateless model diagnosis and a memory-backed diagnosis.
  - **Dead-End Blocking:** Highlights previously attempted fixes that failed or worsened an outage (for example, rolling-restarting `payments-api` pods during PgBouncer saturation).
  - **Confirmed Facts vs. Hypotheses:** Separates observed evidence from inferences to verify.
  - **Actionable Runbook:** Ordered steps with preconditions, risks, rollback guidance, verification checks, and one-click copy buttons.
  - **Memory Time-Machine:** Scrub from **Day 1** → **Week 1** → **Month 1** → **Month 2** → **Live Now** to replay stored memory state.
  - **Resolve & Teach:** Slide-over drawer requiring explicit human confirmation before calling `retain()` and optionally refreshing the service playbook via `reflect()`.

- **Pre-Flight Radar (Proactive PR Risk Scanner)**
  - Scans PR diffs against historical outages using a documented **0–100 risk rubric**:
    - Reproduces known historical outage pattern (0–40 pts)
    - Reintroduces failed fix / removed guardrail (0–25 pts)
    - High-blast-radius infra / schema / traffic change (0–20 pts)
    - Semantic / entity overlap with prior incidents (0–15 pts)
  - Verdict thresholds: `75–100` **BLOCK DEPLOY**, `40–74` **CAUTION**, `0–39` **GO** *(advisory recommendation only — does not block CI/CD pipelines unless integrated)*.
  - Categorized interactive pre-deployment checklist with completion tracking.

- **Memory Brain (Observability & Synthesis)**
  - Interactive SVG **Entity-Incident Knowledge Graph** connecting services, incidents, mental models, dead ends, root causes, fixes, and engineers.
  - **Learning Curve** (Recharts) plotting MTTR, baseline recall reference, and service recurrence trends.
  - **Service Playbooks (`reflect()`):** Synthesizes recurring root causes, risk windows, failure patterns, and recommended playbooks per service.
  - **Memory Explorer & API Operation Log:** Filter memories by type (`world`, `experience`, `observation`) and origin (`sample`, `user`, `hindsight-cloud`), and inspect `recall()`, `retain()`, and `reflect()` calls.

---

## Architecture

```mermaid
flowchart LR
    UI["React + TypeScript + Vite UI<br/>(Landing • War-Room • Pre-Flight Radar • Memory Brain)"] -->|REST /api/*| API["Express 4 API Server<br/>(server/index.js)"]
    API --> MEM["MemoryEngine<br/>(server/memoryEngine.js)"]
    API --> LLM["LLMEngine<br/>(server/llmEngine.js)"]
    MEM -->|Cloud Mode| HS["Vectorize Hindsight API<br/>retain() • recall() • reflect()"]
    MEM -->|Local Mirror| JSON["data/memory-store.json"]
    LLM -->|Live Mode| XAI["xAI Grok Responses API<br/>POST /v1/responses"]
```

---

## Quick Start

```bash
npm install
npm run dev
```

- **Frontend:** `http://localhost:5173`
- **Backend API:** `http://localhost:3001`

Out of the box, DejaOps loads a **synthetic NovaPay fintech dataset** (14 baseline memories across 90 days, 4 outage presets, and 4 PR presets) so you can explore the full workflow immediately.

- **Start Empty** clears only local synthetic sample records (user-created records and remote Hindsight Cloud banks are never deleted).
- **Reset Demo** restores the baseline sample records while preserving user-created records.

---

## Environment Configuration

Copy `.env.example` to `.env` (never commit `.env` — credentials stay backend-only):

```env
PORT=3001

# xAI Grok API (https://console.x.ai/)
XAI_API_KEY=
XAI_MODEL=grok-4.7

# Vectorize Hindsight Cloud (https://hindsight.vectorize.io/)
HINDSIGHT_BASE_URL=https://api.hindsight.vectorize.io
HINDSIGHT_API_KEY=
HINDSIGHT_BANK_ID=
```

When cloud keys are omitted or unavailable, DejaOps falls back to its local JSON mirror and deterministic local rules without silently substituting another LLM provider.

---

## Backend API Endpoints

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Server liveness & uptime |
| `GET` | `/api/bootstrap` | Initial state, presets, graph, and learning curve |
| `GET` | `/api/status` | Memory and LLM connection status |
| `POST` | `/api/triage` | Recall memories and analyze an active incident |
| `POST` | `/api/resolve` | Persist a confirmed incident resolution (`retain()` + optional `reflect()`) |
| `POST` | `/api/scan-pr` | Score a PR diff against historical outages (0–100 rubric) |
| `POST` | `/api/reflect` | Synthesize a service mental model / playbook |
| `POST` | `/api/memories/search` | Search and filter stored institutional memories |
| `POST` | `/api/memories/:id/retry-sync` | Retry syncing a local record to Hindsight Cloud |
| `POST` | `/api/demo/reset` | Restore synthetic sample records (preserves user records) |
| `POST` | `/api/demo/clear` | Clear synthetic sample records only (remote bank untouched) |
| `POST` | `/api/config/test` | Verify Hindsight Cloud and xAI Grok connectivity |

---

## Build & Typecheck

```bash
npm run typecheck
npm run build
npm start
```

---

## Resources

- [Hindsight GitHub Repository](https://github.com/vectorize-io/hindsight)
- [Hindsight Documentation](https://hindsight.vectorize.io/)
- [What Is Agent Memory (Vectorize)](https://vectorize.io/what-is-agent-memory)
