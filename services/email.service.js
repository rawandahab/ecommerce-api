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

export function createEmailService({
  env = process.env,
  createTransport = nodemailer.createTransport
} = {}) {
  return async function sendVerificationEmail({ email, username, otp }) {
    const config = getSmtpConfig(env);
    const transporter = createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      requireTLS: config.requireTLS,
      auth: config.auth
    });

    await transporter.sendMail({
      from: config.from,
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
