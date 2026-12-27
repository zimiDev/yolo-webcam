// node --test tests/modes.test.mjs (Node 22.15+). No network, weights or webcam.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import test from "node:test";

const COCO = "./yolov8n.onnx", WORLD = "./yolo-world-1420.onnx";

// Keep the actual worker, tensor decoding and frame scheduling. Stub only the
// runtime and browser APIs. Each fake file contains its model id in one byte.
registerHooks({
  resolve(url, context, next) {
    if (!url.startsWith("https://cdn.jsdelivr.net/npm/onnxruntime-web@")) return next(url, context);
    const source = `
      export const env = { wasm: {} };
      export class Tensor {}
      export const InferenceSession = { create: (...args) => globalThis.createSession(...args) };
    `;
    return { shortCircuit: true, url: "data:text/javascript," + encodeURIComponent(source) };
  },
});

globalThis.Worker = class {}; // optional face worker
globalThis.OffscreenCanvas = class {
  getContext() {
    return { fillRect() {}, drawImage() {}, getImageData: () => ({ data: new Uint8Array(320 * 320 * 4) }) };
  }
};

async function setup(mode, backend = "wasm") {
  const requests = [], sessions = [], messages = [];
  globalThis.fetch = async (url) => {
    requests.push(url);
    return new Response(Uint8Array.of(url === COCO ? 0 : 1), { headers: { "Content-Length": "1" } });
  };
  globalThis.createSession = async ([id], { executionProviders: [provider] }) => {
    sessions.push([id, provider]);
    if (provider === "webgpu") throw new Error("GPU unavailable");
    let runs = 0;
    return {
      inputNames: ["input"], outputNames: ["output"],
      async run() {
        // Warm-up, then World reports its first class on frame 1 and last on frame 7.
        const scores = new Float32Array(4 + (id ? 1420 : 80));
        scores.set([100, 100, 20, 20]);
        scores[id && runs === 1 ? 4 : scores.length - 1] = 0.9;
        runs++;
        return { output: { dims: [1, scores.length, 1], getData: () => scores } };
      },
    };
  };
  globalThis.onmessage = null;
  globalThis.postMessage = (message) => messages.push(message);
  await import(`../docs/worker.js?mode=${mode}&backend=${backend}`);
  const send = onmessage;
  await send({ data: { type: "init", mode, backend } });
  assert.deepEqual(messages.at(-1), { type: "ready", backend: "wasm" });
  const progress = messages.filter((m) => m.type === "progress").map((m) => m.value);
  async function detect() {
    const bitmap = { width: 320, height: 320, close() {} };
    await send({ data: { type: "detect", bitmap, conf: 0.4 } });
    const result = messages.at(-1);
    assert.equal(result.type, "result", result.message);
    return result.boxes.map((box) => box.cls);
  }
  return { requests, sessions, progress, detect };
}

test("Fast never requests or initializes World, even after six frames", async () => {
  const { requests, sessions, progress, detect } = await setup("fast");
  for (let i = 0; i < 7; i++) assert.deepEqual(await detect(), [79]);
  assert.deepEqual(requests, [COCO]);
  assert.deepEqual(sessions, [[0, "wasm"]]);
  assert.deepEqual(progress, [1]);
});

test("Full merges ids 80–1499 and refreshes World every sixth frame", async () => {
  const { requests, sessions, progress, detect } = await setup("full");
  assert.deepEqual(requests, [COCO, WORLD]);
  assert.deepEqual(sessions, [[0, "wasm"], [1, "wasm"]]);
  assert.deepEqual(progress, [0.5, 1]);
  for (let i = 0; i < 6; i++) assert.deepEqual(await detect(), [79, 80]);
  assert.deepEqual(await detect(), [79, 1499]);
});

test("only an explicit Full selection opts into World", async () => {
  for (const mode of [undefined, "invalid"]) assert.deepEqual((await setup(mode)).requests, [COCO]);
});

test("WebGPU fallback reuses just the Fast weights", async (t) => {
  t.mock.method(console, "warn", () => {});
  navigator.gpu = { requestAdapter: async () => ({}) };
  const { requests, sessions, detect } = await setup("fast", "webgpu");
  assert.deepEqual(requests, [COCO]);
  assert.deepEqual(sessions, [[0, "webgpu"], [0, "wasm"]]);
  assert.deepEqual(await detect(), [79]);
});

test("switching modes keeps the camera, discards stale results and closes pending frames", async () => {
  const html = await readFile(new URL("../docs/index.html", import.meta.url), "utf8");
  assert.match(html, /<button id="fast" class="mode selected" aria-pressed="true">/);
  assert.match(html, /<button id="full" class="mode" aria-pressed="false">/);
  const element = () => ({
    classList: { toggle() {} },
    setAttribute(name, value) { this[name] = value; },
    removeAttribute(name) { delete this[name]; },
    append() {},
    replaceChildren() {},
  });
  const ui = Object.fromEntries([...html.matchAll(/id="([^"]+)"/g)].map(([, id]) => [id, element()]));
  ui.overlay.getContext = () => ({ setTransform() {}, clearRect() {} });
  Object.assign(ui.overlay, { clientWidth: 320, clientHeight: 320 });
  Object.assign(ui.video, { play() {}, readyState: 2, videoWidth: 320 });
  ui.face.checked = false;
  const stream = { getVideoTracks: () => [{ getSettings: () => ({}) }], getTracks: () => [] };
  navigator.mediaDevices = { getUserMedia: async () => stream, enumerateDevices: async () => [] };
  globalThis.document = {
    getElementById: (id) => ui[id],
    documentElement: {},
    querySelectorAll: () => [],
    createElement: element,
  };
  globalThis.localStorage = { getItem: () => null, setItem() {} };
  globalThis.ResizeObserver = class { observe() {} };
  globalThis.window = { devicePixelRatio: 1 };
  globalThis.location = { search: "?backend=webgpu" };
  globalThis.addEventListener = () => {};
  let nextFrame;
  globalThis.requestAnimationFrame = (fn) => { nextFrame = fn; };
  const workers = [];
  globalThis.Worker = class {
    constructor() { workers.push(this); }
    postMessage(data) { this.sent = data; }
    terminate() { this.stopped = true; }
    emit(data) { this.onmessage({ data, target: this }); }
  };
  await import("../docs/app.js");
  await ui.start.onclick();
  assert.deepEqual(workers[0].sent, { type: "init", mode: "fast", backend: "webgpu", face: false });
  ui.full.onclick();
  assert.equal(ui.full["aria-pressed"], "true");
  assert.equal(ui.fast["aria-pressed"], "false");
  assert.equal(workers[0].stopped, true);
  const full = workers[1];
  assert.equal(full.sent.mode, "full");
  full.emit({ type: "ready", backend: "wasm" });
  const pending = Promise.withResolvers();
  globalThis.createImageBitmap = () => pending.promise;
  const inFlight = nextFrame();
  ui.fast.onclick();
  assert.equal(full.stopped, true);
  assert.equal(ui.fast["aria-pressed"], "true");
  let closed = false;
  pending.resolve({ close() { closed = true; } });
  await inFlight;
  assert.equal(closed, true);
  full.emit({ type: "result", boxes: [{ cls: 1499 }] });
  assert.equal(ui.seen.textContent, "Downloading model…");
  assert.equal(ui.video.srcObject, stream);
  assert.deepEqual(workers[2].sent, { type: "init", mode: "fast", backend: "webgpu", face: false });
});
