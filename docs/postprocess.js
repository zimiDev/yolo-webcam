// Pure functions: YOLOv8 / YOLO-World output -> boxes in source-image pixels.

export function letterbox(width, height, size) {
  const scale = Math.min(size / width, size / height);
  return { scale, padX: (size - width * scale) / 2, padY: (size - height * scale) / 2 };
}

function iou(a, b) {
  const w = Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1);
  const h = Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1);
  if (w <= 0 || h <= 0) return 0;
  const area = (r) => (r.x2 - r.x1) * (r.y2 - r.y1);
  return (w * h) / (area(a) + area(b) - w * h);
}

// data has shape [4 + classes, anchors], stored row by row.
// `offset` is added to the class index, for a model whose first class is not id 0.
export function decode(data, [, rows, anchors], box, width, height, conf, offset = 0, maxIou = 0.6) {
  const found = [];
  for (let i = 0; i < anchors; i++) {
    let score = conf, cls = -1;
    for (let c = 4; c < rows; c++) {
      const s = data[c * anchors + i];
      if (s >= score) { score = s; cls = c - 4 + offset; }
    }
    if (cls < 0) continue;
    const cx = data[i], cy = data[anchors + i];
    const w = data[2 * anchors + i], h = data[3 * anchors + i];
    const clamp = (v, max) => Math.min(Math.max(v, 0), max);
    found.push({
      cls, score,
      x1: clamp((cx - w / 2 - box.padX) / box.scale, width),
      y1: clamp((cy - h / 2 - box.padY) / box.scale, height),
      x2: clamp((cx + w / 2 - box.padX) / box.scale, width),
      y2: clamp((cy + h / 2 - box.padY) / box.scale, height),
    });
  }
  found.sort((a, b) => b.score - a.score);
  const kept = [];
  for (const d of found) {
    if (!kept.some((k) => k.cls === d.cls && iou(k, d) > maxIou)) kept.push(d);
    if (kept.length === 100) break;
  }
  return kept;
}
