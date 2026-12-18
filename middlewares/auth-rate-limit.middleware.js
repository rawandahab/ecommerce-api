import { createHash } from "node:crypto";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const RATE_LIMIT_MESSAGE = "Too many authentication requests. Please try again later.";

function normalizedEmail(req) {
  const email = req.body?.email;
  return typeof email === "string" ? email.trim().toLowerCase() : "";
}

function emailKey(req) {
  const email = normalizedEmail(req);
  if (!email) return `ip:${ipKeyGenerator(req.ip)}`;

  const digest = createHash("sha256").update(email).digest("hex");
  return `email:${digest}`;
}

function createLimiters({ windowMs, ipLimit, emailLimit }) {
  const options = {
    windowMs,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_req, res) => res.status(429).json({ message: RATE_LIMIT_MESSAGE })
  };

  return {
    ip: rateLimit({ ...options, limit: ipLimit }),
    email: rateLimit({ ...options, limit: emailLimit, keyGenerator: emailKey })
  };
}

export function createAuthRateLimiters(overrides = {}) {
  return {
    register: createLimiters({
      windowMs: HOUR,
      ipLimit: 20,
      emailLimit: 3,
      ...overrides.register
    }),
    login: createLimiters({
      windowMs: 15 * MINUTE,
      ipLimit: 100,
      emailLimit: 10,
      ...overrides.login
    }),
    verifyOtp: createLimiters({
      windowMs: 15 * MINUTE,
      ipLimit: 60,
      emailLimit: 5,
      ...overrides.verifyOtp
    })
  };
}

export const authRateLimiters = createAuthRateLimiters();
