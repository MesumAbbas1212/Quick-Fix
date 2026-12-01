# QuickFix — agent briefing

This file exists so an AI assistant can become useful on this project in one
read. If you are that assistant: read this whole file before answering anything,
then answer from it and from the repository, and say when you do not know.

---

## 1. What the project is

QuickFix is a final year project: a marketplace that connects households in
Pakistan with local service workers (plumbers, electricians, carpenters,
cleaners, painters, gardeners, movers, appliance technicians). It replaces the
informal "ask a neighbour for a number" arrangement with a structured record —
a posted job, a formal application, an atomic assignment, a tracked execution
phase and a review that updates the worker's rating and rank.

The point of the project is not the listing. It is that the record is
**enforced**: every read and write is authorised by a declarative rule evaluated
inside the database, so the mobile client cannot forge a rating or read another
user's messages even if the binary is modified. A second, quieter claim is that
**moderation is auditable**: deleting a job leaves an immutable record of who
removed it and why, while the payments and reviews that depend on it survive.

- **Students:** Mesum Abbas (CIIT/FA23-BSE-048/ATK), Ubaid Hassan (CIIT/FA23-BSE-026/ATK)
- **Degree:** BS Software Engineering, 7th semester, COMSATS University Islamabad, Attock Campus
- **Supervisor:** Sir Umer Zia. **HoD:** Dr. Muazzam Maqsood
- **Repository:** `MesumAbbas1212/Quick-Fix` on GitHub

---

## 2. The stack, and why

| Layer | Choice | Why |
|---|---|---|
| Mobile | Flutter (Dart), Android | One codebase carries both the client and the worker role |
| Dashboard | React + TypeScript + Vite | Administrators need dense tables and a desktop viewport |
| Back end | Firebase: Auth, Cloud Firestore, Security Rules | No server of our own; realtime is native; authorisation is one artefact |
| Maps | google_maps_flutter | Location picker and job map |

**The central architectural decision** is a two-tier architecture: a
presentation tier that also carries the application logic, and a managed data
tier where every access decision is evaluated. There is deliberately no
application server. The trade-off is documented honestly in the report — rules
cannot do multi-collection transactions with conditional reads, cannot run on a
schedule, and cannot fan out to an unbounded set of documents. The project hits
that limit in its own deletion path and records the skipped clean-ups in the
audit entry rather than hiding them.

---

## 3. Repository map

```
mobile/            Flutter app — 72 screen files, 38 services, 33 models, ~26,100 lines of Dart
  lib/views/       screens, split into client/, worker/, admin/ shells
  lib/services/    Firestore access, auth, storage, notifications
  lib/models/      immutable models with explicit serialisation boundaries
  test/            130 test files
admin/             React dashboard — 14 pages
backend/
  seed/            Firestore seeding scripts (Pakistan demo data)
  translation-proxy/   Node service — see §9, NOT described in the report
  model-service/       T5 summariser — see §9, NOT described in the report
docs/
  firestore/       firestore.rules (484 lines), indexes (28), storage.rules
  thesis-v2/       THE CURRENT REPORT — 5 chapters, built from the new template
  thesis/          the previous 6-chapter report (superseded, kept for history)
  design/          HTML mockups of five screens
  DEFENSE-PACK.md, EVALUATION-DOSSIER.md, prompts/
dist/              release APKs (build7, build8)
validation/        one-off validation scripts
```

---

## 4. What the system does — seven modules

1. **Account and Identity** — registration with a role, sign-in, profile, account
   deletion as a state machine. Never decides authorisation; presents identity to
   the data layer, which decides.
2. **Job Posting and Lifecycle** — composer, photographs, validation, cancellation
   only from *open*, status transitions.
3. **Discovery and Matching** — profession-filtered board ranked by a weighted
   score (distance 0.4, category 0.3, budget 0.2, rating 0.1).
4. **Application and Hiring** — apply with a message, withdraw, compare applicants,
   assign exactly one atomically, auto-decline the rest.
5. **Execution, Messaging and Tracking** — status progression, per-job
   conversation, live location in a private subcollection, reschedule.
6. **Reputation** — one review per completed job, aggregate recomputed
   transactionally, rank from completed jobs in a trailing 12-month window.
7. **Administration** — React dashboard: counts, account blocking, report triage,
   dispute resolution, job deletion with audit, catalogue, force-update config.

**The job lifecycle** is the spine: `open → assigned → in_progress → completed`,
with `cancelled` reachable only from `open`. The rules read this field to decide
what each party may do, which is why it is the most consequential field in the
schema.

---

## 5. Data model

