# 🎥 YOLOv8 Webcam

Real-time object detection on a live webcam with YOLOv8 nano.

**▶️ Try it in your browser: https://zimidev.github.io/yolo-webcam/** (phone or computer, nothing to install)

![Python](https://img.shields.io/badge/python-3.10%2B-blue)
![YOLOv8](https://img.shields.io/badge/model-YOLOv8n-orange)
[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-green)](LICENSE)

![Detections on a sample image](assets/demo.jpg)

## 🌐 Web version

The site in `docs/` runs the model inside the browser with ONNX Runtime Web: WebAssembly on the CPU at 320 px. Adding `?backend=webgpu` to the address uses the GPU at 640 px, but it is off by default because it gave random wrong boxes on Intel Gen12 graphics. There is no server, and video never leaves the device. The interface is in Uzbek.

When a face is visible, the person is labelled `erkak` (male) or `ayol` (female) by the pretrained [face-api](https://github.com/vladmandic/face-api) models (MIT), averaged over frames. Below 75% confidence the label stays `odam` (person). The desktop version does not have this.

It needs an up-to-date browser. Links opened inside Telegram or Instagram may not get camera access; open them in Chrome or Safari instead.

```bash
python -m http.server -d docs 8000      # run it locally at http://localhost:8000
pip install onnx onnxslim               # then re-export the model:
yolo export model=models/yolov8n.pt format=onnx dynamic=True simplify=True opset=17
cp models/yolov8n.onnx docs/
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

The weights (`models/yolov8n.pt`, 6 MB) are downloaded on the first run.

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
python app.py --classes person "cell phone"      # only these classes
python app.py --conf 0.6                         # fewer, more certain detections
python app.py --source video.mp4                 # a video file instead of the camera
python app.py --no-window                        # print detections to the terminal
```

## 📊 Speed

Measured end to end on a live webcam, Intel Core i7-1165G7, CPU only:

| `--imgsz` | FPS |
|---|---|
| 640 (default) | about 15 |
| 320 | about 19 |

## ⚠️ Limitations

- The model knows only the 80 COCO classes (person, car, cup, laptop, ...). Anything else is missed or mislabelled.
- Nano is the smallest YOLOv8 model: fast, but it misses small and distant objects.
- The gender label is a guess from appearance. It can be wrong, more often with side views, poor light, masks and children, and it says nothing about how a person identifies. Its accuracy has not been measured here. Do not use it for decisions about people.
- Recordings use the frame rate measured when recording starts, so playback speed is approximate.

Both versions process video locally, and `captures/` is ignored by git.

## 🧪 Tests

```bash
pip install pytest
python -m pytest
```

## 📄 Credits and license

Model and sample image: [Ultralytics](https://github.com/ultralytics/ultralytics), AGPL-3.0. This project uses the same license.
