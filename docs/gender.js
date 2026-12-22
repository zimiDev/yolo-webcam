// Guesses how a detected person's face reads to the model: male or female.
// Faces are read in a second worker, one person at a time, so a slow device
// gets its labels later instead of a lower frame rate.
const PERSON = 0;
const MIN_SCORE = 0.75; // below this the label stays "person"
const KEEP_MS = 1500; // forget people who left the frame

let worker, waiting = null; // the track whose face is being read
let tracks = [];

function iou(a, b) {
  const w = Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1);
  const h = Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1);
  if (w <= 0 || h <= 0) return 0;
  const area = (r) => (r.x2 - r.x1) * (r.y2 - r.y1);
  return (w * h) / (area(a) + area(b) - w * h);
}

// Match person boxes to the previous frame, so guesses can be averaged over time.
export function updateTracks(previous, boxes, now) {
  const free = previous.filter((t) => now - t.seen < KEEP_MS);
  const current = [];
  for (const box of boxes) {
    if (box.cls !== PERSON) continue;
    let best = -1, bestIou = 0.3;
    free.forEach((t, i) => {
      const overlap = iou(t.box, box);
      if (overlap > bestIou) { best = i; bestIou = overlap; }
    });
    const track = best < 0 ? { male: null, checked: 0 } : free.splice(best, 1)[0];
    track.box = box;
    track.seen = now;
    current.push(track);
  }
  return { current, all: [...current, ...free] };
}

export function addGuess(track, male) {
  track.male = track.male === null ? male : track.male * 0.7 + male * 0.3;
}

export function labelFor(male) {
  if (male === null) return null;
  const score = Math.max(male, 1 - male);
  return score < MIN_SCORE ? null : { gender: male > 0.5 ? "erkak" : "ayol", score };
}

// The head is in the top square of a person box.
export function headRegion({ x1, y1, x2, y2 }) {
  const side = Math.min(x2 - x1, y2 - y1) * 1.1;
  return { x: (x1 + x2 - side) / 2, y: y1 - side * 0.05, side };
}

export function loadGender(onFail) {
  const fail = (message) => {
    console.warn("Gender model failed:", message);
    worker?.terminate();
    worker = null;
    onFail();
  };
  worker = new Worker(new URL("./face-worker.js", import.meta.url), { type: "module" });
  waiting = {}; // busy until the model has loaded
  worker.onmessage = ({ data }) => {
    if (data.error) return fail(data.error);
    if (data.male != null) addGuess(waiting, data.male);
    waiting = null;
  };
  worker.onerror = (e) => fail(e.message);
}

// Adds `gender` and `genderScore` to the person boxes it is sure enough about.
export async function addGender(bitmap, boxes) {
  if (!worker) return;
  const { current, all } = updateTracks(tracks, boxes, performance.now());
  tracks = all;
  for (const track of current) {
    const label = labelFor(track.male);
    if (label) Object.assign(track.box, { gender: label.gender, genderScore: label.score });
  }
  const next = current.reduce((a, b) => (!a || b.checked < a.checked ? b : a), null);
  if (waiting || !next) return;
  const { x, y, side } = headRegion(next.box);
  const size = Math.max(1, Math.round(side));
  const head = await createImageBitmap(bitmap, Math.round(x), Math.round(y), size, size);
  next.checked = performance.now();
  waiting = next;
  worker.postMessage(head, [head]);
}
