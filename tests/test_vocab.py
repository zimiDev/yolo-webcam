from pathlib import Path

import ultralytics
import yaml

from src.world import read_vocab


def test_vocab_has_1500_unique_names_starting_with_coco():
    vocab = read_vocab()
    assert len(vocab) == 1500
    assert len(set(vocab)) == 1500
    assert all(name and name == name.strip() for name in vocab)
    coco = Path(ultralytics.__file__).parent / "cfg" / "datasets" / "coco.yaml"
    names = yaml.safe_load(coco.read_text(encoding="utf-8"))["names"]
    assert vocab[:80] == [names[i] for i in range(80)]
