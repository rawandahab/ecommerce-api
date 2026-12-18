import express from "express";
import request from "supertest";
import { describe, expect, it, jest } from "@jest/globals";
import { createVerifyOtpController } from "../controllers/auth.controller.js";
import { createAuthRouter } from "../routes/auth.routes.js";
import { createAuthRateLimiters } from "../middlewares/auth-rate-limit.middleware.js";

function responseRecorder() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; }
  };
}

function createOtpFakes({ saveFails = false } = {}) {
  const otp = {
    _id: "otp-id",
    email: "owner@example.com",
    otpHash: "hash",
    expiresAt: new Date(Date.now() + 60_000),
    attempts: 0
  };
  let stored = otp;
  const user = {
    isVerified: false,
    password: "attacker-selected-hash",
    save: jest.fn(async function save() {
      if (saveFails) throw new Error("database unavailable");
    })
  };
  const query = (value) => ({ select: async () => value });
  const OTPModel = {
    findOne: jest.fn(() => query(stored)),
    findOneAndUpdate: jest.fn((filter) => {
      if (!stored || stored.expiresAt <= filter.expiresAt.$gt || stored.attempts >= filter.attempts.$lt) return query(null);
      stored.attempts += 1;
      return query({ ...stored });
    }),
    findOneAndDelete: jest.fn((filter) => {
      if (!stored || stored._id !== filter._id || stored.attempts !== filter.attempts || stored.expiresAt <= filter.expiresAt.$gt) return query(null);
      const consumed = stored;
      stored = null;
      return query(consumed);
    }),
    deleteOne: jest.fn(async () => { stored = null; }),
    create: jest.fn(async (doc) => { stored = doc; return doc; })
  };
  const UserModel = {
    findOne: jest.fn(() => query(user))
  };
  return { OTPModel, UserModel, user, get storedOtp() { return stored; } };
}

describe("OTP verification security", () => {
  it("sets the email owner's password and activates only after consuming the OTP", async () => {
    const models = createOtpFakes();
    const controller = createVerifyOtpController({ OTPModel: models.OTPModel, UserModel: models.UserModel, verifyCode: () => true });
    const res = responseRecorder();

    await controller({ body: { email: " OWNER@example.com ", otp: "012345", password: "OwnerPassword123" } }, res);

    expect(res.statusCode).toBe(200);
    expect(models.OTPModel.findOneAndDelete).toHaveBeenCalledTimes(1);
    expect(models.user.password).toBe("OwnerPassword123");
    expect(models.user.isVerified).toBe(true);
    expect(models.user.save).toHaveBeenCalledTimes(1);
    expect(models.storedOtp).toBeNull();
  });

  it("allows only one of two concurrent requests to consume an OTP", async () => {
    const models = createOtpFakes();
    const controller = createVerifyOtpController({ OTPModel: models.OTPModel, UserModel: models.UserModel, verifyCode: () => true });
    const makeReq = () => ({ body: { email: "owner@example.com", otp: "012345", password: "OwnerPassword123" } });
    const responses = [responseRecorder(), responseRecorder()];

    await Promise.all([controller(makeReq(), responses[0]), controller(makeReq(), responses[1])]);

    expect(responses.map((response) => response.statusCode).sort()).toEqual([200, 400]);
    expect(models.user.save).toHaveBeenCalledTimes(1);
  });

  it("restores the consumed OTP when account activation fails", async () => {
    const models = createOtpFakes({ saveFails: true });
    const controller = createVerifyOtpController({ OTPModel: models.OTPModel, UserModel: models.UserModel, verifyCode: () => true });
    const res = responseRecorder();
    const errorLog = jest.spyOn(console, "error").mockImplementation(() => {});

    await controller({ body: { email: "owner@example.com", otp: "012345", password: "OwnerPassword123" } }, res);

    expect(res.statusCode).toBe(500);
    expect(models.storedOtp).toMatchObject({ email: "owner@example.com", attempts: 0 });
    expect(models.user.isVerified).toBe(false);
    errorLog.mockRestore();
  });

  it("retains the atomic five-attempt cap for invalid OTPs", async () => {
    const models = createOtpFakes();
    const controller = createVerifyOtpController({ OTPModel: models.OTPModel, UserModel: models.UserModel, verifyCode: () => false });
    const responses = Array.from({ length: 5 }, responseRecorder);

    for (const res of responses) {
      await controller({ body: { email: "owner@example.com", otp: "999999", password: "OwnerPassword123" } }, res);
    }

    expect(responses.every((res) => res.statusCode === 400)).toBe(true);
    expect(models.OTPModel.findOneAndUpdate).toHaveBeenCalledTimes(5);
    expect(models.storedOtp).toBeNull();
    expect(models.user.save).not.toHaveBeenCalled();
  });

  it("rejects extra fields and weak passwords", async () => {
    const controller = createVerifyOtpController();
    const extra = responseRecorder();
    const weak = responseRecorder();

    await controller({ body: { email: "owner@example.com", otp: "012345", password: "short", isAdmin: true } }, extra);
    await controller({ body: { email: "owner@example.com", otp: "012345", password: "short" } }, weak);

    expect(extra.statusCode).toBe(400);
    expect(weak.statusCode).toBe(400);
  });
});

describe("authentication route limits", () => {
  it("limits normalized account keys and returns a generic 429", async () => {
    const handler = jest.fn((_req, res) => res.status(202).json({ message: "accepted" }));
    const limiters = createAuthRateLimiters({
      register: { windowMs: 60_000, ipLimit: 20, emailLimit: 1 }
    });
    const app = express();
    app.use(express.json());
    app.use("/api/auth", createAuthRouter(handler, limiters));
    const agent = request(app);

    const first = await agent.post("/api/auth/register/send-otp").send({ username: "Owner", email: "Owner@example.com" });
    const blocked = await agent.post("/api/auth/register/send-otp").send({ username: "Owner", email: " owner@EXAMPLE.com " });

    expect(first.status).toBe(202);
    expect(blocked.status).toBe(429);
    expect(blocked.body.message).not.toContain("owner@example.com");
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("limits by IP even when requests use different email addresses", async () => {
    const handler = jest.fn((_req, res) => res.status(202).json({ message: "accepted" }));
    const limiters = createAuthRateLimiters({
      register: { windowMs: 60_000, ipLimit: 1, emailLimit: 20 }
    });
    const app = express();
    app.use(express.json());
    app.use("/api/auth", createAuthRouter(handler, limiters));
    const agent = request(app);

    await agent.post("/api/auth/register/send-otp").send({ username: "One", email: "one@example.com" });
    const blocked = await agent.post("/api/auth/register/send-otp").send({ username: "Two", email: "two@example.com" });

    expect(blocked.status).toBe(429);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("mounts IP limits on the login and OTP verification routes", async () => {
    for (const { path, key } of [
      { path: "/api/auth/login", key: "login" },
      { path: "/api/auth/verify-otp", key: "verifyOtp" }
    ]) {
      const app = express();
      app.use(express.json());
      app.use("/api/auth", createAuthRouter(undefined, createAuthRateLimiters({
        [key]: { windowMs: 60_000, ipLimit: 0, emailLimit: 10 }
      })));
      const response = await request(app).post(path).send({ email: "owner@example.com" });
      expect(response.status).toBe(429);
    }
  });
});
