import { describe, expect, it, jest } from "@jest/globals";
import { createEmailService } from "../services/email.service.js";

const smtpConfig = {
  SMTP_HOST: "smtp.example.test",
  SMTP_PORT: "587",
  SMTP_USER: "smtp-user",
  SMTP_PASS: "smtp-password",
  SMTP_FROM: "no-reply@example.test"
};

describe("verification email service", () => {
  it("uses STARTTLS and sends only the verification details", async () => {
    const sendMail = jest.fn().mockResolvedValue({});
    const createTransport = jest.fn(() => ({ sendMail }));
    const sendVerificationEmail = createEmailService({
      env: smtpConfig,
      createTransport
    });

    await sendVerificationEmail({
      email: "youssef@example.com",
      username: "Youssef",
      otp: "012345"
    });

    expect(createTransport).toHaveBeenCalledWith({
      host: smtpConfig.SMTP_HOST,
      port: 587,
      secure: false,
      requireTLS: true,
      auth: { user: smtpConfig.SMTP_USER, pass: smtpConfig.SMTP_PASS }
    });
    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({
      from: smtpConfig.SMTP_FROM,
      to: "youssef@example.com",
      subject: expect.stringMatching(/verify/i),
      text: expect.stringContaining("012345")
    }));
    expect(sendMail.mock.calls[0][0].text).toMatch(/10 minutes/i);
  });

  it("uses implicit TLS for port 465", async () => {
    const createTransport = jest.fn(() => ({ sendMail: jest.fn().mockResolvedValue({}) }));
    const sendVerificationEmail = createEmailService({
      env: { ...smtpConfig, SMTP_PORT: "465" },
      createTransport
    });

    await sendVerificationEmail({
      email: "youssef@example.com",
      username: "Youssef",
      otp: "012345"
    });

    expect(createTransport).toHaveBeenCalledWith(expect.objectContaining({
      port: 465,
      secure: true,
      requireTLS: false
    }));
  });

  it("fails clearly when SMTP configuration is incomplete", async () => {
    const sendVerificationEmail = createEmailService({
      env: { SMTP_HOST: "smtp.example.test" },
      createTransport: jest.fn()
    });

    await expect(sendVerificationEmail({
      email: "youssef@example.com",
      username: "Youssef",
      otp: "012345"
    })).rejects.toThrow("SMTP");
  });
});
