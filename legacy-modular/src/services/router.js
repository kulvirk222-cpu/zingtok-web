// Failover router. Providers are tried in order. Each provider implements the same methods,
// so screens never see vendor code.
//
// Error handling:
//   UNSUPPORTED  provider does not offer this operation: skip it, no penalty
//   permanent    the request is invalid or refused (bad input, not allowed): stop, do not try others
//   anything else counts as a failure. A provider that fails FAILURE_LIMIT times in a row is skipped
//                for COOLDOWN_MS, then retried.

const FAILURE_LIMIT = 3;
const COOLDOWN_MS = 60_000;

// Postgres error codes that mean "the server refused this" (RLS denial, bad value, missing field).
const PERMANENT_CODES = new Set(['42501', '23514', '23502', '22001', '22P02']);

export const isPermanent = (err) =>
  Boolean(err?.permanent) || PERMANENT_CODES.has(err?.code) || [400, 401, 403].includes(err?.status);

export const notSupported = (name) => async () => {
  throw Object.assign(new Error(`${name} is not supported by this provider`), { code: 'UNSUPPORTED' });
};

export function createRouter(name, providers) {
  const health = new Map(providers.map((p) => [p.id, { failures: 0, skipUntil: 0, lastError: null }]));

  const usable = (p) => {
    const configured = p.isConfigured ? p.isConfigured() : true;
    return configured && health.get(p.id).skipUntil <= Date.now();
  };

  return {
    async call(method, ...args) {
      let lastError = null;
      for (const provider of providers) {
        if (!usable(provider) || typeof provider[method] !== 'function') continue;
        const h = health.get(provider.id);
        try {
          const result = await provider[method](...args);
          h.failures = 0;
          return { result, provider: provider.id };
        } catch (err) {
          if (err?.code === 'UNSUPPORTED') continue;
          if (isPermanent(err) || err?.retriable === false) throw err;
          lastError = err;
          h.lastError = String(err?.message ?? err);
          h.failures += 1;
          if (h.failures >= FAILURE_LIMIT) {
            h.skipUntil = Date.now() + COOLDOWN_MS;
            h.failures = 0;
          }
        }
      }
      throw Object.assign(
        new Error(`${name}: no provider available${lastError ? ` (${lastError.message})` : ''}`),
        { code: 'NO_PROVIDER' },
      );
    },

    status() {
      return providers.map((p) => ({
        id: p.id,
        configured: p.isConfigured ? p.isConfigured() : true,
        ...health.get(p.id),
      }));
    },
  };
}
