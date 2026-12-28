// Runs the model off the main thread so the video stays smooth.
import { addGender, loadGender } from "./gender.js";
import { decode, letterbox } from "./postprocess.js";

const ORT = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/";
const BACKENDS = {
  webgpu: { file: "ort.webgpu.min.mjs", size: 640 },
  wasm: { file: "ort.wasm.min.mjs", size: 320 }, // smaller input keeps CPUs usable
};

// `offset` is the global id of a model's first class.
const COCO = { url: "./yolov8n.onnx", offset: 0 };
const WORLD = { url: "./yolo-world-1420.onnx", offset: 80 };

// YOLO-World is ~6x slower than yolov8n on wasm, so it runs on every Nth frame
// and its last boxes are shown in between; people and COCO objects stay live.
const WORLD_EVERY = 6;

let ort, sessions, size, canvas, ctx;
let frame = 0, worldBoxes = [], lastConf, lastWidth, lastHeight;
let pixels;

async function download(models) {
  const responses = await Promise.all(models.map(({ url }) => fetch(url)));
  const failed = responses.find((res) => !res.ok);
  if (failed) throw new Error(`model: HTTP ${failed.status}`);
  // Progress needs every size, and compressed responses report the wrong one.
  const sizes = responses.map((res) =>
    res.headers.get("content-encoding") ? 0 : Number(res.headers.get("content-length")));
  const total = sizes.every(Boolean) ? sizes.reduce((a, b) => a + b) : 0;
  let got = 0;
  return Promise.all(responses.map(async (res, i) => {
    const reader = res.body.getReader();
    const chunks = [];
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      got += value.length;
      if (total) postMessage({ type: "progress", value: got / total });
    }
    const bytes = new Uint8Array(await new Blob(chunks).arrayBuffer());
    return { bytes, offset: models[i].offset };
  }));
}

async function infer(session, pixels) {
  const input = new ort.Tensor("float32", pixels, [1, 3, size, size]);
  const outputs = await session.run({ [session.inputNames[0]]: input });
  const out = outputs[session.outputNames[0]];
  const data = await out.getData();
  return { data, dims: out.dims };
}

async function start(backend, models) {
  ort = await import(ORT + BACKENDS[backend].file);
  ort.env.wasm.wasmPaths = ORT;
  ort.env.wasm.numThreads = 1; // GitHub Pages is not cross-origin isolated
  size = BACKENDS[backend].size;
  sessions = [];
  for (const { bytes, offset } of models) {
    const session = await ort.InferenceSession.create(bytes, { executionProviders: [backend] });
    await infer(session, new Float32Array(3 * size * size)); // warm-up, and proof it works
    sessions.push({ session, offset });
  }
}

async function init(forced, mode, face) {
  const models = await download(mode === "full" ? [COCO, WORLD] : [COCO]);
  postMessage({ type: "preparing" });
  let backend = "wasm";
  // Opt-in only: on Intel Gen12 graphics WebGPU returned different, wrong boxes from run to run.
  if (forced === "webgpu" && navigator.gpu && (await navigator.gpu.requestAdapter().catch(() => null))) {
    backend = "webgpu";
  }
  try {
    await start(backend, models);
  } catch (error) {
    if (backend === "wasm") throw error;
    console.warn("WebGPU failed, using WebAssembly", error);
    backend = "wasm";
    await start(backend, models);
  }
  canvas = new OffscreenCanvas(size, size);
  ctx = canvas.getContext("2d", { willReadFrequently: true });
  postMessage({ type: "ready", backend });
  // Detection starts right away; gender labels appear once this arrives.
  if (face) loadGender(() => postMessage({ type: "noGender" }));
}

async function detect(bitmap, conf) {
  const started = performance.now();
  const { width, height } = bitmap;
  const box = letterbox(width, height, size);
  ctx.fillStyle = "rgb(114,114,114)";
  ctx.fillRect(0, 0, size, size);
  ctx.drawImage(bitmap, box.padX, box.padY, width * box.scale, height * box.scale);
  const rgba = ctx.getImageData(0, 0, size, size).data;
  const n = size * size;
  pixels ??= new Float32Array(3 * n);
  for (let i = 0; i < n; i++) {
    pixels[i] = rgba[4 * i] / 255;
    pixels[n + i] = rgba[4 * i + 1] / 255;
    pixels[2 * n + i] = rgba[4 * i + 2] / 255;
  }
  const [coco, world] = sessions; // one at a time: wasm cannot run them together
  let { data, dims } = await infer(coco.session, pixels);
  const boxes = decode(data, dims, box, width, height, conf, coco.offset);
  if (world) {
    if (frame++ % WORLD_EVERY === 0 || lastConf !== conf || lastWidth !== width || lastHeight !== height) {
      ({ data, dims } = await infer(world.session, pixels));
      worldBoxes = decode(data, dims, box, width, height, conf, world.offset);
    }
    lastConf = conf;
    lastWidth = width;
    lastHeight = height;
    boxes.push(...worldBoxes.map((b) => ({ ...b })));
  }
  await addGender(bitmap, boxes).catch((error) => console.warn("Gender check failed", error));
  postMessage({ type: "result", width, height, boxes, ms: performance.now() - started });
}

onmessage = async ({ data }) => {
  try {
    if (data.type === "init") await init(data.backend, data.mode, data.face);
    else {
      try { await detect(data.bitmap, data.conf); }
      finally { data.bitmap?.close(); }
    }
  } catch (error) {
    postMessage({ type: "error", message: String(error?.message ?? error) });
  }
};

