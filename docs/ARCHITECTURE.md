# Architecture — AI Trading Platform

Last updated: 2026-06-19

## High-Level System

```text
Market Collectors
        ↓
Supabase market_snapshots
        ↓
Independent Layer 1 Agents
        ↓
Supabase agent_outputs
        ↓
Dashboard Writer
        ↓
GitHub Pages Dashboard
```

## Architecture Documents

- **Backtest Engine — user manual and source of truth (v2.0, current):**
  [`docs/backtester-architecture/backtest-engine-architecture-v2.0.pdf`](backtester-architecture/backtest-engine-architecture-v2.0.pdf)
  (PDF, thirty landscape pages) and its editable source
  [`backtest-engine-architecture-v2.0.html`](backtester-architecture/backtest-engine-architecture-v2.0.html).
  A plain-English main guide for the reader — what the engine does, one historical day, what each test measures, how
  to read a result, how to operate it, what is still missing — followed by appendices that map each of its forty
  promises to the code and test that keep it. Every number is re-readable with
  `node scripts/check-backtest-engine-manual-claims.js`; evidence, figures and rebuild commands are in
  [`backtester-architecture/README.md`](backtester-architecture/README.md).
- **Backtest Engine — architecture, versions 1.0 and 1.1 (history, unchanged):**
  [`backtest-engine-architecture-v1.0.html`](backtester-architecture/backtest-engine-architecture-v1.0.html)
  and its rendered PDF. The technical document the v2.0 manual was rewritten from; kept so the derivation of every
  finding stays readable.

## Platform Components

### GitHub

GitHub is the single source of truth for:

- project state
- architecture
- decisions
- bugs
- logic documents
- workflow documentation
- workflow JSON exports
- dashboard code

### n8n

n8n is the execution engine.

It runs:

- Eco Events Collector
- USD Collector
- EUR Collector
- Gold Collector
- NQ Collector
- BTC Collector
- USD Layer 1 Agent
- EUR Layer 1 Agent
- Gold Layer 1 Agent
- NQ Layer 1 Agent
- BTC Layer 1 Agent
- Dashboard Writer
- Master Orchestrator

### Supabase

Supabase is the canonical data layer.

Key tables:

- `market_snapshots`
- `agent_outputs`
- `economic_events`

### GitHub Pages

GitHub Pages hosts the Layered Directional Command Dashboard.

The dashboard displays Layer 1 raw calls and, later, Layer 2 adjusted calls separately.

## Layer 1 Rules

Layer 1 agents are sealed raw directional agents.

They must not read:

- other Layer 1 agents
- dashboard output
- Layer 2 output
- pair synthesis from another agent

They may read only:

- their own logic document
- latest usable market snapshot

## Master Orchestrator

The Master Orchestrator should run every platform component sequentially.

Current intended order:

```text
Eco Events Collector
USD Collector
EUR Collector
Gold Collector
NQ Collector
BTC Collector
USD Layer 1 Agent
EUR Layer 1 Agent
Gold Layer 1 Agent
NQ Layer 1 Agent
BTC Layer 1 Agent
Dashboard Writer
```

## AI Development Environment

Target model:

```text
ChatGPT / Codex
        │
        ├── GitHub
        ├── n8n API / MCP
        ├── Supabase
        └── Netlify
```

The active dashboard host in this model is GitHub Pages, not Netlify.

ChatGPT is used for:

- architecture
- reasoning
- debugging
- documentation
- review

Codex is used for:

- implementation
- edits
- commits
- workflow JSON changes
- structured refactoring

## n8n Integration Strategy

Use the n8n API first because it is stable and production-oriented.

Use n8n MCP second if it improves AI workflow browsing and node-level editing.

Sensitive credentials must never be committed to GitHub.
