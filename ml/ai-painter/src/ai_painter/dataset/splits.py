from collections.abc import Iterable
from hashlib import sha256


def stable_validation_index(sample_ids: list[str]) -> int:
    return min(
        range(len(sample_ids)),
        key=lambda index: sha256(sample_ids[index].encode("utf-8")).hexdigest(),
    )


def split_sample_ids(sample_ids: Iterable[str], validation_ratio: float) -> tuple[list[str], list[str]]:
    train: list[str] = []
    validation: list[str] = []
    threshold = round(validation_ratio * 10_000)
    for sample_id in sample_ids:
        bucket = int(sha256(sample_id.encode("utf-8")).hexdigest()[:8], 16) % 10_000
        (validation if bucket < threshold else train).append(sample_id)
    if len(train) >= 2 and not validation:
        validation.append(train.pop(stable_validation_index(train)))
    elif len(validation) >= 2 and not train:
        train.append(validation.pop())
    return train, validation
