"""Trained English service review model and evidence selection used by the QuickFix API."""
import json
import re
from pathlib import Path

import torch
from torch import nn
from transformers import AutoTokenizer, T5ForConditionalGeneration

from common_text import segments


TAGS = "OPN"  # Neutral/background, praise, complaint
_GENERIC = re.compile(
    r"(?:i |we )?(?:would |highly |definitely )?(?:not )?"
    r"recommend(?: (?:them|it|this|this place))?[!. ]*|"
    r"(?:thank you|thanks|great|excellent|awesome|great job|terrible|good job|avoid)[!. ]*",
    re.IGNORECASE,
)


def encoded(tokenizer, clauses, category):
    prompt = "Summarize advantages and disadvantages. " + category + ":"
    ids = tokenizer.encode(prompt, add_special_tokens=False)
    membership = [-1] * len(ids)
    marker = tokenizer.convert_tokens_to_ids("<extra_id_0>")
    for index, clause in enumerate(clauses):
        tokens = [marker] + tokenizer.encode(clause, add_special_tokens=False)
        ids.extend(tokens)
        membership.extend([index] * len(tokens))
    return ids + [tokenizer.eos_token_id], membership + [-1]


def pack(examples, pad=0):
    """Pad tokens and construct a matrix that averages representations over each clause."""
    length = max(len(tokens) for tokens, _, _ in examples)
    count = max(num_clauses for _, _, num_clauses in examples)
    ids = torch.full((len(examples), length), pad, dtype=torch.long)
    mask = torch.zeros_like(ids)
    pool = torch.zeros(len(examples), count, length)
    for row, (tokens, membership, _) in enumerate(examples):
        ids[row, :len(tokens)] = torch.tensor(tokens)
        mask[row, :len(tokens)] = 1
        for column, index in enumerate(membership):
            if index >= 0:
                pool[row, index, column] = 1
    return ids, mask, pool / pool.sum(-1, keepdim=True).clamp(min=1)


def make_head(size):
    return nn.Sequential(nn.LayerNorm(size), nn.Linear(size, 192), nn.GELU(),
                         nn.Dropout(.10), nn.Linear(192, 3))


def load_model(directory, device=None):
    path = Path(directory)
    device = device or ("cuda" if torch.cuda.is_available() else "cpu")
    tokenizer = AutoTokenizer.from_pretrained(path, use_fast=False)
    model = T5ForConditionalGeneration.from_pretrained(path).to(device).eval()
    head = make_head(model.config.d_model).to(device)
    head.load_state_dict(torch.load(path / "evidence_head.pt", map_location=device, weights_only=True))
    head.eval()
    settings_file = path / "settings.json"
    settings = json.loads(settings_file.read_text()) if settings_file.exists() else {}
    return tokenizer, model, head, settings


def render(clauses, probabilities, threshold=.55, margin=.10):
    """Return both displayed headings and the source-clause indices supporting each."""
    result, indices = {}, {}
    for key, label in [("advantages", 1), ("disadvantages", 2)]:
        ranked = []
        for index, scores in enumerate(probabilities):
            competitor = max(score for j, score in enumerate(scores) if j != label)
            if scores[label] < threshold or scores[label] - competitor < margin:
                continue
            clause = clauses[index]
            words = set(re.findall(r"\w+", clause.lower()))
            specificity = min(len(words), 19) / 19
            rank = scores[label] + .13 * specificity - .27 * bool(_GENERIC.fullmatch(clause))
            ranked.append((rank, index, words))
        chosen = []
        for _, index, words in sorted(ranked, key=lambda item: (-item[0], item[1])):
            if any(len(words & other) / max(1, len(words | other)) > .55 for _, other in chosen):
                continue
            chosen.append((index, words))
            if len(chosen) == 2:
                break
        indices[key] = sorted(index for index, _ in chosen)
        result[key] = " ".join("“" + clauses[i] + "”" for i in indices[key]) or "None"
    return result, indices


@torch.inference_mode()
def predict_batch(rows, loaded, do_generate=True):
    tokenizer, model, head, _ = loaded
    examples = []
    for row in rows:
        tokens, membership = encoded(tokenizer, row["clauses"], row["c"])
        if len(tokens) > 512:
            raise ValueError("The group exceeds the 512-token input limit.")
        examples.append((tokens, membership, len(row["clauses"])))
    ids, mask, pool = pack(examples, tokenizer.pad_token_id)
    mask = mask.to(model.device)
    encoded_output = model.encoder(input_ids=ids.to(model.device), attention_mask=mask, return_dict=True)
    clause_vectors = pool.to(model.device) @ encoded_output.last_hidden_state
    probabilities = head(clause_vectors).softmax(-1).cpu().tolist()
    strings = [""] * len(rows)
    if do_generate:
        tokens = model.generate(encoder_outputs=encoded_output, attention_mask=mask,
                                num_beams=1, do_sample=False, max_new_tokens=78, no_repeat_ngram_size=4)
        strings = tokenizer.batch_decode(tokens, skip_special_tokens=True)
    return [(scores[:len(row["clauses"])], text) for row, scores, text in zip(rows, probabilities, strings)]


@torch.inference_mode()
def summarize_worker(reviews, category, loaded):
    if isinstance(reviews, str):
        reviews = [reviews]
    if not isinstance(reviews, (list, tuple)) or not all(isinstance(s, str) for s in reviews):
        raise TypeError("Supply a list of review texts for one worker.")
    if not isinstance(category, str) or not category.strip():
        raise ValueError("Supply one service category.")
    clauses = segments(reviews)
    if not clauses:
        return {"advantages": "None", "disadvantages": "None"}
    settings = loaded[3]
    row = {"c": category, "clauses": clauses}
    scores, generated = predict_batch([row], loaded, do_generate=settings["mode"] == "generation")[0]
    if settings["mode"] == "generation":
        return parse_summary(generated)
    weight = settings.get("solo_weight", 0.0)
    if weight:
        separate = [{"c": category, "clauses": [clause]} for clause in clauses]
        single_scores = []
        for start in range(0, len(separate), 24):
            batch = predict_batch(separate[start:start + 24], loaded, do_generate=False)
            single_scores.extend(probabilities[0] for probabilities, _ in batch)
        scores = [[(1 - weight) * group + weight * single for group, single in zip(a, b)]
                  for a, b in zip(scores, single_scores)]
    return render(clauses, scores, settings["threshold"], settings["margin"])[0]


def parse_summary(text):
    pattern = r"\s*Advantages\s*:\s*(.+?)\s*Disadvantages\s*:\s*(.+?)\s*"
    match = re.fullmatch(pattern, text, re.IGNORECASE | re.DOTALL)
    if not match:
        raise ValueError("The model produced an incomplete two-section summary.")
    return dict(zip(("advantages", "disadvantages"), match.groups()))
