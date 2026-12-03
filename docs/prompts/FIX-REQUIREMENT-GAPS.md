# Prompt — close the requirement gaps before the evaluation

> **Paste this whole file into a chat with the coding agent that has the repository open.**
> It is written for an agent that can read and edit the code, run the test suite, and
> commit. If it cannot do all three, tell it to stop and say so.

---

## The situation

Our final year project report has already been submitted and **cannot be changed**. The
report makes claims about the system — 44 functional requirements and 25 non-functional
requirements. A traceability audit found that the code does not yet support all of them:
21 of the 44 are met exactly as written, 21 are partly met, and 2 are not met at all.

The evaluation is coming. When the examiner opens the app, it must do what the report
says it does, or we must have an honest answer ready for the places it does not.

**Your job is to close the gaps that can be closed safely, in the order given, without
breaking anything that currently works.**

---

## Read these first, in this order

1. `docs/REQUIREMENTS-GAPS.md` — the register. Every item, what the report claims, what
   the code does, and the fix. **This is your work order.**
2. `docs/AGENT-BRIEF.md` — project facts, architecture, the numbers, the limitations.
3. `docs/thesis-v2/sections/chapter2.tex` — the requirements as submitted, if you need
   the exact wording of a claim.

Repository: `C:\Users\MOON COMPUTERS\WorkBuddy AI\2026-10-18-16-18-16\quick-fix`
Branch: `arena/d2910532-quick-fix` (not `main`, which is stale).

---

## Hard constraints

1. **Do not break the 21 requirements that are fully met.** They are the strongest part
   of the project. Before you start, note which screens and services they touch and do
   not refactor them for tidiness.
2. **`flutter analyze` must stay clean and `flutter test` must not regress.** Run both
   after every work package, not at the end.
3. **Rules and code change together.** If a fix needs a rule change, change the rule in
   the same commit, run `validation/firestore/rules.test.mjs` against the emulator, and
   say in the commit message that the rules must be deployed before the app is tested.
4. **No new dependencies** unless a package is unavoidable. If it is, stop and ask first.
5. **One commit per work package**, with a message naming the requirement IDs.
6. **Do not invent behaviour to satisfy a requirement.** If the honest fix is "this
   cannot be done safely now", say so and leave it.

---

## Work package 1 — four small UI fixes

Each is under an hour and each is visible in a demonstration. Do them in this order.

### 1a. FR-21 — let the worker type a message when applying
The service already accepts `message` and the rule already validates it; the apply UI
calls `sendJobRequest` without it and there is no text field.
- Add a short text field to the apply dialog in `mobile/lib/views/jobs/job_request_screen.dart`.
- Pass the value through to the service.
- **Done when:** applying from the board stores a non-empty message, and the applicant
  card shows it.

### 1b. FR-23 — show a verification badge on each applicant
`WorkerProfile` already carries verification status; the card renders rating, count and
distance but not verification.
- Add the badge beside the rank in the applicant list.
- **Done when:** a verified applicant shows the badge and an unverified one does not.

### 1c. FR-14 — allow the owner to change the date of an *open* job
The rule permits it and `JobService.updateJob` exists, but the reschedule screen
deliberately rejects `open`.
- Allow that screen to run against an open job, for the owner only.
- Do not change the existing behaviour for assigned or in-progress jobs.
- **Done when:** an open job's date can be changed by its owner and refused for anyone
  else.

### 1d. FR-05 — password visibility toggle on the deletion re-authentication field
Every other password field has it; this one does not.
- **Done when:** `mobile/test/password_visibility_test.dart` covers this field and passes.

---

## Work package 2 — the claim an examiner can test in ten seconds

### 2a. FR-18 — order the worker's board by the weighted score
This is the most important item in this document.

The report presents the weighted match score (0.4 distance, 0.3 category, 0.2 budget,
0.1 rating) as the ordering of the job board, and Chapter 3 gives it as Algorithm 4.1.
`MatchingService` implements exactly that formula and is unit-tested — but **no screen
calls it for the board**. `worker_dashboard_screen.dart` calls
`JobService.watchOpenJobs`, which sorts by `createdAt` descending. The score is used to
rank *workers for a job*, not *jobs for a worker*.

