"""Local QuickFix backend. Start from the extracted model directory with uvicorn api:app."""
import os
from contextlib import asynccontextmanager
from pathlib import Path
from threading import Lock

import torch
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from quickfix import load_model, summarize_worker


class ReviewGroup(BaseModel):
    model_config = ConfigDict(extra="forbid")
    category: str = Field(min_length=1, max_length=100)
    reviews: list[str] = Field(max_length=100)


@asynccontextmanager
async def lifespan(app):
    torch.set_num_threads(int(os.getenv("QUICKFIX_THREADS", "4")))
    directory = Path(os.getenv("QUICKFIX_MODEL_DIR", Path(__file__).parent))
    app.state.model = load_model(directory)
    app.state.inference_lock = Lock()
    yield


app = FastAPI(title="QuickFix review summary", lifespan=lifespan)


@app.post("/summarize")
def summarize(group: ReviewGroup) -> dict[str, str]:
    # Return the same two keys for an empty provider history.
    if sum(map(len, group.reviews)) > 10000:
        raise HTTPException(422, detail="Shorten the group. It exceeds the input limit.")
    try:
        with app.state.inference_lock:
            return summarize_worker(group.reviews, group.category, app.state.model)
    except ValueError as error:
        raise HTTPException(422, detail=str(error)) from error
