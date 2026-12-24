import { CLASSES } from "./classes.js";

const $ = (id) => document.getElementById(id);
const video = $("video"), overlay = $("overlay"), ctx = overlay.getContext("2d");
const COLORS = ["#f2b441", "#5fd3bc", "#ff8a70", "#8fb8ff", "#d7a3ff", "#b7dc6a"];

let worker, ready = false, busy = false, facing = "user", mirrored = true;
let genderNote = "";
let last = null, fps = 0, lastTime = 0;

function cameraError(error) {
  if (!navigator.mediaDevices?.getUserMedia)
    return "Bu brauzer kamerani ocholmaydi. Havolani Chrome yoki Safari’da oching (Telegram ichida emas).";
  switch (error?.name) {
    case "NotAllowedError":
      return "Kameraga ruxsat berilmadi. Brauzer sozlamalarida shu sayt uchun kameraga ruxsat bering va qayta urinib ko‘ring. Telegram ichida ochgan bo‘lsangiz, havolani Chrome yoki Safari’da oching.";
    case "NotFoundError":
      return "Kamera topilmadi. Kamerani ulab, qayta urinib ko‘ring.";
    case "NotReadableError":
      return "Kamera boshqa dasturda band. O‘sha dasturni yopib, qayta urinib ko‘ring.";
    default:
      return `Kamera ochilmadi: ${error?.message ?? error}`;
  }
}

async function openCamera() {
  video.srcObject?.getTracks().forEach((t) => t.stop()); // phones allow one camera at a time
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } },
  });
  video.srcObject = stream;
  const actual = stream.getVideoTracks()[0].getSettings().facingMode;
  mirrored = (actual ?? "user") === "user";
  video.classList.toggle("mirror", mirrored);
  last = null;
  await video.play();
}

function startWorker() {
  // Each mode owns its sessions and cached boxes. Keep the camera and loop running.
  worker?.terminate();
  ready = busy = false;
  last = null;
  fps = lastTime = 0;
  genderNote = "";
  draw();
  $("seen").textContent = "Model yuklanmoqda…";
  $("speed").textContent = "";
  worker = new Worker("./worker.js", { type: "module" });
  worker.onmessage = ({ data, target }) => {
    if (target !== worker) return;
    if (data.type === "progress") $("seen").textContent = `Model yuklanmoqda… ${Math.round(data.value * 100)}%`;
    else if (data.type === "preparing") $("seen").textContent = "Model tayyorlanmoqda…";
    else if (data.type === "ready") {
      ready = true;
      $("speed").dataset.backend = data.backend === "webgpu" ? "GPU" : "CPU";
      $("seen").textContent = "Tayyor";
    } else if (data.type === "noGender") genderNote = ", jins modeli yuklanmadi";
    else if (data.type === "result") showResult(data);
    else fail(data.message);
  };
  worker.onerror = (e) => {
    if (e.target === worker) fail(e.message || "worker");
  };
  const backend = new URLSearchParams(location.search).get("backend");
  worker.postMessage({ type: "init", backend, mode: $("mode").value });
}

function fail(message) {
  ready = false;
  last = null;
  draw();
  $("seen").textContent = "Model ishlamadi. Boshqa rejimni tanlang yoki sahifani yangilang.";
  $("speed").textContent = message;
}

const nameOf = (b) => b.gender ?? CLASSES[b.cls];

function showResult(result) {
  busy = false;
  last = result;
  const now = performance.now();
  if (lastTime) {
    const current = 1000 / (now - lastTime);
    fps = fps ? fps * 0.9 + current * 0.1 : current;
  }
  lastTime = now;

  const counts = new Map();
  for (const b of result.boxes) counts.set(nameOf(b), (counts.get(nameOf(b)) ?? 0) + 1);
  $("seen").textContent = [...counts].sort((a, b) => b[1] - a[1])
    .map(([name, n]) => `${n} ta ${name}`).join(", ") || "Tanish narsa ko‘rinmayapti";
  $("speed").textContent = `Sekundiga ${fps.toFixed(fps < 10 ? 1 : 0)} kadr, ${$("speed").dataset.backend}${genderNote}`;
  draw();
}

