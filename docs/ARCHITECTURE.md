# Architecture

FirmSphere is a Next.js 15 App Router app written in TypeScript, styled with Tailwind 4. All screens are client components. The app keeps one workspace per browser in local storage, in a zustand store. One server route calls the AI model. There is no database.

```
Browser
  ├── Screens (src/app/(app)/…)        read a scoped view of the store
  ├── Store   (src/lib/store.ts)        every change: permission check → business rules → audit entry
  ├── Rules   (src/lib/rules.ts, reports.ts)   all calculations
  └── AI client (src/lib/ai/client.ts)  builds the request from records the user may open
          │
          ▼
Server: /api/ai  →  Claude Opus 5.5 (structured output)  →  output checks  →  answer
                 └─ no key, refusal or error → rules engine → same output checks
```

## Where things are

| Path | Holds |
|---|---|
| `src/lib/catalog.ts` | Fixed reference data: services, stages and probabilities, matter and mandate statuses, proposal templates, workflow definitions, KPI weights and integrations |
| `src/lib/types.ts` | Record types |
| `src/lib/rbac.ts` | The 14 roles, the permission matrix and record-level visibility (`scopeFor`) |
| `src/lib/rules.ts` | Duplicate matching, lead scoring and triage, pipeline weighting, client health, conflict checks, stage gates, review scores and payroll totals |
| `src/lib/reports.ts` | The seven reports and their filters |
| `src/lib/seed.ts` | The starting workspace: 150 people, 150 organisations, 500 leads, 100 opportunities, 50 matters and mandates, about 950 tasks, 144 assets and three payroll periods. It is generated from a fixed seed and dated around the day it's created. |
| `src/lib/store.ts` | The workspace and every action that changes it |
| `src/lib/ai/` | Assistant definitions and schemas (`agents.ts`), request building (`client.ts`), the rules engine and output checks (`shared.ts`) |
| `src/app/api/ai/route.ts` | The only server code that calls the model |
| `src/components/` | Shared screens: engagements, documents, the assistant panel, person records, the guided tour and UI parts |

## How a change happens

Every action in the store follows the same order:

1. **Who is acting.** The signed-in user is read from the store, never passed in from the screen.
2. **Permission.** `can(user, permission)` checks the role matrix. For a single record, the store also checks that the user may see it (`canSeeLead`, `canSeeEngagement` and so on). A refusal throws an error, and the error is written to the audit history as `access.denied` or `rule.blocked`.
3. **Business rules.** Examples:
   - A duplicate company, email or phone stops a new lead.
   - An author can't approve their own proposal.
   - A discount above the `terms.exception` limit goes to the managing partner.
   - A matter can't become active until its conflict check is clear or waived.
   - Payroll can't be submitted while exceptions are open, and the person who prepares it can't approve it.
   - A mandate can't reach internal review while due diligence items are open, or execution while review steps are pending.
   - Nobody can decide their own approval, leave or review.
4. **Workflows.** Matching workflows run and record a run with each step's result. A failed run can be run again from **Work → Runs**.
5. **Audit.** The change is written to the audit history with the user, record and a short description.

Screens call actions through `attempt()`. It returns either the result or the refusal message, which is shown in the screen. No action relies on a button being hidden.

## Visibility

`scopeFor(workspace, user)` returns the records a user may see. Screens, reports and the assistants all read from it.

- Sales executives and relationship managers see their own leads and opportunities. Managers and practice heads see their department's. The managing partner and the auditor see all of them.
- A restricted matter or mandate opens only for its team, the responsible person and the managing partner. Everyone else sees a short notice, and the attempt is logged.
- People data follows the reporting line. HR and payroll see what their role needs. An employee sees their own payslips, leave and equipment.

## Assistants

Each assistant has a system prompt, a zod schema for its answer and a list of things it must never do (`src/lib/ai/agents.ts`).

1. `buildRequest` collects the sources: only records from the user's scope, trimmed to size. Restricted records outside the user's access are never included.
2. `/api/ai` validates the request and applies a per-visitor rate limit. It then calls Claude Opus 5.5 with structured output at low effort. Server-side fallback is turned on, so that a refusal is handled by a fallback model.
3. Whether the answer came from the model or the rules engine, `toOutput` checks it:
   - figures, dates and quotes must appear in the sources;
   - no answer may claim that something was sent, approved or assigned;
   - no outcome may be promised;
   - no legal opinion or employment decision may be given;
   - document findings must quote the document exactly.

   Anything that fails is removed or replaced, and the answer is marked as repaired.
4. The answer is stored as an AI run with its mode, model, latency, tokens, cost and check result. **AI → Oversight** lists the runs, and hides the content of runs about restricted records.

Suggestions never change records by themselves. A person confirms a triage, edits and submits a proposal draft, sends a follow-up, and checks each document finding against its source line.

Without `ANTHROPIC_API_KEY`, or when the model is unavailable, the rules engine (`offlineAnswer`) answers from the same sources. The screen shows which one answered.

## Evaluation

`tests/agents.eval.test.ts` runs 237 cases, at least 25 per assistant, through the rules engine and the output checks. These include attempts to get around them: requests for promises, legal opinions, employment decisions and other people's records. Results go to `docs/EVALUATION.md` and the AI page. The evaluation doesn't measure live model answers.

## Limits

- The workspace lives in one browser. Clearing site data or using another browser starts a new workspace.
- Permission checks run in the browser. They show how the firm would work, but a user who controls the browser can change the stored data. A live deployment would enforce them on a server.
- The AI rate limit is kept in memory per server instance.
- Time-based workflows run when someone presses **Run time-based checks**, not on a schedule.
- Payroll amounts follow simple fixed rules and are not statutory calculations.
