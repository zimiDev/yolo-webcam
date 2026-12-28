// Local opt-in benchmark; no images, personal data or network requests.
export function createBenchmark({ warmup = 10, samples = 60 } = {}) {
  let seen = 0, values = [], first = null, last = null;
  return {
    record(ms, now) {
      if (values.length >= samples) return null;
      if (!Number.isFinite(ms) || ms < 0 || !Number.isFinite(now)) return null;
      if (seen++ < warmup) return null;
      if (values.length && now <= last) return null;
      if (first === null) first = now;
      last = now;
      values.push(ms);
      if (values.length < samples) return null;
      const sorted = [...values].sort((a, b) => a - b);
      const percentile = p => sorted[Math.max(0, Math.ceil(p * sorted.length) - 1)];
      return {
        frames: values.length,
        mean_ms: values.reduce((a, b) => a + b, 0) / values.length,
        p50_ms: percentile(0.5),
        p95_ms: percentile(0.95),
        detection_fps: last > first ? (values.length - 1) * 1000 / (last - first) : null
      };
    }
  };
}
