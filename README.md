# QuickFix — An On-Demand Local Service Matching Platform

Final Year Project (BSE, COMSATS University Islamabad, Attock Campus) by **Mesum Abbas** (CIIT/FA23-BSE-048/ATK) and **Ubaid Hassan** (CIIT/FA23-BSE-026/ATK), supervised by Mr. Umar Zia.

QuickFix connects users with skilled local workers (plumbing, electrical, furniture repair, cleaning, and more) through image-based job posting, skill/location-based matching, real-time chat, and a multilingual smart review system.

## Folder Overview

- `mobile/` — Flutter (Android) app with Client and Worker shells plus an out-of-band-provisioned Admin shell
- `admin/` — React + Vite + TypeScript web dashboard for moderation and analytics
- `docs/design/` — exported screen designs (HTML mockups)
- `docs/firestore/` — Firestore security rules and indexes
- `backend/` — seed data and server-side helpers
- `backend/translation-proxy/` — Node/Express service the app calls for translation and review summaries
- `backend/model-service/` — the trained T5 review-summary model, served over HTTP (see its README)

## Tech Stack

Flutter · Firebase (Auth, Firestore) · fine-tuned T5 v1.1 (review summaries, via the Node/Express proxy) · Google Cloud Translation (via the same proxy) · React · Vite

## Features

- **Worker profiles with full work history** — a client tapping a worker sees every job they have completed (title, category, date, budget, rating) in a live "Work History" section.
- **Worker rank system** — workers earn a rank from the jobs they complete within the trailing 12 months; each rank step is **156 completions per year**, so the ladder is **Apprentice (0) → Journeyman (156) → Expert (312) → Master (468) → Grandmaster (624)**. Each rank has a proper vector emblem badge (shield / hexagon / star / diamond / crown, drawn per tier) shown on the worker's public profile and the worker's own profile, with progress toward the next rank.
- **Review language at sign-up** — during sign-up the app asks which language the user wants reviews translated into and the user picks from the available options. The choice is stored on the user profile (`preferredLanguage`) and can be changed later from Profile → App Language. The app's UI copy itself is English.
- **Reviews in any language, translated on demand** — reviews keep their original language; when a viewer taps **Translate** under a review, it is translated into *the viewer's app language* (e.g. an Urdu viewer reading an English review). Only the submit-time translation into the reviewer's chosen language is persisted on the review; on-demand viewer translations are session-only.
- **Not hard-coded multilingualism** — the list of selectable languages is data-driven: it comes from the admin-managed `languages` collection in Firestore, merged with the translation proxy's `GET /languages` (the languages the backend translation engine actually supports). Adding a language there makes it appear in the app without a code change or app release.
- **ML-powered review understanding** — two trained/statistical components behind the same proxy. **Review summaries** come from a fine-tuned **T5 v1.1** checkpoint (`backend/model-service`) that selects up to two supporting passages per heading and returns them as `Praise:` / `Complaints:` paragraphs, translated into the viewer's language. When that service is not running, or has no confident passage, the proxy falls back to an extractive TF-IDF summariser, so the "Overall summary" card is never empty. **Translation** is neural MT via Google Cloud Translation in production; a zero-dependency statistical MT implementation (word Bayes model + phrase table + translation memory, trained at startup from a parallel corpus) is included in the demo.

## Interactive Demo (no account needed)

A self-contained, zero-dependency walkthrough of all the features above — ML translation, ML summarization, rank emblems with 156/yr thresholds, work history, review writing, chat, language management:

```
node docs/demo/server.js   # -> http://localhost:8090
```

## Running the review-summary model

The summariser is a separate process, so a demo needs three things running in
order: the model, the proxy, then the app.

```bash
# 1. once: the 308 MB tensor file is not in git
unzip ~/Downloads/QuickFix_V2_Model.zip model.safetensors -d backend/model-service

# 2. once
python -m pip install -r backend/model-service/requirements.txt
cd backend/translation-proxy && npm install && cd ../..

# 3. model service, on :8000
cd backend/model-service && python -m uvicorn api:app --host 127.0.0.1 --port 8000

# 4. proxy, on :8080 (another terminal)
cd backend/translation-proxy && node index.js
```

`GET :8080/health` reports `{"ok":true,"model":true}` when the proxy can see the
model. Then build the app pointing at the proxy:

```bash
flutter build apk --release \
  --dart-define=SUMMARY_PROXY_URL=http://<laptop-lan-ip>:8080/summarize \
  --dart-define=TRANSLATE_PROXY_URL=http://<laptop-lan-ip>:8080/translate
```

Use the laptop's LAN address, not `localhost` — on a phone, `localhost` is the
phone. To run without the model, either don't start step 3 (the proxy falls back
to its extractive summariser within a second) or start the proxy with
`QF_MODEL_URL=""`.

The model is English-only and takes the worker's trade as part of its prompt, so
the app sends the first declared profession with each summary request. With no
profession set, the extractive summary is used instead. `backend/model-service/README.md`
covers the checkpoint, its limits and the evaluation it ships with.

## Seeding Firebase with full Pakistan data

The seed script creates a realistic dataset so the app has data to show:
**49 workers across every province (9 in Attock district, covering all five
rank tiers)**, each pinned to a rank by its completed jobs in the trailing
12 months (Apprentice 0 / Journeyman 156 / Expert 312 / Master 468 /
Grandmaster 624), **100–140 reviews per worker in the languages spoken
across Pakistan** (Urdu, English, Punjabi, Pashto, Sindhi, Balochi, Saraiki,
Hindko, Hindi, Arabic, Persian, Bengali — each with a cached English
translation), plus ~15,000 completed jobs, open jobs, client users and
conversations.

