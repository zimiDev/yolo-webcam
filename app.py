"""Real-time detection of 1500 object classes on a webcam.

YOLOv8 nano finds the 80 COCO classes and YOLO-World v2 small the other 1420.

Run from the repository root:  python app.py
Keys:  q / Esc quit,  s snapshot,  r start or stop recording,  space pause
"""

import argparse
import sys
from datetime import datetime
from pathlib import Path

import cv2
from ultralytics import YOLO

from src.overlay import FpsMeter, draw_detections, draw_status, summarize
from src.world import COCO_COUNT, WEIGHTS, build_model

ROOT = Path(__file__).resolve().parent
CAPTURES = ROOT / "captures"
WINDOW = "YOLO webcam"


def parse_args():
    p = argparse.ArgumentParser(description="YOLO webcam object detection")
    p.add_argument("--source", default="0", help="camera index or video file (default: 0)")
    p.add_argument("--weights", default=str(ROOT / "models" / "yolov8n.pt"),
                   help="80-class COCO model, downloaded automatically if missing")
    p.add_argument("--world-weights", default=str(WEIGHTS),
                   help="model for the other 1420 classes, built automatically if missing")
    p.add_argument("--no-world", action="store_true",
                   help="detect only the 80 COCO classes; much faster")
    p.add_argument("--conf", type=float, default=0.4, help="minimum confidence")
    p.add_argument("--imgsz", type=int, default=640, help="inference size; 320 is faster")
    p.add_argument("--classes", nargs="+", metavar="NAME",
                   help='only detect these, e.g. --classes person "cell phone"')
    p.add_argument("--width", type=int, default=1280)
    p.add_argument("--height", type=int, default=720)
    p.add_argument("--no-window", action="store_true", help="print detections only")
    p.add_argument("--max-frames", type=int, default=0, help="stop after N frames")
    return p.parse_args()


def open_source(source, width, height):
    is_camera = source.isdigit()
    cap = cv2.VideoCapture(int(source) if is_camera else source)
    if not cap.isOpened():
        sys.exit(f"Cannot open source '{source}'. Is the camera used by another app?")
    if is_camera:
        # MJPG lets USB webcams deliver 720p at full speed; raw YUYV often cannot.
        cap.set(cv2.CAP_PROP_FOURCC, cv2.VideoWriter_fourcc(*"MJPG"))
        cap.set(cv2.CAP_PROP_FRAME_WIDTH, width)
        cap.set(cv2.CAP_PROP_FRAME_HEIGHT, height)
        cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)  # show the newest frame, not a queue
    return cap, is_camera


def class_ids(names, wanted):
    if not wanted:
        return None
    by_name = {name: i for i, name in names.items()}
    unknown = [w for w in wanted if w not in by_name]
    if unknown:
        available = ", ".join(by_name)
        if len(by_name) > 100:
            available = "see vocab/objects1500.txt"
        sys.exit(f"Unknown classes: {', '.join(unknown)}\nAvailable: {available}")
    return [by_name[w] for w in wanted]


def load_models(args):
    """[(global id of the model's first class, model), ...]"""
    models = [(0, YOLO(args.weights))]
    if not args.no_world:
        if Path(args.world_weights).resolve() == WEIGHTS and not WEIGHTS.exists():
            print("Building the YOLO-World model (first run only, downloads about 400 MB)...")
            build_model()
        models.append((COCO_COUNT, YOLO(args.world_weights)))  # YOLO() handles world models
    return models


def plan_detection(models, wanted):
    """[(offset, model, its own class ids or None), ...], without models that have nothing to find."""
    names = {offset + i: name for offset, model in models for i, name in model.names.items()}
    ids = class_ids(names, wanted)
    if ids is None:
        return [(offset, model, None) for offset, model in models]
    plan = [(offset, model, [i - offset for i in ids if i - offset in model.names])
            for offset, model in models]
    return [step for step in plan if step[2]]


def detect(plan, frame, conf, imgsz):
    """Run every planned model on the frame and merge the results, with global class ids."""
    detections = []
    for offset, model, ids in plan:
        result = model.predict(frame, conf=conf, imgsz=imgsz, classes=ids, verbose=False)[0]
        detections += [
            (offset + int(b.cls), model.names[int(b.cls)], float(b.conf),
             tuple(map(int, b.xyxy[0])))
            for b in result.boxes
        ]
    return detections


def capture_path(suffix):
    CAPTURES.mkdir(exist_ok=True)
    return str(CAPTURES / f"{datetime.now():%Y%m%d-%H%M%S-%f}{suffix}")


def main():
    args = parse_args()
    plan = plan_detection(load_models(args), args.classes)
    cap, is_camera = open_source(args.source, args.width, args.height)
    meter, writer, frames = FpsMeter(), None, 0

    try:
        while True:
            ok, frame = cap.read()
            if not ok:
                if is_camera:
                    sys.exit("The camera stopped sending frames.")
                break  # end of the video file
            if is_camera:
                frame = cv2.flip(frame, 1)  # mirror view

            detections = detect(plan, frame, args.conf, args.imgsz)
            fps = meter.tick()
            frames += 1
            status = f"{fps:4.1f} FPS | {summarize([d[1] for d in detections])}"

            if args.no_window:
                print(status)
            else:
                draw_detections(frame, detections)
                draw_status(frame, status)
                if writer:
                    writer.write(frame)
                    cv2.circle(frame, (frame.shape[1] - 24, 24), 9, (0, 0, 255), -1)
                cv2.imshow(WINDOW, frame)

                key = cv2.waitKey(1) & 0xFF
                if key == ord(" "):
                    key = cv2.waitKey(0) & 0xFF
                    meter.last = None  # do not count the pause
                if key in (ord("q"), 27):
                    break
                if key == ord("s"):
                    path = capture_path(".jpg")
                    cv2.imwrite(path, frame)
                    print("Saved", path)
                elif key == ord("r"):
                    if writer:
                        writer.release()
                        writer = None
                        print("Recording stopped")
                    else:
                        path = capture_path(".mp4")
                        size = (frame.shape[1], frame.shape[0])
                        writer = cv2.VideoWriter(
                            path, cv2.VideoWriter_fourcc(*"mp4v"), max(fps, 1.0), size)
                        print("Recording to", path)
                if cv2.getWindowProperty(WINDOW, cv2.WND_PROP_VISIBLE) < 1:
                    break  # closed with the mouse

            if args.max_frames and frames >= args.max_frames:
                break
    except KeyboardInterrupt:
        pass
    finally:
        cap.release()
        if writer:
            writer.release()
        if not args.no_window:
            cv2.destroyAllWindows()


if __name__ == "__main__":
    main()