- In `watchOpenJobs`, after the snapshot is mapped to `JobModel`s, score each job for
  the signed-in worker with `MatchingService.scoreJobForWorker` and sort descending
  before `take(limit)`.
- Fall back to `createdAt` when the worker has no location or no declared professions,
  so the order is always stable.
- Keep the existing profession filter and the all-jobs toggle working.
- **Done when:** two jobs at different distances, posted in the opposite order, appear
  nearest-first; and `mobile/test/matching_service_test.dart` gains a case that asserts
  the board ordering, not just the score.

---

## Work package 3 — two cheap "not really" answers

### 3a. FR-04 — require a complete profile before posting
- Block navigation to the composer when the required profile fields are empty.
- Name what is missing and link to the profile screen.
- **Done when:** a fresh account cannot reach the composer; a complete account is
  unaffected.

### 3b. FR-39 — server-side count for the "Open Jobs" card
Three of the four dashboard cards use `query.count().get()`. "Open Jobs" filters a
snapshot client-side, which contradicts the requirement's wording.
- Replace it with a `count()` query on `jobs where status == open`.
- **Done when:** no dashboard number is produced by filtering a document list.

---

## Work package 4 — data integrity, rules included

Do these two together, in one sitting, because both change the `reviews` rules.

### 4a. FR-31 — exactly one review per completed job
Currently the review document gets an auto-ID and nothing checks for an existing review,
so a client can submit twice.
- Use the job id as the review document id: `reviews/{jobId}`.
- Add `!exists()` to the create rule.
- Gate the submit button on "no review for this job yet" — but the **rule** is the
  guarantee, not the button.
- **Done when:** a second submission is refused by the rule and an emulator test proves
  it.

### 4b. FR-32 — recompute the aggregate in a transaction
Currently a `WriteBatch` increments from the cached worker document, so two concurrent
reviews can lose an increment. The report says the aggregate is *recomputed from the
review documents transactionally*.
- Replace with `runTransaction`: read this worker's reviews inside the transaction,
  compute average and count from them, write the aggregate.
- This should make the existing revision counter unnecessary; if it does, remove it and
  say so in the commit.
- **Done when:** two reviews submitted concurrently produce a correct average and count,
  proven by a test.

---

## Work package 5 — only if there is time

### FR-30 — mutual reschedule
The report says either party may *request* a reschedule and the other *approves*. Today
the client writes the new date unilaterally.

- Add `rescheduleRequest { proposedDate, by, status }` to the job document.
- Rule: the party who did **not** propose may accept or decline; nobody else may.
- UI: worker proposes → client sees a pending request → accept applies the date,
  decline clears it.
- **Keep the existing unilateral client path** so nothing regresses.
- **Done when:** both directions are covered by emulator tests and the existing
  reschedule tests still pass.

If this looks like it will take more than a day, stop and tell me. It is the one item
here I would rather leave undone than half-done.

---

## Do not attempt these

They are in `docs/REQUIREMENTS-GAPS.md` under packages 3 and 4 for a reason — they need
infrastructure or they are answerable in words.

- **FR-10 / FR-36 / FR-37 — object storage.** No uploads. Requires a paid Firebase plan
  or an S3 bucket and a schema change. Days of work, and it can break the photo flow
  that currently works on-device.
- **FR-09 / FR-19 — in-app map.** No `GoogleMap` widget exists anywhere in the app. Do
  not add one days before an evaluation.
- **FR-15 — hidden identity.** Nothing exists. Do not invent a half-feature.
- **NFR-PRI-2 — do not change the rule.** The report requires admins to review
  verification (FR-37) *and* forbids them reading verification images (NFR-PRI-2).
  Those contradict each other. Denying the read would break the review flow. Leave the
  rule alone; the answer is verbal.
- **NFR-PER-3 — do not add limits to the dashboard** unless everything else is done and
  tested. It changes dashboard behaviour for little credit.

---

## How to report back

After each work package, give me:

1. **What changed** — files and functions, in one line each.
2. **The command you ran to prove it** and its output summary (`flutter analyze`,
   `flutter test`, or the emulator suite).
3. **Anything you had to change that was not in this prompt**, and why.
4. **What is still not true** after your change, if anything.

At the end, a table of the 44 requirements with the new status, and an explicit list of
which ones still do not match the report.

Do not tell me something is done because the code compiles. Tell me the test that proves
it, or say it is unproven.
