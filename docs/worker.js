// Runs the model off the main thread so the video stays smooth.
import { addGender, loadGender } from "./gender.js";
import { decode, letterbox } from "./postprocess.js";

const ORT = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/";
const BACKENDS = {
  webgpu: { file: "ort.webgpu.min.mjs", size: 640 },
  wasm: { file: "ort.wasm.min.mjs", size: 320 }, // smaller input keeps CPUs usable
};

let ort, session, size, canvas, ctx;

async function download(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`model: HTTP ${res.status}`);
  const total = Number(res.headers.get("content-length"));
  const encoded = res.headers.get("content-encoding");
  const reader = res.body.getReader();
  const chunks = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    got += value.length;
    if (total && !encoded) postMessage({ type: "progress", value: got / total });
  }
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
}

async function infer(pixels) {
  const input = new ort.Tensor("float32", pixels, [1, 3, size, size]);
  const outputs = await session.run({ [session.inputNames[0]]: input });
  const out = outputs[session.outputNames[0]];
  const data = await out.getData();
  return { data, dims: out.dims };
}

async function start(backend, model) {
  ort = await import(ORT + BACKENDS[backend].file);
  ort.env.wasm.wasmPaths = ORT;
  ort.env.wasm.numThreads = 1; // GitHub Pages is not cross-origin isolated
  size = BACKENDS[backend].size;
  session = await ort.InferenceSession.create(model, { executionProviders: [backend] });
  await infer(new Float32Array(3 * size * size)); // warm-up, and proof it works
}

async function init(forced) {
  const model = await download("./yolov8n.onnx");
  postMessage({ type: "preparing" });
  let backend = "wasm";
  // Opt-in only: on Intel Gen12 graphics WebGPU returned different, wrong boxes from run to run.
  if (forced === "webgpu" && navigator.gpu && (await navigator.gpu.requestAdapter().catch(() => null))) {
    backend = "webgpu";
  }
  try {
    await start(backend, model);
  } catch (error) {
    if (backend === "wasm") throw error;
    console.warn("WebGPU failed, using WebAssembly", error);
    backend = "wasm";
    await start(backend, model);
  }
  canvas = new OffscreenCanvas(size, size);
  ctx = canvas.getContext("2d", { willReadFrequently: true });
  postMessage({ type: "ready", backend });
  // Detection starts right away; gender labels appear once this arrives.
  loadGender(() => postMessage({ type: "noGender" }));
}

async function detect(bitmap, conf) {
  const { width, height } = bitmap;
  const box = letterbox(width, height, size);
  ctx.fillStyle = "rgb(114,114,114)";
  ctx.fillRect(0, 0, size, size);
  ctx.drawImage(bitmap, box.padX, box.padY, width * box.scale, height * box.scale);
  const rgba = ctx.getImageData(0, 0, size, size).data;
  const n = size * size;
  const pixels = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) {
    pixels[i] = rgba[4 * i] / 255;
    pixels[n + i] = rgba[4 * i + 1] / 255;
    pixels[2 * n + i] = rgba[4 * i + 2] / 255;
  }
  const { data, dims } = await infer(pixels);
  const boxes = decode(data, dims, box, width, height, conf);
  await addGender(bitmap, boxes).catch((error) => console.warn("Gender check failed", error));
  bitmap.close();
  postMessage({ type: "result", width, height, boxes });
}

onmessage = async ({ data }) => {
  try {
    if (data.type === "init") await init(data.backend);
    else await detect(data.bitmap, data.conf);
  } catch (error) {
    postMessage({ type: "error", message: String(error?.message ?? error) });
  }
};
