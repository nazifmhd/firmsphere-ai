# NEXVYRA FirmSphere AI

FirmSphere is one workspace for a corporate law and merchant banking firm. It runs the client lifecycle from the first enquiry to closed work. It also covers the firm's own people, pay and equipment.

- **Business development:** leads with duplicate checks and triage, opportunities through nine stages in two pipelines (stage probabilities and the due diligence stage are set in Administration), forecasts by month and by owner, proposals from approved templates with review and approval, and client records with contacts, renewals and history.
- **Professional work:** legal matters and merchant banking mandates, with conflict checks and waivers, documents, due diligence, review steps, key dates, time notes and restricted records.
- **Work and oversight:** tasks, team workload, approvals, 12 workflows with run history and retry, service levels with workflow performance, seven performance measures with reviews, coaching notes and improvement plans, and seven reports with CSV, Excel and PDF export.
- **People and operations:** the staff directory, leave, payroll with exceptions and a separate approver, payslips, assets with transfers between offices and a maintenance log, stock and purchases.
- **AI:** nine assistants. A person checks what each one suggests before it counts. There are oversight pages, usage limits and an evaluation.
- **Administration:** users, a role matrix, departments, integrations, settings, a trial data import and the audit history.

The app opens with a full workspace for **Veltrane Associates**, a firm with offices in Mumbai, New Delhi and Bengaluru. The firm and every person, client and record in it are fictional. Amounts are in rupees. Email, calendar, e-signature, payroll and the other integrations are not connected. Nothing is sent or filed anywhere.

## Quick start

```bash
npm install
npm run build
npm start            # http://localhost:3200
```

`npm run dev` starts a development server on the same port. Node 20.9 or later is required.

| Variable | Required | Purpose |
|---|---|---|
| `ANTHROPIC_API_KEY` | No | Turns on live AI (Claude Opus 5.5). Without it, the assistants answer through a built-in rules engine. Both paths use the same output checks. |
| `AI_RATE_LIMIT` | No | AI requests per visitor per 10 minutes (default 30). |

For local use, copy `.env.example` to `.env.local`. On Vercel, add the key as a **Sensitive** variable. Only the server route `/api/ai` reads it.

## Accounts

The workspace has 150 people. The sign-in page lists the 15 accounts below, and one click signs you in. You can also sign in with any person's email and the password `FirmSphere2026`.

| Account | Role | Starts at |
|---|---|---|
| Arvind Khanna | Managing partner | Firm overview |
| Meera Krishnan | Practice head, Corporate Legal | Their day |
| Rohan Malhotra | Practice head, Merchant Banking | Their day |
| Neha Kulkarni | Business development manager | Their day |
| Aarav Sharma | Relationship manager | Their day |
| Sanjana Iyer | Sales executive | Their day |
| Ishaan Deshmukh | Legal professional (partner) | Their day |
| Varun Bhatt | Merchant banking team | Their day |
| Farah Siddiqui | HR officer | Their day |
| Gopal Pillai | Payroll officer | Their day |
| Lakshmi Subramanian | Finance approver | Their day |
| Dev Chauhan | Inventory administrator | Their day |
| Devika Menon | Super administrator | Their day |
| Tara Joshi | Employee | Their day |
| Cyrus Daruwala | Auditor (read-only) | Firm overview |

**Administration → Roles** shows what each of the 14 roles can do. The store checks permissions on every action, not just by hiding buttons. A restricted matter or mandate opens only for its team, the responsible person and the managing partner. Blocked attempts are written to the audit history.

## Guided tour

The **Guided tour** button signs in as the right person and opens the right screen for each step. Steps tick off only once the work is really done.

