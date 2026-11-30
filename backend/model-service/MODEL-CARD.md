# QuickFix T5 v1.1 Small • version 2

This is the trained English service-review model and a Python backend for evaluating it in QuickFix. The model selects up to two original passages under each heading. The literal string `None` means it selected no passage confidently enough. It can miss an issue, assign a passage to the wrong heading, or select a quote whose meaning depends on its surrounding sentences. Keep the original reviews visible during testing.

## Run locally

The packaged model was verified with Python 3.12. From the directory containing this README, install the dependencies and start the server.

```bash
python -m pip install -r requirements.txt
python -m uvicorn api:app --host 127.0.0.1 --port 8000
```

Open http://127.0.0.1:8000/docs on the backend computer. The `POST /summarize` endpoint takes a service category and a list of English reviews for one provider. It returns `advantages` and `disadvantages` as strings.

```json
{"category":"Plumbing","reviews":["The plumber arrived on time and fixed the leak.","The office never called me back."]}
```

You can also import the model directly in Python.

```python
from quickfix import load_model, summarize_worker

model = load_model(".")
result = summarize_worker(
    ["The plumber arrived on time and fixed the leak.", "The office never called me back."],
    "Plumbing",
    model,
)
print(result)
```

Load the checkpoint once on the backend. The run was evaluated on short English groups. The endpoint returns HTTP 422 when a group exceeds the 512-token model limit. It also rejects more than 100 reviews per request or more than 10,000 input characters. Empty reviews return two empty-evidence headings. This local endpoint is intended for internal testing. The Flutter production app has not been connected or deployed as part of this run.

## What the weights contain

I started with `google/t5-v1_1-small` at revision `8a88af75516269158a3aa488d1abdfd3d5e4ee49`. This run updated the last three encoder and decoder blocks, final layer norms and a small clause-classification head. Other weights were frozen. Joint training learned the two-heading text target and how to identify supporting clauses. The shipped endpoint uses the clause head. Use the supplied loader to reproduce the tested behavior.

The selected checkpoint is `clean_refined`, trained for 280 cumulative optimizer updates with 8 examples per update, sampled with replacement. It used a pool of 4,972 training records. This number includes examples that teach only whether a clause is praise, criticism or background. It is not a count of independently annotated summaries or a claim that every record was sampled. The final settings are in settings.json.

## Evaluation

Both headings passed the content and presence check on 25/32 new businesses. At least one principal complaint was captured in 23/23 complaint-bearing groups. This was an assistant-labelled evaluation on Yelp business reviews, not an independent evaluation by QuickFix customers. Use the accompanying results for the full breakdown.