```sh
node backend/seed/seed.js --dry-run
node --test backend/seed/test/*.test.js
```

Default execution is a credential-free dry run. Each worker is guaranteed every
language in the configured review corpus and at least 100 reviews; this does not
claim exhaustive coverage of every Pakistani language/dialect. Add authentic,
reviewed corpus data via `SEED_REVIEW_CORPUS`, not fake language substitutions.
Balochi uses ISO `bal` (not the distinct Brahui code `brh`).

- `REVIEWS_PER_WORKER=115` sets a count (clamped to at least 100).
- `JOBS_SCALE=0.3` adjusts fixture volume within real 156/year rank boundaries.
- Broad `CLEAN=1` collection deletion is **disabled**, not a safe migration.
- A reviewed live write needs the explicit `--write` option and the operator's
  own configured credentials. No credentials belong in the repo or chat.
- The default plan estimates about 24,319 writes and may exceed a free-tier daily
  quota. Inspect the actual audit; do not assume it fits a daily allowance.

See `backend/seed/README.md` for safe operation, corpus format and limitations.
No live Firebase seed or real Auth accounts/payments are created by validation.

## Provisioning an administrator account

Create the Auth user in Firebase Console (**Authentication → Add user**) or run `backend/seed/create-accounts.js` with an authorized service account. Then create the matching Firestore document `users/{uid}` with `role: 'admin'`, the normal profile fields, and both `createdAt` and `updatedAt` set to server timestamps (`FieldValue.serverTimestamp()` when using the Admin SDK; use the Console's timestamp values when creating the document manually). The mobile app never offers an admin sign-up role and cannot create or promote an administrator; this is intentional.

### Quickest path: `create-admin.js`

For any admin other than the five built-in demo accounts, use the helper. It creates the
Auth user if it does not exist, then merges `users/{uid}` with `role: 'admin'` — and it
reuses an existing account rather than failing, so it also works to promote someone.

```bash
cd backend/seed
npm install
GOOGLE_APPLICATION_CREDENTIALS=path/to/service-account.json \
  node create-admin.js --email admin2@quickfix.test --password 'Str0ng@Pass' --name 'Second Admin'
```

Dry run by default; it prints the plan and writes nothing. Add `--write` to persist. It
refuses passwords shorter than 8 characters and never rewrites `createdAt` on an existing
account (that field orders every admin query).

### Manual path, in the Console

1. **Authentication → Add user** — email + password.
2. Copy the new user's **UID**.
3. **Firestore → `users` → Add document** with that UID as the Document ID, and fields
   `role` (string) = `admin`, `email`, `fullName`, `phone`, and `createdAt` / `updatedAt`
   as timestamps.

Omitting `createdAt` is the usual mistake: Firestore's `orderBy` silently excludes
documents that lack the ordered field, so the account becomes invisible to ordered queries.

## Implementation Plan

See `QuickFix-Implementation-Plan.md` in this folder for the full task-by-task plan.


### Screen-source completion checkpoint and subsequent validation (19 October 2026)

The complete build brief's target screen files are present, including B2
comparison (omitted by its order table). The initial source checkpoint had not
run Flutter; the subsequent hosted validation passes now run the real toolchain:
853 Flutter tests pass (including the narrow-layout, RTL, dialog-focus,
contrast and keyboard-reachability widget tests), Flutter analysis is clean,
line coverage is 82.44%, 24 official Rules-emulator regressions pass,
14 proxy/seed tests pass, and admin TypeScript/lint/build checks pass. See the
current CI run and `QuickFix-Technical-Report.md` §14 for executed evidence and
coverage, not the old source-only counts. Native device/manual visual checks,
live provider quality and operator-approved deployment/data migration are still
separate requirements.
Do not deploy Rules or enable gated features merely because these regressions pass.

- Quote requests default OFF: the app and Rules require the admin-owned
  `config/features.quotesEnabled` flag. Do not activate it until A1–A4 and the quote
  workflow/Rules validation pass. No config activation is included here.
- Payouts/payments are simulated only. Device-local photos are not uploads, and
  certificate/identity displays are not automated professional verification.
- Release builds must pass version defines that match `mobile/pubspec.yaml`
  (currently `1.0.0+1`) plus the operator support address, for example:
  `flutter build apk --dart-define=APP_VERSION=1.0.0 --dart-define=APP_BUILD_NUMBER=1 --dart-define=SUPPORT_EMAIL=<operator email>`
  Bump all three together with the pubspec version and `--build-number` on every
  release. `SUPPORT_EMAIL` enables Help's email intent; no fake address is
  shipped and the unset state is labelled honestly in the UI.
- New address-book and payout references are owner/admin-private. Review/migrate
  any imported public sensitive fields before release. Account cleanup/retention
  limits are explicit; there is no automatic safety-record/tombstone expiry.


Automated validation evidence (Flutter 3.44.9 / Dart 3.12.2, Node 24, Java 21):
https://github.com/MesumAbbas1212/Quick-Fix/actions/runs/39232533612

Run all CI jobs through `.github/workflows/validate.yml`; local Rules tests need
Node >=24.12 and Java 21 (`validation/firestore/README.md`). The initial masked
tee result was rejected and corrected with pipefail plus independent machine-
completion checks. No failed tests were skipped or assertions dropped for green.
The admin bundle's vendor chunk is split (Firebase per product, React runtime,
shared remainder) so no chunk exceeds the 500 kB build budget. Native
camera/GPS, manual visual/RTL/accessibility and live ML language quality still
require testing.
