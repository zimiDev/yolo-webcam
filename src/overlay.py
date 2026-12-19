"""Drawing helpers and the FPS counter. No model or camera needed here."""

import time
from collections import Counter

import cv2

FONT = cv2.FONT_HERSHEY_SIMPLEX
PALETTE = [  # BGR
    (80, 175, 76), (54, 130, 245), (230, 150, 40), (200, 80, 170),
    (60, 200, 220), (90, 90, 230), (190, 190, 60), (150, 110, 240),
]


class FpsMeter:
    """Exponentially smoothed frames per second."""

    def __init__(self, smoothing=0.9, clock=time.perf_counter):
        self.smoothing = smoothing
        self.clock = clock
        self.last = None
        self.fps = 0.0

    def tick(self):
        now = self.clock()
        if self.last is not None and now > self.last:
            current = 1.0 / (now - self.last)
            if self.fps:
                current = self.smoothing * self.fps + (1 - self.smoothing) * current
            self.fps = current
        self.last = now
        return self.fps


def summarize(names):
    """['person', 'cup', 'person'] -> 'person: 2, cup: 1'"""
    counts = Counter(names).most_common()
    return ", ".join(f"{name}: {n}" for name, n in counts) or "nothing detected"


def draw_detections(frame, detections):
    """Draw (class_id, name, confidence, (x1, y1, x2, y2)) tuples in place."""
    for class_id, name, conf, (x1, y1, x2, y2) in detections:
        color = PALETTE[class_id % len(PALETTE)]
        cv2.rectangle(frame, (x1, y1), (x2, y2), color, 2)
        label = f"{name} {conf:.0%}"
        (w, h), base = cv2.getTextSize(label, FONT, 0.55, 1)
        top = max(y1 - h - base - 4, 0)  # keep the label inside the frame
        cv2.rectangle(frame, (x1, top), (x1 + w + 6, top + h + base + 4), color, -1)
        cv2.putText(frame, label, (x1 + 3, top + h + 2), FONT, 0.55,
                    (255, 255, 255), 1, cv2.LINE_AA)
    return frame


def draw_status(frame, text):
    cv2.rectangle(frame, (0, frame.shape[0] - 28), (frame.shape[1], frame.shape[0]),
                  (30, 30, 30), -1)
    cv2.putText(frame, text, (8, frame.shape[0] - 9), FONT, 0.5,
                (255, 255, 255), 1, cv2.LINE_AA)
    return frame
