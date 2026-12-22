// node --test tests/classes.test.mjs
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// docs/ has no package.json, so load the files explicitly as ES modules.
const toUrl = (source) => `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
const read = (name) => readFile(new URL(`../docs/${name}`, import.meta.url), "utf8");
const classesUrl = toUrl(await read("classes.js"));
const { CLASSES } = await import(classesUrl);
const { LABELS } = await import(toUrl((await read("labels.js")).replace("./classes.js", classesUrl)));

test("1500 names, Uzbek for the COCO ids and English after them", () => {
  assert.equal(CLASSES.length, 1500);
  assert.equal(LABELS.length, 1500);
  assert.equal(CLASSES[0], "person");
  assert.equal(LABELS[0], "odam");
  assert.equal(LABELS[79], "tish cho‘tkasi");
  assert.equal(LABELS[1499], CLASSES[1499]);
  assert.match(LABELS[1499], /^[\x20-\x7eéèñ'-]+$/);
});

test("decode shifts class ids by the model's offset", async () => {
  const { decode } = await import(toUrl(await read("postprocess.js")));
  // One anchor, two classes: cx, cy, w, h, score0, score1.
  const data = new Float32Array([50, 50, 20, 20, 0.1, 0.9]);
  const box = { scale: 1, padX: 0, padY: 0 };
  const run = (offset) => decode(data, [1, 6, 1], box, 100, 100, 0.4, offset)[0].cls;
  assert.equal(run(), 1);
  assert.equal(run(80), 81);
});
