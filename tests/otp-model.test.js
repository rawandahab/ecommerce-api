import { describe, expect, it } from "@jest/globals";
import OTP from "../models/OTP.model.js";

describe("OTP schema", () => {
  it("stores only the hash and required verification metadata", () => {
    expect(OTP.schema.path("email").isRequired).toBe(true);
    expect(OTP.schema.path("email").options.unique).toBe(true);
    expect(OTP.schema.path("email").options.lowercase).toBe(true);
    expect(OTP.schema.path("email").options.trim).toBe(true);
    expect(OTP.schema.path("otpHash").isRequired).toBe(true);
    expect(OTP.schema.path("expiresAt").instance).toBe("Date");
    expect(OTP.schema.path("expiresAt").isRequired).toBe(true);
    expect(OTP.schema.path("attempts").defaultValue).toBe(0);
    expect(OTP.schema.path("otp")).toBeUndefined();
    expect(OTP.schema.path("userData")).toBeUndefined();
  });

  it("has a TTL index on expiresAt", () => {
    expect(OTP.schema.indexes()).toContainEqual([
      { expiresAt: 1 },
      { expireAfterSeconds: 0 }
    ]);
  });
});