// Boxes are in video pixels; `view` maps them onto the target canvas.
function drawBoxes(c, boxes, view) {
  c.font = `600 ${view.font}px system-ui, sans-serif`;
  c.textBaseline = "middle";
  for (const b of boxes) {
    const w = (b.x2 - b.x1) * view.scale, h = (b.y2 - b.y1) * view.scale;
    const left = mirrored ? view.width - b.x2 * view.scale : b.x1 * view.scale;
    const x = view.x + left, y = view.y + b.y1 * view.scale;
    c.strokeStyle = c.fillStyle = b.gender === "ayol" ? COLORS[4] : b.gender ? COLORS[3] : COLORS[b.cls % COLORS.length];
    c.lineWidth = view.font / 5;
    c.strokeRect(x, y, w, h);
    const text = `${nameOf(b)} ${Math.round((b.genderScore ?? b.score) * 100)}%`;
    const lh = view.font * 1.6, lw = c.measureText(text).width + view.font;
    const lx = Math.max(view.x, Math.min(x, view.x + view.width - lw));
    const ly = Math.max(view.y, y - lh);
    c.fillRect(lx, ly, lw, lh);
    c.fillStyle = "#10201f";
    c.fillText(text, lx + view.font / 2, ly + lh / 2);
  }
}

function draw() {
  const dpr = window.devicePixelRatio || 1;
  const W = overlay.clientWidth, H = overlay.clientHeight;
  overlay.width = W * dpr;
  overlay.height = H * dpr;
  if (!last) return;
  ctx.scale(dpr, dpr);
  const scale = Math.min(W / last.width, H / last.height);
  const width = last.width * scale;
  drawBoxes(ctx, last.boxes, { scale, width, x: (W - width) / 2, y: (H - last.height * scale) / 2, font: 15 });
}

async function loop() {
  if (ready && !busy && !document.hidden && video.readyState >= 2 && video.videoWidth) {
    busy = true;
    const current = worker;
    try {
      const bitmap = await createImageBitmap(video);
      if (current !== worker) bitmap.close();
      else current.postMessage({ type: "detect", bitmap, conf: Number($("conf").value) }, [bitmap]);
    } catch {
      if (current === worker) busy = false; // the frame vanished while the camera was switching
    }
  }
  requestAnimationFrame(loop);
}

$("start").onclick = async () => {
  $("start").disabled = true;
  $("message").hidden = true;
  try {
    await openCamera();
  } catch (error) {
    $("message").textContent = cameraError(error);
    $("message").hidden = false;
    $("start").disabled = false;
    return;
  }
  $("intro").hidden = true;
  $("confidence").before($("modeLabel"));
  $("bar").hidden = false;
  $("mode").onchange = startWorker;
  startWorker();
  loop();
  const cameras = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput");
  $("flip").hidden = cameras.length < 2;
};

$("flip").onclick = async () => {
  $("flip").disabled = true;
  const previous = facing;
  facing = facing === "user" ? "environment" : "user";
  try {
    await openCamera();
  } catch {
    facing = previous;
    await openCamera().catch((error) => ($("seen").textContent = cameraError(error)));
  }
  $("flip").disabled = false;
};

$("snap").onclick = () => {
  if (!video.videoWidth) return;
  const c = document.createElement("canvas");
  c.width = video.videoWidth;
  c.height = video.videoHeight;
  const g = c.getContext("2d");
  if (mirrored) g.setTransform(-1, 0, 0, 1, c.width, 0);
  g.drawImage(video, 0, 0);
  g.resetTransform();
  if (last) drawBoxes(g, last.boxes, { scale: c.width / last.width, width: c.width, x: 0, y: 0, font: Math.max(15, c.width / 55) });
  c.toBlob((blob) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `kamera-${Date.now()}.jpg`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }, "image/jpeg", 0.92);
};

$("conf").oninput = () => ($("confValue").textContent = `${Math.round($("conf").value * 100)}%`);
addEventListener("resize", draw);
