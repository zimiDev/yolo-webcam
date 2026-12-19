import numpy as np
import pytest

from src.overlay import FpsMeter, draw_detections, summarize


def test_summarize_counts_most_common_first():
    assert summarize(["cup", "person", "person"]) == "person: 2, cup: 1"
    assert summarize([]) == "nothing detected"


def test_fps_meter_steady_rate():
    times = iter([0.0, 0.1, 0.2, 0.3])
    meter = FpsMeter(clock=lambda: next(times))
    assert meter.tick() == 0.0
    for _ in range(3):
        fps = meter.tick()
    assert fps == pytest.approx(10.0)


def test_draw_detections_at_frame_edge():
    frame = np.zeros((120, 160, 3), dtype=np.uint8)
    draw_detections(frame, [(0, "person", 0.9, (0, 0, 159, 119))])
    assert frame.any()
