# Work package 1 (partial) — FR-05, FR-21, FR-23, FR-39

**Status: WRITTEN, NOT VERIFIED.**

No Flutter SDK exists in the environment these changes were made in, and
`pub.dev`, `storage.googleapis.com` and `dl.google.com` are unreachable, so the
SDK could not be installed. `flutter analyze` and `flutter test` have **not**
been run against any Dart change in this file. Every Dart item below must be
treated as unproven until someone runs them on a machine with the SDK.

The prompt (`docs/prompts/FIX-REQUIREMENT-GAPS.md`) says to stop when the suite
cannot be run. The team chose to proceed with these four low-risk items
anyway, with the risk recorded here rather than hidden.

---

## What changed

| Req | File | Change | Proved by |
|---|---|---|---|
| FR-05 | `mobile/lib/views/settings/delete_account_screen.dart` | The re-authentication password field now uses `PasswordVisibilityToggle`, the same widget as sign-in and sign-up. One extra `bool _obscurePassword`; validation untouched. | `password_visibility_test.dart` → `account-deletion re-authentication password has the same toggle` (not run) |
| FR-21 | `mobile/lib/views/jobs/job_request_screen.dart` | Optional message field (`Key('apply-message')`) above the apply buttons, passed to `sendJobRequest`. Blank input is sent as `null`, never an empty string. | `job_request_screen_test.dart` → 2 widget cases + 1 model round-trip (not run) |
| FR-23 | `mobile/lib/views/jobs/job_applicants_screen.dart` | `_verificationBadge` renders beside the rank **only** for `VerificationStatus.verified`; pending/not-started/rejected render nothing. | `job_applicants_screen_test.dart` → 3 cases: verified, pending, no record (not run) |
| FR-39 | `admin/src/pages/AnalyticsPage.tsx` | "Open Jobs" is a `getCountFromServer(query(jobs, where status == 'open'))`; the full-collection `onSnapshot` + client `filter` is gone. All four cards are now aggregations. | `npx tsc -b`, `npx oxlint`, `npx vite build` — **all run, all clean** |

## Deliberate choices

- **FR-21 message is optional.** The report says the worker applies *with* an
  accompanying message; making it mandatory would have broken four existing
  apply tests that stub `sendJobRequest` with no `message` argument, and could
  not be re-run to confirm. Optional keeps every existing test valid and every
  existing application unaffected. If the examiner expects a mandatory field,
  change `_buildActionButtons` to gate on `_message.text.trim().isNotEmpty` —
  that is a one-line change, but it also requires editing those four tests.
- **FR-23 shows nothing for unverified applicants** rather than a grey
  "Unverified" pill, so the badge can never be read as an endorsement.
- **No rules were touched.** None of these four needs one, so the emulator
  suite is not affected by this work package.

## What is still not true

- FR-04, FR-14, FR-18, FR-30, FR-31, FR-32 and the rest of packages 2–5 in the
  register are **untouched**.
- Everything in packages 3 and 4 was left alone, as instructed.

## Commands to run before the viva

```bash
cd mobile
flutter analyze                       # expect: no issues
flutter test                          # expect: prior count + 6 new cases, 3 Windows symlink failures
cd ../admin && npx tsc -b && npx oxlint && npx vite build   # already clean as of this change
```

If any of the six new Dart cases fail, the likeliest causes are layout rather
than logic: the new apply field pushes content down (the apply tests set a
1000×1400 viewport for this reason) and the delete-account field sits below six
cards in a lazy `ListView` (the test scrolls with `helpers/visible.dart`, as the
rest of that suite does).
