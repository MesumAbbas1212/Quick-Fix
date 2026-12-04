# Requirement gaps — code vs the submitted report

**The report is submitted and cannot change.** This register exists for the opposite
purpose: to record where the running system does not yet do what the report says it
does, so the team can either close the gap before the demonstration or answer for it
honestly when asked.

Two sources were reconciled to produce it:

- `docs/thesis-v2/sections/chapter2.tex` — the 44 functional and 25 non-functional
  requirements as submitted.
- The traceability audit (`REQUIREMENTS-EXPLAINED.md`) cross-checked against the
  code, plus a direct read of `docs/firestore/firestore.rules` and
  `mobile/lib/services/` for the items marked below.

Where a line number is given it was read directly; where only a file and function are
given, the exact line may have moved.

---

## Closed since this register was written

Four items have been fixed, compiled and tested (build 9). Each is now met as
written and is marked **CLOSED** in the body below.

| Item | What closed it | Evidence |
|---|---|---|
| FR-05 | The deletion re-authentication field uses the shared visibility toggle | `password_visibility_test.dart` — passes |
| FR-21 | An optional message field on the apply screen, passed to `sendJobRequest`; blank is sent as null | 3 new cases in `job_request_screen_test.dart` — pass |
| FR-23 | A "Verified" badge beside the rank, shown only when the status is verified | 3 new cases in `job_applicants_screen_test.dart` — pass |
| FR-39 | The web dashboard's "Open Jobs" card uses `getCountFromServer` | `tsc`, `oxlint`, `vite build` clean |

Full suite after these changes: **963 pass, 3 fail** — the same three Windows
symlink tests in `local_image_store_test.dart` that failed before. `flutter
analyze` is clean.

Note on FR-21: the message is offered, not enforced. A worker can still apply
with a blank note, which is sent as null rather than an empty string. The
requirement says "applies with an accompanying message"; if an examiner reads
that as mandatory, the one-line change is to gate the Apply button on a
non-empty field.

---

## Summary

| | Total | Met | Partial | Not met |
|---|---|---|---|---|
| Functional requirements | 44 | **25** | **17** | **2** |
| Non-functional requirements | 25 | 6 | 12 | 1 (plus 6 unverified) |

"Met" means implemented as written, with code and a rule to point at. "Partial" means
the mechanism exists but a stated part of the requirement does not. The two failures
are FR-15 and FR-30.

The two numbers that matter for the viva:

- **57% of functional requirements are met exactly as written** (25 of 44).
- **95% are met in some form** (42 of 44).

Say the first one. It is defensible, and it is what the code supports.

---

## Work package 1 — visible in a demo, under an hour each

These are the gaps an examiner can hit in the first five minutes. Fix these first.

### FR-21 — apply with a message
**Status: CLOSED (verified).** The apply screen now has a message field and passes it through.

- **Report says:** the worker applies *with an accompanying message*.
- **Code does:** `JobRequestService.sendJobRequest` accepts a `message`, and the
  `jobRequests` rule validates it, but the apply screen calls it with no message
  argument and there is no text field.
- **Fix:** add a short text field to the apply dialog, pass it through. The service and
  the rule already work — this is UI only.
- **Acceptance:** applying from the board stores a non-empty message, and it is visible
  on the applicant card.

### FR-23 — verification badge on the applicant card
**Status: CLOSED (verified).** A verified applicant shows a badge; pending, rejected and not-started show nothing.

- **Report says:** the client sees each applicant's rating, completed count, rank **and
  verification status**.
- **Code does:** three of the four. `WorkerProfile.verification` exists but the card
  does not render it.
- **Fix:** read the verification status already present on the profile and show a badge
  beside the rank.
- **Acceptance:** a verified applicant shows a badge; an unverified one does not.

### FR-14 — change the date of an open job
**Status: OPEN.**

- **Report says:** the owner may change the preferred date of an **open** job.
- **Code does:** the rule permits it and `JobService.updateJob` exists, but the
  reschedule screen deliberately rejects `open`, so no path reaches it.
- **Fix:** allow the reschedule screen to run against an open job for the owner.
- **Acceptance:** an open job's date can be changed by its owner and by nobody else.

### FR-05 — visibility toggle on the deletion re-auth field
**Status: CLOSED (verified).**

