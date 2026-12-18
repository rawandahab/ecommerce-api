import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { createRegisterController } from "../controllers/auth.controller.js";
import { errorHandler } from "../middlewares/error-handler.js";
import { createAuthRouter } from "../routes/auth.routes.js";
import { createRegistrationService } from "../services/auth.service.js";
import { hashOTP } from "../utils/otp.js";

function createFakeModels() {
  const users = [];
  const otpDocuments = [];
  let nextId = 1;

  class FakeUser {
    constructor(data) {
      Object.assign(this, data);
      this._id = `user-${nextId++}`;
    }

    static async findOne({ email }) {
      return users.find((user) => user.email === email) ?? null;
    }

    async save() {
      if (users.some((user) => user.email === this.email)) {
        const error = new Error("duplicate email");
        error.code = 11000;
        error.keyPattern = { email: 1 };
        throw error;
      }

      users.push(this);
      return this;
    }

    static async deleteOne(filter) {
      const index = users.findIndex((user) =>
        user._id === filter._id &&
        user.email === filter.email &&
        user.isVerified === filter.isVerified
      );
      if (index >= 0) users.splice(index, 1);
      return { deletedCount: index >= 0 ? 1 : 0 };
    }
  }

  class FakeOTP {
    constructor(data) {
      Object.assign(this, data);
      this._id = `otp-${nextId++}`;
    }

    async save() {
      if (otpDocuments.some((document) => document.email === this.email)) {
        const error = new Error("duplicate OTP email");
        error.code = 11000;
        error.keyPattern = { email: 1 };
        throw error;
      }

      otpDocuments.push(this);
      return this;
    }

    static async deleteOne(filter) {
      const index = otpDocuments.findIndex((document) =>
        document._id === filter._id && document.email === filter.email
      );
      if (index >= 0) otpDocuments.splice(index, 1);
      return { deletedCount: index >= 0 ? 1 : 0 };
    }
  }

  return { UserModel: FakeUser, OTPModel: FakeOTP, users, otpDocuments };
}

function createTestApp(register) {
  const app = express();
  app.use(express.json());
  const pass = (_req, _res, next) => next();
  const rateLimiters = {
    register: { ip: pass, email: pass },
    login: { ip: pass, email: pass },
    verifyOtp: { ip: pass, email: pass }
  };
  app.use("/api/auth", createAuthRouter(createRegisterController(register), rateLimiters));
  app.use(errorHandler);
  return app;
}

function createTestRegistrationService(models, sendVerificationEmail = jest.fn()) {
  return createRegistrationService({
    ...models,
    sendVerificationEmail,
    assertEmailConfiguration: () => {},
    generateOTP: () => "012345"
  });
}

