import { test } from "node:test";
import assert from "node:assert/strict";
import { createBenchmark } from "../docs/benchmark.mjs";

test("excludes warmup and computes worker latency and detection rate", () => {
  const b = createBenchmark({warmup:2,samples:4});
  assert.equal(b.record(1000,0),null);
  assert.equal(b.record(1000,10),null);
  assert.equal(b.record(10,20),null);
  assert.equal(b.record(20,40),null);
  assert.equal(b.record(30,60),null);
  assert.deepEqual(b.record(40,80),{frames:4,mean_ms:25,p50_ms:20,p95_ms:40,detection_fps:50});
  assert.equal(b.record(50,100),null);
});
test("invalid numbers and repeated timestamps are excluded", () => {
  const b = createBenchmark({warmup:0,samples:2});
  assert.equal(b.record(NaN,0),null);
  assert.equal(b.record(20,0),null);
  assert.equal(b.record(20,0),null);
  assert.deepEqual(b.record(40,100),{frames:2,mean_ms:30,p50_ms:20,p95_ms:40,detection_fps:10});
});
