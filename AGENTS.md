# Agent instructions

## Project scope
- v1 only: recreate clients' management-system documents (forms, registers, matrices, procedures) as editable in-app documents. See README.md.
- Do not add mission management, dashboards, approval workflows, CRM, notifications or billing.
- Templates are per-client JSON data (`seed/clients/<client>/templates`). Never hard-code a document code, column set, scale or threshold.
- Never put personal data (names, phone numbers, ID numbers, PINs) in seed data or tests.
- Reproduce source formulas as found; flag doubtful ones in template `notes`, do not fix them silently.

## Checks before reporting work done
- `npm test`, `npx tsc --noEmit`, `npm run build`.

## Working as a team (Claude orchestrates, Codex executes)
- Follow docs/TEAM_WORKFLOW.md when work is delegated through the `agent_team` bridge.
- Execution leads work only in their assigned worktree and do not commit, push or merge; the orchestrator integrates.