- **Report says:** *every* password field has a visibility toggle.
- **Code does:** all except the account-deletion re-authentication field.
- **Fix:** add the same toggle used on sign-in.
- **Acceptance:** `password_visibility_test.dart` covers the deletion field.

### FR-39 — the "Open Jobs" dashboard card
**Status: CLOSED (verified).** Fixed in the web dashboard (`AnalyticsPage.tsx`), which is where the client-side count actually was; the mobile console already used `count()` for all four cards.

- **Report says:** counts come from server-side aggregation, *not* client counting.
- **Code does:** three of four cards use `query.count().get()`; "Open Jobs" is counted
  client-side by filtering a snapshot.
- **Fix:** replace with a `count()` query on `jobs where status == open`.
- **Acceptance:** no `.docs.length` or `.filter(` used to produce a dashboard number.

### FR-04 — profile gate before posting
**Status: OPEN.**

- **Report says:** a user must complete a role-appropriate profile before posting or
  applying.
- **Code does:** onboarding is guided, never enforced. "Post a Job" navigates straight
  to the composer.
- **Fix:** block navigation when required fields are empty, with a message naming what
  is missing and a link to the profile.
- **Acceptance:** a fresh account cannot reach the composer until the profile is
  complete; an existing complete account is unaffected.

---

## Work package 2 — a day each, closes a claim that can be tested

### FR-18 — order the board by the weighted score
- **Report says:** the worker's board is ordered by the weighted match score
  (0.4 distance, 0.3 category, 0.2 budget, 0.1 rating).
- **Code does:** `MatchingService` implements exactly that formula and is unit-tested,
  but **nothing calls it for the board**. `worker_dashboard_screen.dart` calls
  `JobService.watchOpenJobs`, which sorts by `createdAt` descending. The score is used
  to rank *workers for a job*, not *jobs for a worker*.
- **Fix:** after the snapshot arrives in `watchOpenJobs`, score each job for the
  signed-in worker and sort descending before `take(limit)`. The service already
  returns a list, so this is a sort, not a query change.
- **Watch out:** a worker with no location or no declared professions must still get a
  stable order; fall back to `createdAt`.
- **Acceptance:** two jobs at different distances, posted in the opposite order,
  appear nearest-first; `matching_service_test.dart` gains a board-ordering case.

### FR-30 — mutual reschedule
- **Report says:** either party may **request** a reschedule and the other **approves**.
- **Code does:** the client writes the new date unilaterally. There is no request
  state, no approval, and the rule at `firestore.rules` (the schedule-change clause)
  grants the write to `old.userId` only.
- **Fix:** add `rescheduleRequest { proposedDate, by, status }` to the job document, a
  rule that lets the *other* party accept or decline, and two UI actions. Keep the
  existing unilateral path for the client so nothing regresses.
- **Risk:** this touches the job rules. Change rule and code together, run the emulator
  suite, and deploy the rules in the same step.
- **Acceptance:** worker proposes a new date → client sees a pending request → accept
  changes the date, decline clears it. Both parties covered by emulator tests.

### FR-31 — one review per completed job
- **Report says:** the client submits **one** review per completed job.
- **Code does:** `_reviewsCollection.doc()` generates an auto-ID, and neither the
  service nor the rule checks whether a review for that job already exists. The submit
  button is not gated either.
- **Fix:** use the job id as the review document id (`reviews/{jobId}`), so a second
  write is an overwrite the rule can refuse; add `!exists()` to the create rule; gate
  the button on "no review yet".
- **Acceptance:** a second submission for the same job is refused by the rule, not just
  hidden in the UI.

### FR-32 — aggregate recomputation in a transaction
- **Report says:** the rating and count are **recomputed from the review documents
  transactionally**.
- **Code does:** a `WriteBatch` that increments from the cached worker document. Two
  concurrent reviews can lose an increment.
- **Fix:** `runTransaction`, read the reviews for that worker inside it, compute the
  average and count from them, write the aggregate. This is what the report describes,
  and it also removes the need for the revision counter.
- **Acceptance:** two reviews submitted concurrently produce a correct average and
  count; a test submits both and asserts the final aggregate.

### FR-13 — cancel only while open
- **Report says:** cancellation is permitted **only** while the job is open.
- **Code does:** that path is strict, but `cancelAssignedJob` and cancellation through
  `changeSchedule` also exist, so it is not a global invariant.
