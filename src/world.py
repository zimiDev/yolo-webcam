"""Build the YOLO-World model for the names in the vocabulary that COCO lacks.

The 1500-name vocabulary starts with the 80 COCO classes, which yolov8n detects.
YOLO-World gets the other 1420: with all 1500, people were often missed.

YOLO-World turns class names into text embeddings. Doing that once and saving the
result gives an ordinary detector that no longer needs the text encoder to run.
"""

from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
VOCAB = ROOT / "vocab" / "objects1500.txt"
BASE_WEIGHTS = ROOT / "models" / "yolov8s-worldv2.pt"  # downloaded automatically
WEIGHTS = ROOT / "models" / "yolo-world-1420.pt"
COCO_COUNT = 80  # global id of the first YOLO-World class


def read_vocab(path=VOCAB):
    return Path(path).read_text(encoding="utf-8").splitlines()


def build_model(output=WEIGHTS):
    """Save the base model with the non-COCO names built in. The first run downloads CLIP."""
    from ultralytics import YOLOWorld

    model = YOLOWorld(str(BASE_WEIGHTS))
    model.set_classes(read_vocab()[COCO_COUNT:])
    Path(output).parent.mkdir(parents=True, exist_ok=True)
    model.save(str(output))
    return Path(output)
