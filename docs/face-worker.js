// Finds the face in a picture of one person and returns the chance it reads as male.
const FACE_API = "https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.15/";
const SIZE = 320;
const canvas = new OffscreenCanvas(SIZE, SIZE);
const ctx = canvas.getContext("2d", { willReadFrequently: true });

async function load() {
  const api = await import(FACE_API + "dist/face-api.esm.js");
  class None {}
  api.env.setEnv({ // face-api expects a page; give it the worker equivalents
    Canvas: OffscreenCanvas, CanvasRenderingContext2D: OffscreenCanvasRenderingContext2D,
    Image: None, Video: None, ImageData,
    createCanvasElement: () => new OffscreenCanvas(1, 1),
    createImageElement: () => new None(), createVideoElement: () => new None(),
    fetch: (...args) => fetch(...args), readFile: () => Promise.reject(new Error("no files")),
  });
  const gpu = new OffscreenCanvas(1, 1).getContext("webgl2");
  if (!gpu || !(await api.tf.setBackend("webgl").catch(() => false))) await api.tf.setBackend("cpu");
  await api.tf.ready();
  await Promise.all([
    api.nets.tinyFaceDetector.loadFromUri(FACE_API + "model"),
    api.nets.ageGenderNet.loadFromUri(FACE_API + "model"),
  ]);
  const options = new api.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.5 });
  return () => api.detectSingleFace(canvas, options).withAgeAndGender();
}

const loaded = load();
loaded.then(() => postMessage({}), (error) => postMessage({ error: String(error?.message ?? error) }));

onmessage = async ({ data: head }) => {
  let male = null;
  try {
    const read = await loaded;
    ctx.fillRect(0, 0, SIZE, SIZE);
    ctx.drawImage(head, 0, 0, SIZE, SIZE);
    head.close();
    const face = await read();
    if (face) male = face.gender === "male" ? face.genderProbability : 1 - face.genderProbability;
    postMessage({ male });
  } catch (error) {
    postMessage({ error: String(error?.message ?? error) });
  }
};