- **Fix:** decide which of the two is legitimate. If assigned-work cancellation is
  needed, the report is wrong and the answer should say so; if not, remove the path.
  Do not silently keep both.
- **Acceptance:** one documented cancellation path per state, enforced by the rule.

---

## Work package 3 — needs infrastructure, do not attempt before the viva

These are structural. Attempting them days before an evaluation risks breaking what
works.

### FR-10, FR-36, FR-37 — photographs that other people can see
Blocked by **L1: no object storage**. Photos are device-local, so a worker cannot open
a client's photo and an administrator cannot open a verification document. The admin
verification screen says so in its own confirmation dialog.
- **Real fix:** Firebase Storage (paid plan) or any S3-compatible bucket, upload on
  attach, store a URL instead of a path, update the storage rules.
- **Effort:** days, plus a billing decision.

### FR-09, FR-19 — in-app map
- **Report says:** job detail shows a map.
- **Code does:** there is **no `GoogleMap` widget anywhere in `mobile/lib`**. The map is
  launched externally through `MapLauncher`.
- **Real fix:** add the `google_maps_flutter` widget to the detail and composer screens
  with a key that is already configured, or accept the external launch and say so.
- **Effort:** hours to days depending on whether the API key is live.

### NFR-PER-3 — fifty-document cap
- **Report says:** no list query returns more than fifty documents.
- **Code does:** mobile caps most queries at `limit * 3` (60) and the quote list at 500;
  the React dashboard has several queries with **no `.limit()` at all**.
- **Real fix:** add explicit limits everywhere, including the dashboard.
- **Effort:** an hour, but it changes dashboard behaviour, so test it.

---

## Work package 4 — do not fix; prepare the answer

### FR-15 — post with identity hidden until assignment
Nothing exists. The `anonymized` field is the account-deletion erasure path, not a
posting option.
**Say:** *"Specified but not delivered. The privacy mechanisms we do have are the
private subcollections and the deletion erasure."*

### FR-33, FR-35 — payments
Recorded, not processed, by design (L3). The method defaults to `mock` and there is a
deliberate fake delay.
**Say:** *"Recorded, not processed. A gateway is future work; the record is what the
dispute path needs."*

### FR-40, FR-42, FR-44 — admin parity
Search exists on the mobile console but not the web dashboard. The deletion cascade
runs as five sequential batches, so a failure partway leaves some dependents removed
and others not — the cascade is not atomic. The job document and its audit record are
one batch, so the *evidence* cannot go missing. Publishing the force-update config is
a manual Firestore console operation with no UI.
**Say:** *"Complete on the mobile console, partial on the web dashboard. Publishing is a
documented manual step."*

### NFR-PRI-2 — the one that needs care
- **Report says:** an administrator **cannot** read a user's private address, exact
  location or verification images.
- **Code does:** `firestore.rules` grants `isAdmin()` read on `workerVerifications`
  (line 159) and on `users/{uid}/private/addressBook` (line 58).
- **Why it cannot simply be fixed:** the report also requires admins to review
  verification (FR-37). Those two requirements contradict each other. Denying admins
  the read would break the review flow.
- **Do not** change the rule to match the document. **Do** have this answer ready:
  *"FR-37 and NFR-PRI-2 are in tension in the report. We chose to let administrators
  read verification records, because the review flow needs it. What the rules do
  guarantee is that no other user can read them, and that administrators cannot read a
  user's exact job location."*

---

## Two contradictions inside the report itself

Worth knowing before someone else finds them:

1. **FR-37 vs NFR-PRI-2** — admins must review verification, but must not be able to
   read verification images. Both cannot hold.
2. **FR-18 vs Algorithm 4.1** — the report presents the weighted score as the board
   ordering. The formula is real and tested; the board does not use it.

Neither is fatal. Both are answerable if you have noticed them first.

---

## Suggested order of work

| Order | Item | Why first |
|---|---|---|
| 1 | ~~FR-21, FR-23, FR-05~~ done; FR-14 open | Four closed and verified in build 9 |
| 2 | FR-18 | The single most testable claim in the report |
| 3 | FR-04, FR-39 | Cheap, removes two "not really" answers |
| 4 | FR-31, FR-32 | Data integrity; needs rule changes, so do them together |
| 5 | FR-30 | Needs new state and rules; leave time to deploy |
| — | Everything in package 3 and 4 | After the evaluation, not before |
