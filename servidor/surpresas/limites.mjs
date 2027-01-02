/** Freio por endereço de internet: o servidor é aberto ao público e mora numa casa. */
const RULES = {
  request: { max: 240, windowMs: 60_000 },
  invite: { max: 30, windowMs: 3_600_000 },
  creation: { max: 5, windowMs: 86_400_000 },
};

export function createLimiter({ now = Date.now, rules = RULES } = {}) {
  const buckets = new Map();
  return {
    take(rule, address) {
      const { max, windowMs } = rules[rule];
      const time = now();
      const key = `${rule}:${address}`;
      const bucket = buckets.get(key);
      if (!bucket || bucket.resetAt <= time) {
        buckets.set(key, { count: 1, resetAt: time + windowMs });
        if (buckets.size > 20_000) this.clean();
        return true;
      }
      bucket.count += 1;
      return bucket.count <= max;
    },
    clean() {
      const time = now();
      for (const [key, bucket] of buckets) if (bucket.resetAt <= time) buckets.delete(key);
    },
  };
}
