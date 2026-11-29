# FYP Report — how to use this on Overleaf

`QuickFix-FYP-Report.tex` is the complete report in the COMSATS format, written
against the template in `E:\Assignments\FYP DOC\`. It is a single self-contained
file: no `.bib`, no image files, no auxiliary `.sty`. Drop it into Overleaf and
press Recompile.

The compiled output is checked in as `QuickFix-FYP-Report.pdf` (106 pages) so you
can read it before you touch anything.

---

## 1. Upload

1. Overleaf → **New Project → Blank Project**.
2. Delete the `main.tex` it creates.
3. Upload `QuickFix-FYP-Report.tex`.
4. **Menu → Compiler → pdfLaTeX.** It also compiles under XeLaTeX, but pdfLaTeX is
   what the department expects.
5. Recompile.

## 2. Fill in the placeholders

Every one is wrapped in a macro that renders as bold square brackets, so they are
impossible to miss in the PDF. Search the source for `\ph{` — there are 32.

| Placeholder | Where |
|---|---|
| `\ph{Student Name 1}` / `\ph{Student Name 2}` | 9 places: title, submission, approval, declaration, certificate, acknowledgements |
| `\ph{Supervisor Name}`, `\ph{Designation}` | submission page, certificate |
| `\ph{Semester/Year}`, `\ph{Month, Year}` | title page, submission page |
| `\ph{External Examiner}`, `\ph{University Name}` | final approval |

Registration numbers are **not** macros — they appear as the literal string
`CIIT/FA23-RCS-000/ATK` in 6 places. Find and replace `000` with your own numbers.

## 3. Add the two kinds of images

**University logo.** Upload `comsats.jpg` (it is in the template folder) to the
project root. Nothing else to change — `\universitylogo` picks it up automatically
and currently draws a labelled box in its place.

**Screenshots.** The report has twelve figure blocks for app screens, all of which
currently render as labelled placeholder boxes. Upload a PNG with the exact name
below into a `figs/` folder and it appears on the next compile:

| File | Screen |
|---|---|
| `figs/login.png` | sign-in with password visibility toggle |
| `figs/signup.png` | registration with role selection |
| `figs/client_home.png` | client home with active jobs |
| `figs/post_job.png` | job composer with photograph strip |
| `figs/job_detail.png` | job detail with applicants |
| `figs/worker_board.png` | ranked job board |
| `figs/worker_profile.png` | worker profile with rank and reviews |
| `figs/chat.png` | job conversation |
| `figs/tracking.png` | job tracking |
| `figs/reviews.png` | review summary card |
| `figs/review_translated.png` | a review shown in a second language |
| `figs/admin_dashboard.png` | admin dashboard |

The macros are `\shot{path}{width}{description}`; if the file is absent the
description and the expected path are printed inside a frame, so a missing
screenshot is obvious rather than silent.

Take the phone screenshots at 1080×2400 or similar and crop the status bar. Two
screens per figure row is what the template asks for.

## 4. What is in the report

| Chapter | Contents |
|---|---|
| 1 | Introduction — market context, problem statement, five objectives, seven declared constraints, deliverables, course mapping, research questions |
| 2 | Literature review — TaskRabbit / Urban Company / Thumbtack, reputation economics, matching, summarisation from Luhn to mT5, Urdu and low-resource MT, BaaS, comparison table, gap |
| 3 | Requirements — four user classes, elicitation technique, 46 functional requirements with 9 full attribute tables, 28 non-functional requirements, external interfaces |
| 4 | Design — 8 modules, 3-tier architecture, 6 diagrams, data design, data dictionary, 6 algorithms, toolchain, deployment |
| 5 | Testing — unit, functional, decision tables, integration, 27 rules-emulator tests, performance, language-feature evaluation |
| 6 | Conclusion — answers RQ1–RQ4, nine items of future work |
| — | 27 references |

Every number in it was read from the repository, not estimated: 72 screen files,
38 services, 33 models, ~26,000 lines of Dart, 18 top-level collections, 484 lines
of rules, 28 indexes, 957 tests (954 passing).

## 5. Things to be ready to defend

Chapter 5 is deliberately blunt about what has *not* been done. If an examiner
pushes on the ML, the honest position is in section 5.8:

- the summariser is extractive and works offline; its *quality* is not yet measured;
- no trained summarisation model exists, so no ROUGE score is claimed;
- the statistical MT corpus is 44 sentences and is described as a pipeline
  demonstration, not a translation system.

Do not soften those lines before submission. A report that states its own limits
is harder to attack than one that overclaims, and the examiner will find the gap
either way.

## 6. If you edit it

- Tables are `tabular` with fixed `p{}` widths and `\tabcolsep` at 4 pt, sized to
  fit the 14.65 cm text block. If you widen a column, narrow another.
- The three long tables (`tab:frregister`, `tab:datadict`, `tab:ruletests`,
  plus `tab:functests` and `tab:nfr`) are `longtable`, not `table` — they break
  across pages and repeat their header. Do not wrap them in a float.
- The six diagrams are TikZ. They need no image files and scale cleanly, but they
  are laid out on explicit coordinates, so moving a box means moving its arrows.
