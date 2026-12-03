import crypto from "node:crypto";
import { HttpError } from "./http-error.js";

const OTP_PATTERN = /^\d{6}$/;
const HASH_PATTERN = /^[a-f\d]{64}$/i;
const OTP_SECRET_PLACEHOLDER = "GENERATE_A_UNIQUE_RANDOM_SECRET_OF_AT_LEAST_32_BYTES";

function getSecret() {
  const secret = process.env.OTP_SECRET;
  if (
    typeof secret !== "string" ||
    Buffer.byteLength(secret) < 32 ||
    secret.trim().toUpperCase() === OTP_SECRET_PLACEHOLDER
  ) {
    throw new HttpError(
      500,
      "OTP_SECRET must be configured with at least 32 bytes.",
      { expose: true }
    );
  }
  return secret;
}

function normalizeEmail(email) {
  if (typeof email !== "string" || !email.trim()) {
    throw new TypeError("A valid email is required to hash an OTP.");
  }
  return email.trim().toLowerCase();
}

export function generateOTP() {
  return crypto.randomInt(0, 1_000_000).toString().padStart(6, "0");
}

export function hashOTP(email, otp) {
  const secret = getSecret();
  const normalizedEmail = normalizeEmail(email);
  if (typeof otp !== "string" || !OTP_PATTERN.test(otp)) {
    throw new TypeError("OTP must contain exactly six digits.");
  }

  return crypto
    .createHmac("sha256", secret)
    .update(normalizedEmail)
    .update("\0")
    .update(otp)
    .digest("hex");
}

export function verifyOTP(email, otp, storedHash) {
  const secret = getSecret();
  if (
    typeof email !== "string" ||
    !email.trim() ||
    typeof otp !== "string" ||
    !OTP_PATTERN.test(otp) ||
    typeof storedHash !== "string" ||
    !HASH_PATTERN.test(storedHash)
  ) {
    return false;
  }

  const expectedHash = crypto
    .createHmac("sha256", secret)
    .update(normalizeEmail(email))
    .update("\0")
    .update(otp)
    .digest();
  const providedHash = Buffer.from(storedHash, "hex");

  if (expectedHash.length !== providedHash.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedHash, providedHash);
}
