# 🎥 YOLO Webcam

Real-time detection of up to **1500 object classes** on a live webcam. The browser starts in Fast mode with 80 classes. Full mode and the desktop default combine both models below.

| Model | Classes |
|---|---|
| YOLOv8 nano | the 80 COCO classes (person, car, cup, laptop, ...) |
| YOLO-World v2 small | the other 1420 names |

**▶️ Try it in your browser: https://zimidev.github.io/yolo-webcam/** (phone or computer, nothing to install)

![Python](https://img.shields.io/badge/python-3.10%2B-blue)
![YOLO-World](https://img.shields.io/badge/model-YOLOv8n_%2B_YOLO--World-orange)
[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-green)](LICENSE)

![Detections on a sample image](assets/demo.jpg)

[![Regression tests](https://github.com/zimiDev/yolo-webcam/actions/workflows/tests.yml/badge.svg)](https://github.com/zimiDev/yolo-webcam/actions/workflows/tests.yml)

## 🌐 Web version

The site in `docs/` runs detection in the browser with ONNX Runtime Web. It uses WebAssembly on the CPU at 320 px by default. Adding `?backend=webgpu` to the address uses the GPU at 640 px, but it is off by default because it gave random wrong boxes on Intel Gen12 graphics. There is no server, and video never leaves the device. The interface supports English and Uzbek; class names are shown in English. It offers a local image test (a clean sample photo is bundled), camera start/stop, fullscreen, snapshots, and live processing metrics.

Choose a mode before starting the camera or switch while it runs. Switching restarts detection and keeps the camera open.

- **Fast (default)** detects 80 COCO classes with YOLOv8n (about 13 MB). It never requests YOLO-World.
- **Full** detects 1500 classes with YOLOv8n and YOLO-World (about 67 MB total). It runs more slowly on a CPU. See [Speed](#-speed).

These sizes cover the object detectors only. The runtime loads separately in both modes, and the face model loads only if enabled.

Optional face-based label guesses are disabled by default. If enabled, when a face is visible, the person is labelled `erkak` (male) or `ayol` (female) by the pretrained [face-api](https://github.com/vladmandic/face-api) models (MIT), averaged over frames. Below 75% confidence the label stays `person`. The desktop version does not have this.

It needs an up-to-date browser. Links opened inside Telegram or Instagram may not get camera access; open them in Chrome or Safari instead.

```bash
python -m http.server -d docs 8000      # run it locally at http://localhost:8000
```

## 🚀 Desktop version

```bash
git clone https://github.com/zimiDev/yolo-webcam.git
cd yolo-webcam
python -m venv .venv
source .venv/bin/activate        # fish: source .venv/bin/activate.fish
pip install torch torchvision --index-url https://download.pytorch.org/whl/cpu   # CPU only, much smaller
pip install -r requirements.txt
python app.py
```

The first run downloads `models/yolov8n.pt` (6 MB) and builds `models/yolo-world-1420.pt`: it downloads the YOLO-World weights (26 MB) and the CLIP text encoder (about 340 MB, saved in the ultralytics weights folder), turns the 1420 names into embeddings and saves the result. Later runs load those files directly. Installing CLIP from `requirements.txt` needs `git`.

## 📚 Vocabulary

No model is trained here. [YOLO-World](https://docs.ultralytics.com/models/yolo-world/) detects objects from their names, and the names are fixed in [`vocab/objects1500.txt`](vocab/objects1500.txt): the 80 COCO classes first (same ids as COCO models, 0 is `person`), then names from LVIS, Objects365 and Open Images, up to 1500. Plurals and repeats are removed, and the list is cut at 1500, so the last names from Open Images (alphabetically after `light`) are left out. YOLOv8n handles ids 0–79 and YOLO-World ids 80–1499.

To regenerate the list and the model:

```bash
python -m scripts.build_vocab            # vocab/objects1500.txt
pip install onnx onnxslim
python -m scripts.export_world           # models/yolo-world-1420.pt, docs/yolo-world-1420.onnx, docs/classes.js
```

After editing only the list, run the second command; it rebuilds the model.

The browser's COCO model is exported separately:

```bash
yolo export model=models/yolov8n.pt format=onnx dynamic=True simplify=True opset=17
cp models/yolov8n.onnx docs/
```

## ⌨️ Keys

| Key | Action |
|---|---|
| `q` / `Esc` | Quit |
| `s` | Save a snapshot to `captures/` |
| `r` | Start or stop recording to `captures/` |
| `Space` | Pause; any key resumes |

## ⚙️ Options

```bash
python app.py --imgsz 320                        # faster, weaker on small objects
python app.py --no-world                         # only the 80 COCO classes, much faster
python app.py --weights my-coco-model.pt         # replaces YOLOv8n
python app.py --world-weights my-world-model.pt  # replaces the 1420-class model
python app.py --classes person "cell phone"      # only these classes
python app.py --conf 0.6                         # fewer, more certain detections
python app.py --source video.mp4                 # a video file instead of the camera
python app.py --no-window                        # print detections to the terminal
```

## 📊 Speed

Model time per frame on the sample image (810×1080), Intel Core i7-1165G7, CPU only. Camera and drawing time are not included, and live webcam speed has not been measured.

| Desktop, `--imgsz` | Both models (default) | `--no-world` |
|---|---|---|
| 640 (default) | about 250 ms (4 FPS) | about 40 ms |
| 320 | about 85 ms (12 FPS) | about 18 ms |

Both web modes run YOLOv8n on every frame. Full also runs YOLO-World on the first frame and every sixth frame after that (`WORLD_EVERY` in `docs/worker.js`), showing its last boxes in between, so people and the other COCO objects stay live while rarer objects update about once a second. In Node on the same machine, Full at 320 px with WebAssembly averaged about **255 ms per frame (4 FPS)**. Running YOLO-World on every frame took about 720 ms, and YOLOv8n alone took about 115 ms. A single-image browser smoke test is documented below; physical webcam speed and phone performance remain unmeasured.

### Reproduce live camera benchmarks (opt-in)

1. Open [the benchmark-enabled demo](https://zimidev.github.io/yolo-webcam/?benchmark=1) in a supported browser. Open Developer Tools → Console.
2. Start the camera in Fast mode and keep the tab visible until `[YOLO local benchmark]` appears. Repeat in Full mode; changing mode starts a fresh measurement.
3. Record device/browser, model mode, execution backend, source dimensions, mean/p50/p95 worker latency, and detection FPS. The report excludes the first 10 detections and measures the following 60. It includes no images and is not uploaded. The detection FPS is result updates per second, not camera capture FPS.
4. For Fast mode, reload with the Network panel open, disable cache and verify no request for `yolo-world-1420.onnx`. Record accuracy separately on an annotated, licensed test set; latency is not accuracy.

No new real-camera measurement is claimed until these steps are completed on a physical device.

### Live-site image smoke test — 2026-12-28

The deployed site was opened in a desktop cloud browser using CPU/WASM, 40% confidence, and the sample bundled at the time, which already had boxes drawn on it. The visible model status reached Ready in Fast, Full and Fast again.

| Mode | Objects shown | UI-reported worker latency |
|---|---:|---:|
| Fast | 3 | 150 ms |
| Full | 6 | 859 ms |
| Fast after switching back | 3 | 135 ms |

These are individual sample-image measurements, not averages or live camera FPS. The test verified switching and visible inference output, not object accuracy or model network traffic. The independent source/regression checks establish Fast's model-selection behavior; browser network traces and physical camera measurements are still required for end-to-end evidence.

## ⚠️ Limitations

- **Why two models:** YOLO-World alone, given all 1500 names, often missed people. On the sample image its best `person` score was about 0.3, below the threshold of 0.4, against about 0.9 with only the 80 COCO names. So YOLOv8n keeps the COCO classes, at the cost of speed and a bigger download.
- 1500 names does not mean 1500 reliable classes. Rare and very specific names are often missed or confused with similar ones. Accuracy has not been measured here.
- One object can be boxed by both models under different names: the sample bus is both `bus` and `school bus`, and a person also gets a box for their `trench coat`.
- Some names overlap in meaning (for example `couch` and `sofa`), so one object can get either label.
- These are small models: they miss small and distant objects, especially at 320 px.
- The gender label is a guess from appearance. It can be wrong, more often with side views, poor light, masks and children, and it says nothing about how a person identifies. Its accuracy has not been measured here. Do not use it for decisions about people.
- Recordings use the frame rate measured when recording starts, so playback speed is approximate.

Both versions process video locally, and `captures/` is ignored by git.

## 🧪 Tests

```bash
pip install pytest
python -m pytest
node --test tests/*.test.mjs  # Node 22.15+ or 24, no webcam or weights needed
```

## 📄 Credits and license

Models (YOLOv8 nano and [YOLO-World](https://docs.ultralytics.com/models/yolo-world/) v2 small) and sample image: [Ultralytics](https://github.com/ultralytics/ultralytics), AGPL-3.0. This project uses the same license.

Class names come from [COCO](https://cocodataset.org), [LVIS](https://www.lvisdataset.org), [Objects365](https://www.objects365.org) and [Open Images](https://storage.googleapis.com/openimages/web/index.html), as listed in the dataset files bundled with Ultralytics.

