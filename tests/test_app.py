from types import SimpleNamespace

import pytest

from app import detect, plan_detection


class FakeModel:
    def __init__(self, names):
        self.names = dict(enumerate(names))
        self.calls = []

    def predict(self, frame, classes=None, **_):
        self.calls.append(classes)
        box = SimpleNamespace(cls=1, conf=0.5, xyxy=[(0, 1, 2, 3)])
        return [SimpleNamespace(boxes=[box])]


def models():
    return [(0, FakeModel(["person", "bus"])), (80, FakeModel(["alpaca", "boy"]))]


def test_detections_are_merged_with_global_ids():
    found = detect(plan_detection(models(), None), None, 0.4, 320)
    assert [(d[0], d[1]) for d in found] == [(1, "bus"), (81, "boy")]


def test_class_filter_skips_a_model_with_nothing_to_find():
    coco, world = pair = models()
    detect(plan_detection(pair, ["person"]), None, 0.4, 320)
    assert coco[1].calls == [[0]] and world[1].calls == []
    detect(plan_detection(pair, ["boy", "bus"]), None, 0.4, 320)
    assert coco[1].calls[-1] == [1] and world[1].calls == [[1]]


def test_unknown_class_exits():
    with pytest.raises(SystemExit):
        plan_detection(models(), ["nosuch"])
