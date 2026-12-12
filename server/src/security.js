/**
 * Lightweight security middleware — no external dependency required.
 * Covers the Sprint 4 hardening goals: headers, rate limiting and CSRF/origin checks.
 */

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** Baseline security headers for every response. */
export function securityHeaders(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; " +
      "script-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
  );
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
  }

  // API payloads may contain private data: never let shared caches keep them.
  if (req.path === '/api' || req.path.startsWith('/api/')) {
    res.setHeader('Cache-Control', 'no-store');
  }
  next();
}

/**
 * Rejects cross-site state-changing requests when APP_ORIGIN is configured.
 * Browsers always send Origin on cross-origin mutating requests; same-origin
 * requests are allowed when no explicit allow-list is set (local dev).
 */
export function requireSameOrigin(req, res, next) {
  if (!MUTATING_METHODS.has(req.method)) return next();

  const configured = String(process.env.APP_ORIGIN ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  if (configured.length === 0) return next();

  const origin = req.get('origin');
  if (!origin) return next(); // curl, server-to-server, same-origin navigations

  if (configured.includes(origin)) return next();
  return res.status(403).json({ error: 'Origine non autorisée' });
}

/**
 * Fixed-window in-memory rate limiter.
 * Good enough for a single-instance deployment (SQLite is single-instance too).
 */
export function rateLimit({ windowMs = 60_000, max = 300, keyPrefix = 'rl' } = {}) {
  const buckets = new Map();

  const cleanup = setInterval(() => {
    const now = Date.now();
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(key);
    }
  }, windowMs);
  cleanup.unref?.();

  function middleware(req, res, next) {
    const now = Date.now();
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const email = req.body?.email ? String(req.body.email).toLowerCase().slice(0, 254) : '';
    const key = `${keyPrefix}:${ip}:${email}`;

    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + windowMs };
      buckets.set(key, bucket);
    }
    bucket.count += 1;

    if (bucket.count > max) {
      const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfter));
      return res.status(429).json({
        error: `Trop de requêtes. Réessayez dans ${retryAfter} seconde(s).`,
      });
    }

    req.rateLimit = {
      reset: () => buckets.delete(key),
    };
    next();
  }

  middleware.close = () => {
    clearInterval(cleanup);
    buckets.clear();
  };

  return middleware;
}

export default { securityHeaders, requireSameOrigin, rateLimit };
