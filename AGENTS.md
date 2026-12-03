<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Second Brain

- Before major work: run `big-brain search abang-cebu-ai`.
- After major work: publish a handoff via `big-brain handoff abang-cebu-ai <file.json>`.

## Agent skills

For database migrations and notification tests, read [Supabase architecture](docs/database/supabase-architecture.md) and [CONTRIBUTING.md](CONTRIBUTING.md).

### Issue tracker

GitHub Issues in `hermarDev/Abang_Cebu_AI_Group2` via `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default five canonical labels (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context (`GLOSSARY.md` + `docs/adr/` at repo root). See `docs/agents/domain.md`.