1. **Enquiry to engagement** (14 steps). Sanjana records an enquiry for Halcyon Grid Storage, triages it, converts it and drafts a proposal. Meera approves the proposal and the client is won. Meera then opens the matter, and Ishaan runs the conflict check and checks the AI's reading of the term sheet. Neha reviews her team. Gopal prepares payroll and Lakshmi approves it. Dev assigns a laptop. Arvind asks for a management summary.
2. **When things go wrong** (14 steps). A duplicate lead, a restricted mandate, a discount above the limit, payroll submitted with open exceptions, a conflict and the managing partner's decision on it, a failed workflow and its retry, a permission boundary, a report export, a cross-record question, a coaching note, a trial import, AI oversight and the audit history.

To start again, open the guided tour and choose **Restore data**. Each browser has its own workspace. Its clock opens at 10:00 on the day it's created or restored, then runs in real time. After 20 hours the workspace restores itself.

## The assistants

| Assistant | Does | Can't do |
|---|---|---|
| Lead Intake Agent | Sorts a new enquiry and suggests a service, owner and next step | Assign anyone until a person confirms |
| Lead Qualification Agent | Prepares questions for the first call | Promise outcomes or quote fees |
| CRM Copilot | Summarises a record and suggests next steps | Show anything the user can't open |
| Follow-up Agent | Drafts a follow-up message | Send it; a person approves and sends it |
| Proposal Agent | Drafts a proposal from an approved template | Go beyond the discount limit, or promise a result or a regulator's approval |
| Document Intelligence Agent | Reads a document and quotes the lines behind each finding | Count a finding until a professional checks it against the source |
| Performance Intelligence Agent | Explains measures and suggests coaching topics | Recommend hiring, dismissal, promotion, pay or discipline |
| Knowledge Agent | Answers from the records the user can open | Reach restricted records outside the user's access |
| Management Reporting Agent | Writes a summary of the firm's numbers | Change any number. The figures come from the reports. |

Stage probabilities, conflict results, payroll totals, scores and report figures are always calculated by the rules in `src/lib/rules.ts` and `src/lib/reports.ts`, never by the model. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Tests

```bash
npm run typecheck
npm test                               # workflows, permissions, payroll and assistant evaluation
npm run build && npm run test:e2e      # browser tests, using Microsoft Edge
E2E_BASE_URL=https://example.com npm run test:e2e   # against a deployed site
```

`npm test` writes the evaluation results to [docs/EVALUATION.md](docs/EVALUATION.md) and to the AI page. The evaluation covers the rules engine and the output checks. It doesn't measure live model answers.

## How this differs from the blueprint

- **Data lives in the browser.** The blueprint describes a FastAPI and PostgreSQL backend. This build keeps one workspace per browser in local storage. Permissions and business rules run in the browser store rather than on a server, so they show how the firm would work but are not a security boundary.
- **Sign-in is simplified.** Every account shares one password and there is no single sign-on. Accounts with two-step sign-in turned on are asked for a six-digit code. No authenticator app is connected, so the code is shown on screen.
- **Integrations are not connected.** Email and calendar, single sign-on, payroll provider, accounting, telephony, business messaging, e-signature and document management each appear as "Not connected", with what they would need.
- **Payroll is illustrative.** Pay, deductions and payslips follow simple fixed rules. They are not statutory calculations, and the app makes no tax, labour-law or regulatory compliance claim.
- **Compliance is out of scope.** The app records conflict checks, approvals, restricted access and an audit history. It does not claim to meet SEBI, data-protection or any other regulatory requirement.
- **Scheduled reports and reminders** are saved with their schedule. Delivery is shown as not connected.
- **Workflows run inside the app.** Event-based workflows run when the event happens. Time-based checks run when someone presses **Run time-based checks**, not on a server timer.
- **Documents are text.** You add sample documents or paste text. There is no file storage, scanning or OCR.

## Before real use

A live firm would need a database, server-side accounts with single sign-on, and permission and business rules enforced on the server. It would also need its document repository, email, e-signature, payroll and accounting systems connected, and its own legal and compliance review of the retention, consent and audit settings.
