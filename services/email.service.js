
import nodemailer from "nodemailer";
import { HttpError } from "../utils/http-error.js";

function getSmtpConfig(env) {
  const host = env.SMTP_HOST?.trim();
  const user = env.SMTP_USER?.trim();
  const password = env.SMTP_PASS;
  const from = env.SMTP_FROM?.trim();
  const port = Number(env.SMTP_PORT);

  if (
    !host ||
    !user ||
    !password ||
    !from ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535
  ) {
    throw new HttpError(500, "SMTP configuration is incomplete.", { expose: true });
  }

  return {
    host,
    port,
    secure: port === 465,
    requireTLS: port !== 465,
    auth: { user, pass: password },
    from
  };
}

export function assertSmtpConfiguration(env = process.env) {
  getSmtpConfig(env);
}

function createTransporter(env, createTransport) {
  const config = getSmtpConfig(env);

  const transporter = createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    requireTLS: config.requireTLS,
    auth: config.auth
  });

  return { transporter, from: config.from };
}

// Youssef: Registration verification email
export function createEmailService({
  env = process.env,
  createTransport = nodemailer.createTransport
} = {}) {
  return async function sendVerificationEmail({ email, username, otp }) {
    const { transporter, from } = createTransporter(env, createTransport);

    await transporter.sendMail({
      from,
      to: email,
      subject: "Verify your account",
      text: [
        `Hello ${username},`,
        "",
        `Your account verification code is ${otp}.`,
        "This code expires in 10 minutes.",
        "Do not share this code with anyone."
      ].join("\n")
    });
  };
}

export const sendVerificationEmail = createEmailService();

// Ganna: Password reset email
export async function sendPasswordResetEmail({
  email,
  username,
  resetUrl
}) {
  const { transporter, from } = createTransporter(
    process.env,
    nodemailer.createTransport
  );

  await transporter.sendMail({
    from,
    to: email,
    subject: "Reset your password",
    text: [
      `Hello ${username},`,
      "",
      "We received a request to reset your password.",
      `Use this link to reset your password: ${resetUrl}`,
      "",
      "This link expires in 15 minutes.",
      "If you did not request a password reset, ignore this email."
    ].join("\n")
  });
}
