// node --test tests/gender.test.mjs
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// docs/ has no package.json, so load the file explicitly as an ES module.
const source = await readFile(new URL("../docs/gender.js", import.meta.url));
const { updateTracks, addGuess, labelFor, headRegion } =
  await import(`data:text/javascript;base64,${source.toString("base64")}`);
const person = (x) => ({ cls: 0, x1: x, y1: 0, x2: x + 100, y2: 200 });

test("a moving person keeps their track, a new one gets their own", () => {
  const first = updateTracks([], [person(0), { ...person(0), cls: 5 }], 0).current;
  assert.equal(first.length, 1);
  addGuess(first[0], 0.9);
  const next = updateTracks(first, [person(300), person(10)], 100).current;
  assert.equal(next[0].male, null);
  assert.equal(next[1].male, 0.9);
  assert.equal(updateTracks(next, [person(10)], 5000).current[0].male, null);
});

test("unsure guesses give no label", () => {
  assert.equal(labelFor(null), null);
  assert.equal(labelFor(0.6), null);
  assert.equal(labelFor(0.9).gender, "erkak");
  assert.equal(labelFor(0.1).gender, "ayol");
});

test("head region is centred on the top of the box", () => {
  const { x, side } = headRegion(person(0));
  assert.ok(Math.abs(x + side / 2 - 50) < 1e-9);
});
