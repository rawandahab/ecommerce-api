import crypto from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { generateOTP, hashOTP, verifyOTP } from "../utils/otp.js";

const originalSecret = process.env.OTP_SECRET;

beforeEach(() => {
  process.env.OTP_SECRET = "test-only-otp-secret-for-register-flow";
});

afterEach(() => {
  jest.restoreAllMocks();
});

afterAll(() => {
  if (originalSecret === undefined) {
    delete process.env.OTP_SECRET;
  } else {
    process.env.OTP_SECRET = originalSecret;
  }
});

describe("OTP utility", () => {
  it("generates six digits and preserves leading zeroes", () => {
    jest.spyOn(crypto, "randomInt").mockReturnValue(7);

    expect(generateOTP()).toBe("000007");
  });

  it("verifies the OTP only for the matching email", () => {
    const storedHash = hashOTP(" YOUSSEF@example.com ", "012345");

    expect(verifyOTP("youssef@example.com", "012345", storedHash)).toBe(true);
    expect(verifyOTP("youssef@example.com", "012346", storedHash)).toBe(false);
    expect(verifyOTP("other@example.com", "012345", storedHash)).toBe(false);
  });

  it("rejects malformed OTP hashes without comparing unequal buffers", () => {
    expect(verifyOTP("youssef@example.com", "012345", "bad-hash")).toBe(false);
  });

  it("fails clearly when OTP_SECRET is missing", () => {
    delete process.env.OTP_SECRET;

    expect(() => hashOTP("youssef@example.com", "012345")).toThrow("OTP_SECRET");
  });

  it("rejects an OTP_SECRET shorter than 32 bytes", () => {
    process.env.OTP_SECRET = "x".repeat(31);

    expect(() => hashOTP("youssef@example.com", "012345")).toThrow("OTP_SECRET");
  });

  it("accepts a 32-byte OTP_SECRET configuration", () => {
    process.env.OTP_SECRET = "x".repeat(32);

    expect(hashOTP("youssef@example.com", "012345")).toMatch(/^[a-f\d]{64}$/);
  });

  it("rejects the example placeholder as an OTP_SECRET", () => {
    process.env.OTP_SECRET = "GENERATE_A_UNIQUE_RANDOM_SECRET_OF_AT_LEAST_32_BYTES";

    expect(() => hashOTP("youssef@example.com", "012345")).toThrow("OTP_SECRET");
  });
});