describe("POST /api/auth/register/send-otp", () => {
  beforeEach(() => {
    process.env.OTP_SECRET = "test-only-otp-secret-for-register-flow";
  });

  it("creates a pending user with an unselected server password and sends the OTP", async () => {
    const models = createFakeModels();
    const sendVerificationEmail = jest.fn().mockResolvedValue({});
    const register = createTestRegistrationService(models, sendVerificationEmail);

    const response = await request(createTestApp(register))
      .post("/api/auth/register/send-otp")
      .send({
        username: "Youssef",
        email: " YOUSSEF@example.com ",
        phone: "01000000000"
      });

    expect(response.status).toBe(202);
    expect(response.body).toEqual({
      message: "If this address can be registered, verification instructions will be sent."
    });
    expect(models.users).toHaveLength(1);
    expect(models.users[0].password).not.toBe("StrongPass123");
    expect(models.users[0].password).toMatch(/^[a-f\d]{64}$/i);
    expect(models.users[0]).toMatchObject({ username: "Youssef", email: "youssef@example.com", isVerified: false });
    expect(models.users[0].role).toBeUndefined();
    expect(models.otpDocuments).toHaveLength(1);
    expect(models.otpDocuments[0]).toMatchObject({
      email: "youssef@example.com",
      otpHash: hashOTP("youssef@example.com", "012345"),
      attempts: 0
    });
    expect(models.otpDocuments[0].expiresAt.getTime()).toBeGreaterThan(Date.now());
    expect(models.otpDocuments[0]).not.toHaveProperty("otp");
    expect(models.otpDocuments[0]).not.toHaveProperty("userData");
    expect(sendVerificationEmail).toHaveBeenCalledWith({
      email: "youssef@example.com",
      username: "Youssef",
      otp: "012345"
    });
    expect(JSON.stringify(response.body)).not.toContain("012345");
    expect(JSON.stringify(response.body)).not.toContain(models.otpDocuments[0].otpHash);
    expect(JSON.stringify(response.body)).not.toContain("StrongPass123");
  });

  it("rejects missing and malformed fields, submitted passwords, and unexpected privilege fields", async () => {
    const models = createFakeModels();
    const register = createTestRegistrationService(models);
    const app = createTestApp(register);

    const missingEmail = await request(app)
      .post("/api/auth/register/send-otp")
      .send({ username: "Youssef", password: "StrongPass123" });
    const malformedEmail = await request(app)
      .post("/api/auth/register/send-otp")
      .send({ username: "Youssef", email: "not-an-email", password: "StrongPass123" });
    const unexpectedRole = await request(app)
      .post("/api/auth/register/send-otp")
      .send({
        username: "Youssef",
        email: "youssef@example.com",
        role: "admin"
      });
    const submittedPassword = await request(app)
      .post("/api/auth/register/send-otp")
      .send({ username: "Youssef", email: "youssef@example.com", password: "AttackerChosen123" });

    expect(missingEmail.status).toBe(400);
    expect(malformedEmail.status).toBe(400);
    expect(unexpectedRole.status).toBe(400);
    expect(submittedPassword.status).toBe(400);
    expect(models.users).toHaveLength(0);
    expect(models.otpDocuments).toHaveLength(0);
  });

  it("returns the same generic response for an existing unverified user", async () => {
    const models = createFakeModels();
    const existing = new models.UserModel({
      username: "Existing",
      email: "youssef@example.com",
      password: "existing-hash",
      isVerified: false
    });
    models.users.push(existing);
    const sendVerificationEmail = jest.fn();
    const register = createTestRegistrationService(models, sendVerificationEmail);

    const response = await request(createTestApp(register))
      .post("/api/auth/register/send-otp")
      .send({
        username: "Youssef",
        email: "youssef@example.com",
      });

    expect(response.status).toBe(202);
    expect(response.body).toEqual({ message: "If this address can be registered, verification instructions will be sent." });
    expect(models.users).toEqual([existing]);
    expect(sendVerificationEmail).toHaveBeenCalledTimes(1);
  });

  it("handles a concurrent duplicate-key error without deleting the winning user", async () => {
    const models = createFakeModels();
    const existing = new models.UserModel({
      username: "Winner",
      email: "youssef@example.com",
      password: "existing-hash",
      isVerified: false
    });
    models.users.push(existing);
    models.UserModel.findOne = jest.fn().mockResolvedValue(null);
    const register = createTestRegistrationService(models);

    const response = await request(createTestApp(register))
      .post("/api/auth/register/send-otp")
      .send({
        username: "Youssef",
        email: "youssef@example.com",
      });

    expect(response.status).toBe(202);
    expect(models.users).toEqual([existing]);
  });

  it("cleans up only this request's pending records when email delivery fails", async () => {
    const models = createFakeModels();
    const sendVerificationEmail = jest.fn().mockRejectedValue(new Error("smtp unavailable"));
    const register = createTestRegistrationService(models, sendVerificationEmail);

    const response = await request(createTestApp(register))
      .post("/api/auth/register/send-otp")
      .send({
        username: "Youssef",
        email: "youssef@example.com",
      });

    expect(response.status).toBe(503);
    expect(response.body.message).toMatch(/email/i);
    expect(models.users).toHaveLength(0);
    expect(models.otpDocuments).toHaveLength(0);
    expect(JSON.stringify(response.body)).not.toContain("smtp unavailable");
  });

  it("cleans up the user created by this request when OTP persistence fails", async () => {
    const models = createFakeModels();
    models.OTPModel.prototype.save = jest.fn().mockRejectedValue(new Error("database failure"));
    const register = createTestRegistrationService(models);

    const response = await request(createTestApp(register))
      .post("/api/auth/register/send-otp")
      .send({
        username: "Youssef",
        email: "youssef@example.com",
      });

    expect(response.status).toBe(500);
    expect(response.body.message).toBe("Internal server error.");
    expect(models.users).toHaveLength(0);
    expect(models.otpDocuments).toHaveLength(0);
  });

  it("logs safe diagnostics and reports cleanup failures", async () => {
    const models = createFakeModels();
    const secretData = "smtp-password-and-otp-012345";
    const cleanupError = new Error(secretData);
    cleanupError.code = 11000;
    models.UserModel.deleteOne = jest.fn().mockRejectedValue(cleanupError);
    const sendVerificationEmail = jest.fn().mockRejectedValue(new Error("smtp unavailable"));
    const register = createTestRegistrationService(models, sendVerificationEmail);
    const errorLog = jest.spyOn(console, "error").mockImplementation(() => {});

    const response = await request(createTestApp(register))
      .post("/api/auth/register/send-otp")
      .send({
        username: "Youssef",
        email: "youssef@example.com",
      });

    expect(response.status).toBe(500);
    expect(response.body.message).toBe("Registration failed and pending data cleanup could not be completed.");
    expect(errorLog).toHaveBeenCalledWith("Registration cleanup operation failed.", {
      operation: "user",
      errorName: "Error",
      errorCode: 11000
    });
    expect(JSON.stringify(errorLog.mock.calls)).not.toContain(secretData);
    expect(JSON.stringify(errorLog.mock.calls)).not.toContain("StrongPass123");
    expect(JSON.stringify(errorLog.mock.calls)).not.toContain("youssef@example.com");
    errorLog.mockRestore();
  });
});
