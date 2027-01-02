# Backend documentation

Start here. This folder holds every backend-specific document. Project-wide sources stay in the repository's `docs/` folder because the mobile app and admin panel use them too; they are linked below so everything is reachable from this page.

## In this folder

| File                                                       | What it is                                                                                                                | When to read it                   |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| [handoff.md](handoff.md)                                   | Current state of the code: branches, commits, stack, modules, test helpers, rules, pitfalls, gates                        | First, before any task            |
| [implementation-plan.md](implementation-plan.md)           | Agreed decisions, conventions, open decisions and the 46-task map with status                                             | To see where a task fits          |
| [backend-architecture.md](backend-architecture.md)         | Approved Phase 0 architecture: system layout, modules, login and playback, video pipeline, checkout, deployment, capacity | When designing a module           |
| [tasks/](tasks/)                                           | One file per task: a brief before work starts, an as-built record after review                                            | The task you are working on       |
| [tasks/task-05-job-queue.md](tasks/task-05-job-queue.md)   | Task 5 as built: job queue, runner, IST scheduler, and how to use them                                                    | Before writing any background job |
| [local-development.md](local-development.md)               | MongoDB Atlas setup and local API, jobs and migration commands                                                            | Before running local services     |
| [../README.md](../README.md)                               | How to run the API, jobs process and checks                                                                               | Local setup                       |
| [../src/core/clock/README.md](../src/core/clock/README.md) | Clock rule: no wall-clock reads outside `src/core/clock`                                                                  | Before writing time-based logic   |

## Project-wide sources (outside this folder)

| File                                                                                                             | What it is                                                                                                 |
| ---------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| [AGENTS.md](../../AGENTS.md)                                                                                     | Binding engineering rules: test-first, security, branching, coverage, definition of done                   |
| [docs/spec.md](../../docs/spec.md)                                                                               | Delivery phases 0–6 and their exit criteria. The source of truth for scope.                                |
| [SRS v1.3](<../../docs/Yoga Classes App — Software Requirements Specification (SRS) (1).md>)                     | Product behaviour for FR-001–136 and the non-functional requirements                                       |
| [docs/srs-signoff-plan.md](../../docs/srs-signoff-plan.md)                                                       | Acceptance evidence per FR range, decisions to close, implementation entry gate                            |
| [docs/decisions/phase-0.md](../../docs/decisions/phase-0.md)                                                     | Phase 0 confirmed decisions, validation results and open decisions                                         |
| [docs/decisions/payments-paytm.md](../../docs/decisions/payments-paytm.md)                                       | Final payment decision: Paytm Payment Gateway with the client's Paytm Business account                     |
| [docs/decisions/phase-0-client-decisions.md](../../docs/decisions/phase-0-client-decisions.md)                   | Owner-approved SRS v1.3 and Phase 1 rules (consent, retention, roles, sessions, OTP freshness, suspension) |
| [docs/decisions/cr-001-admin-email-password-login.md](../../docs/decisions/cr-001-admin-email-password-login.md) | CR-001: admin email and password sign-in alongside OTP                                                     |
| [Backend delivery spec](../../.kiro/specs/backend-delivery-plan/requirements.md)                                 | Full per-phase detail: what, where, how and when for every task, with acceptance criteria                  |

## Reading order for the implementation agent

1. `AGENTS.md`
2. [handoff.md](handoff.md)
3. [implementation-plan.md](implementation-plan.md)
4. The task's file in [tasks/](tasks/)
5. The relevant sections of [backend-architecture.md](backend-architecture.md), the backend delivery spec and the SRS

## Where new documents go

- **Task briefs and as-built records:** `backend/docs/tasks/task-NN-topic.md`.
- **Runbooks** (deploy, rollback, disaster recovery): `docs/runbooks/` at the repository root, as `AGENTS.md` requires. Add a link to each one here.
- **Decision records:** `docs/decisions/`, as `AGENTS.md` requires, even when the decision is backend-only.
- **API contract:** [generated OpenAPI JSON](../../docs/api/openapi.json).
