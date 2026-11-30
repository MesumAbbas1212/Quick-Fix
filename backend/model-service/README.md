# Review-summary model service

The trained review summariser, served over HTTP so the mobile app can reach it
through the language proxy. This directory holds the checkpoint's inference code
and configuration exactly as delivered in `QuickFix_V2_Model.zip`; nothing in
`api.py`, `quickfix.py` or `common_text.py` has been modified.

| | |
|---|---|
| Base model | `google/t5-v1_1-small`, revision `8a88af75` |
| Architecture | T5 encoder-decoder, 8+8 layers, d_model 512, ~77 M parameters |
| Fine-tuned | last 3 encoder/decoder blocks, final layer norms, plus a 3-way clause head |
| Task | pick up to two supporting passages per heading (`advantages`, `disadvantages`) |
| Language | **English only** |
| Decoding | `evidence` mode — clause classification, not generation (`settings.json`) |
| Licence | Apache 2.0, see `LICENSE` and `NOTICE.txt` |

## The one file that is not in git

`model.safetensors` (308 MB) is git-ignored. Without it the service will not
start. Copy it in from the archive:

```bash
unzip ~/Downloads/QuickFix_V2_Model.zip model.safetensors -d backend/model-service
```

Everything else the model needs — tokenizer, config, `evidence_head.pt`,
`settings.json` — is committed, so the directory is complete apart from that
tensor file.

## Run it

```bash
cd backend/model-service
python -m pip install -r requirements.txt
python -m uvicorn api:app --host 127.0.0.1 --port 8000
```

First start takes a few seconds while the checkpoint loads; it is loaded once and
reused. `QUICKFIX_THREADS` (default 4) controls CPU threads, `QUICKFIX_MODEL_DIR`
overrides the checkpoint location.

## API

`POST /summarize`

```json
{"category": "Plumbing",
 "reviews": ["The plumber arrived on time and fixed the leak.",
             "The office never called me back."]}
```

```json
{"advantages": "“The plumber arrived on time and fixed the leak.”",
 "disadvantages": "“The office never called me back.”"}
```

Each heading is either up to two quoted source passages or the literal string
`"None"`, which means nothing was selected confidently enough. Passages are
quoted verbatim from the reviews, so the output is evidence rather than prose.

Rejected with `422`: a group over 512 tokens, more than 10 000 characters, more
than 100 reviews, or an empty category.

## How the app reaches it

The mobile app never calls this service directly. It posts to the language
proxy's `/summarize`, and the proxy decides whether to use this model or its own
extractive summariser:

```
Flutter app  →  POST /summarize  →  translation-proxy  →  POST /summarize  →  this service
                {workerName,           {category,            {advantages,
                 target, reviews}       reviews: [en]}        disadvantages}
```

Set `QF_MODEL_URL` on the proxy to enable it:

```bash
QF_MODEL_URL=http://127.0.0.1:8000 node backend/translation-proxy/index.js
```

With `QF_MODEL_URL` unset, the proxy keeps using its built-in TF-IDF summariser
and nothing else changes. That is the fallback whenever this service is down,
slow, or returns `"None"` for both headings — so the summary card on a worker
profile is never empty.

## Limits worth knowing before a demo

- **English input.** The proxy translates reviews to English before calling this
  service and translates the result back, so a non-English reader still gets a
  summary — but the summary passes through two translations and will read less
  naturally than an English one.
- **One category per request.** The category is part of the prompt. The app sends
  the worker's first declared profession.
- **It can miss an issue or mis-assign a passage.** `MODEL-CARD.md` says this
  explicitly, and it is why the app keeps the original reviews visible underneath
  the summary.
- **Serialised inference.** `api.py` holds a lock around the model, so requests
  queue. Fine for a demo and a pilot; a production deployment would need a worker
  pool or batched inference.
