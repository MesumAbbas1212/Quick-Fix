import re

SPLIT = re.compile(
    r"(?<=[.!?])\s+|\s*;\s*|\s+[-–—]\s+|,?\s+(?=(?:but|however|although|except that|yet)\s)",
    re.IGNORECASE,
)


def segments(reviews):
    """Split in source order, preserving the original wording within each passage."""
    if isinstance(reviews, str):
        reviews = reviews.splitlines()
    chunks = []
    for review in reviews:
        for text in SPLIT.split(" ".join(review.split())):
            stripped = text.strip()
            if stripped and any(char.isalpha() for char in stripped):
                chunks.append(stripped)
    return chunks