Nineteen top-level collections (the report says "eighteen plus a configuration
document"):

`users`, `workers`, `workerVerifications`, `jobs`, `jobRequests`, `quotes`,
`quoteRequests`, `conversations`, `reviews`, `payments`, `payouts`, `disputes`,
`reports`, `notifications`, `categories`, `deletedJobs`, `accountDeletions`,
`languages`, `config`.

Three structural rules, and they matter when answering design questions:

- **Reference, do not embed**, wherever a record is large, mutable or shared. A
  job holds the client's id, not a copy of the profile.
- **Denormalise only for effectively immutable fields**, and only where a read
  would otherwise need a second round trip.
- **Private data lives in subcollections** with narrower rules. A job's exact map
  pin is at `jobs/{jobId}/private/location`; a worker who has not been hired sees
  the neighbourhood, not the house.

---

## 6. Numbers you can quote

| Fact | Value |
|---|---|
| Dart, `mobile/lib` | 26,147 lines; 72 screen files, 38 services, 33 models |
| Admin dashboard | 14 pages |
| Firestore collections | 19 (18 + config) |
| Security rules | 484 lines, ending in a catch-all deny |
| Composite indexes | 28 |
| Tests | 959 total: 932 unit/widget + 27 security-rule tests |
| Test result | 956 pass, 3 fail — the three are Windows symlink tests that pass on Linux |
| Minimum Android | 7.0 (API 24) |
| Release APK | ~61 MB, build 8 |

---

## 7. What is NOT implemented — say it plainly

These are declared limitations (L1–L7 in the report), not oversights:

- **L1 No object storage.** Photographs stay on the device; only the path is
  stored. A client's photo is invisible to the worker, and an administrator
  cannot open a verification document. This is the most significant gap.
- **L2 No push notifications.** Notifications are written and shown in-app only.
- **L3 Payments recorded, not processed.** No gateway; money moves outside.
- **L4 Verification cannot complete end to end** — a consequence of L1.
- **L5 English-only interface.**
- **L6 Single-region configuration.** No city selector.
- **L7 No pagination.** Lists cap at 50 documents.

---

## 8. The report

`docs/thesis-v2/` is the current submission. It follows the department's
**updated** template, which is five chapters with fixed section names:

1. Introduction — Background, Existing Solutions, Problem Statement, Scope,
   Modules, Work Division
2. Project Requirements — Use-case/Event Response Table/Storyboarding,
   Functional Requirements (by module), Non-Functional Requirements
3. System Overview — Architectural Design, Design Models, Data Design, Domain Model
4. Implementation and Testing — Algorithm Design, External APIs/SDKs, Testing Details
5. Conclusion and Future Work — Conclusion, Future Work

81 pages, 16 figures, BibTeX (`project_references.bib`), built with pdfLaTeX.

**The template does not compile as shipped.** The preamble in
`QuickFix-FYP-Report.tex` contains `% FIX` comments explaining each repair —
`\newgeometry` without `geometry`, a `\newcolumntype` needing siunitx and an
undefined colour, `chapterbib` breaking the bibliography block, `\spacing{1.5}`
not being a setspace command, a stray `\!` outside maths, and `hyperref` needing
to load last. If you touch the preamble, read those comments first.

`docs/thesis/` is the previous six-chapter version. Do not edit it; it is kept
only as history.

---

## 9. The thing that will confuse you

The repository contains two services that the report **deliberately does not
describe**:

- `backend/translation-proxy/` — a Node/Express service for translation and
  review summaries.
- `backend/model-service/` — a fine-tuned T5 v1.1 checkpoint that selects
  supporting passages from reviews and returns `Praise:` / `Complaints:`
  paragraphs. It works; it was tested end to end.

**The report treats review summarisation and translation as future work**, and
that is the position the students are submitting. The code is a prototype that
was built and then left out of the submitted scope, by the team's decision.

So if you are asked "does the system summarise reviews?", the accurate answer is:
*the report describes it as future work; a prototype exists in the repository but
is not part of the evaluated system.* Do not claim the report contains a
summariser, and do not claim the code does not exist. Both would be wrong.

---

## 10. Building and releasing

```bash
cd mobile
flutter analyze                      # must be clean
flutter test                         # 956 pass / 3 fail (Windows symlinks)
flutter build apk --release \
  --dart-define=APP_VERSION=1.0.0 \
  --dart-define=APP_BUILD_NUMBER=8
```

The APK is signed with the **debug key** — fine for internal distribution, would
need a private release key before store publication. A device holding a build
signed with a different key must uninstall first.

Deploying Firestore rules is a separate, explicit step from deploying the app,
and it is the step most easily forgotten: a code change that writes to a new
collection fails at runtime until the matching rule is published.

---

## 11. How to answer

- **Be specific.** Prefer "484 lines of rules, 27 emulator tests, all refused"
  over "the system is secure".
- **Distinguish tested from asserted.** The strongest claim in the project is the
  rule set, because it was attacked in an emulator rather than described. The
  weakest is summary quality, which does not exist yet.
- **Do not invent numbers.** If a figure is not in §6 or derivable from the repo,
  say so rather than estimating.
- **Volunteer the limitations.** L1 in particular. A report that names its own
  worst gap is more credible than one that is found out.
- **Watch the chapter numbers.** The report has five chapters; the older version
  had six, and the humanised draft text still says "Chapter 6" in places.

## 12. Questions you will be asked, and the honest answers

**"What happens if two clients assign the same worker?"** They cannot race on the
same job: assignment is one atomic transaction that sets the worker, sets the
status, accepts one application and declines the rest. A second attempt fails
because the job is no longer `open`. A worker can of course be assigned to two
different jobs, which is a scheduling problem, not a correctness one.

**"Why not a normal server?"** Because the realtime requirement would need a
WebSocket layer, a connection registry, a fan-out mechanism and a reconnection
strategy — all of which must be operated — and because authorisation in a
conventional design is scattered across route handlers, middleware and queries,
where here it is one 484-line file that can be read end to end and tested.

**"Where does it break?"** Multi-document transactions with conditional reads
across arbitrary collections, scheduled work, and privileged fan-out. The
deletion path is the concrete example.

**"Is the rating trustworthy?"** The aggregate is recomputed from review
documents inside a transaction and the worker has no write access to it. A worker
cannot edit the number that describes him.

**"What would you do next?"** Object storage first, because L1 blocks the
verification workflow. Then push notifications. Then the summarisation and
translation models, which are the largest remaining piece of work and are
specified in Chapter 5.
