"""Build vocab/objects1500.txt from the class lists bundled with ultralytics.

Run from the repository root:  python -m scripts.build_vocab
"""

import re
import sys
from pathlib import Path

import ultralytics
import yaml

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "vocab" / "objects1500.txt"
SIZE = 1500
SOURCES = ["coco", "lvis", "Objects365", "open-images-v7"]  # earlier ones win
# Here the trailing "s" makes a different object, not a plural.
NOT_PLURALS = {"glasses"}


def normalize(name):
    """'Trash bin/Can' -> 'trash bin', 'bow (weapon)' -> 'bow'"""
    name = re.sub(r"\([^)]*\)", " ", name.split("/")[0].replace("_", " "))
    return " ".join(name.lower().split())


def singular(name):
    """Comparison key that is the same for a name and its simple plural."""
    if name.split()[-1] in NOT_PLURALS:
        return name
    if name.endswith("ies") and len(name.split()[-1]) > 4:
        return name[:-3] + "y"
    if name.endswith(("ches", "shes", "sses", "xes")):
        return name[:-2]
    if name.endswith("s") and not name.endswith("ss"):
        return name[:-1]
    return name


def dataset_names(dataset):
    path = Path(ultralytics.__file__).parent / "cfg" / "datasets" / f"{dataset}.yaml"
    names = yaml.safe_load(path.read_text(encoding="utf-8"))["names"]
    return [names[i] for i in sorted(names)]


def build_vocab(size=SIZE):
    # COCO goes in untouched, so ids 0-79 match the 80-class model (0 = person).
    vocab = dataset_names(SOURCES[0])
    seen = {singular(name) for name in vocab}
    for dataset in SOURCES[1:]:
        for raw in dataset_names(dataset):
            name = normalize(raw)
            if not name or name.startswith("other ") or singular(name) in seen:
                continue
            seen.add(singular(name))
            vocab.append(name)
    if len(vocab) < size:
        sys.exit(f"Only {len(vocab)} unique names, need {size}.")
    return vocab[:size]


def main():
    vocab = build_vocab()
    OUTPUT.parent.mkdir(exist_ok=True)
    OUTPUT.write_text("".join(f"{name}\n" for name in vocab), encoding="utf-8")
    print(f"Wrote {len(vocab)} names to {OUTPUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
