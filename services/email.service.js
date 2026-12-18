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


export const sendVerificationEmail = createEmailService();

const ORDER_EMAIL_MAX_ATTEMPTS = 3;
const ORDER_EMAIL_BASE_DELAY_MS = 250;
const TRANSIENT_SMTP_CODES = new Set([
  "ECONNECTION",
  "ECONNRESET",
  "EAI_AGAIN",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "EPIPE",
  "ETIMEDOUT"
]);
const EGP_FORMATTER = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;"
})[character]);

function formatEgp(amount) {
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount < 0) {
    throw new TypeError("Order amounts must be finite, non-negative numbers.");
  }
  return `${EGP_FORMATTER.format(amount)} EGP`;
}

function getOrderEmailContent({ email, username, order }) {
  if (typeof email !== "string" || !email.trim()) {
    throw new TypeError("A customer email is required to send an order confirmation.");
  }
  if (typeof username !== "string" || !username.trim()) {
    throw new TypeError("A customer name is required to send an order confirmation.");
  }
  if (!order || !Array.isArray(order.items) || order.items.length === 0) {
    throw new TypeError("A non-empty order is required to send a confirmation.");
  }

  const orderId = order._id ?? order.id;
  if (orderId === undefined || orderId === null || !String(orderId).trim()) {
    throw new TypeError("An order ID is required to send an order confirmation.");
  }
  if (typeof order.paymentMethod !== "string" || !order.paymentMethod.trim()) {
    throw new TypeError("An order payment method is required to send a confirmation.");
  }

  const items = order.items.map((item) => {
    if (
      !item ||
      typeof item.title !== "string" ||
      !item.title.trim() ||
      typeof item.price !== "number" ||
      !Number.isFinite(item.price) ||
      item.price < 0 ||
      !Number.isSafeInteger(item.quantity) ||
      item.quantity < 1
    ) {
      throw new TypeError("Order items must have a title, valid price, and positive integer quantity.");
    }

    return {
      title: item.title,
      quantity: item.quantity,
      unitPrice: formatEgp(item.price),
      lineTotal: formatEgp(item.price * item.quantity)
    };
  });

  const amounts = {
    subtotal: formatEgp(order.subtotal),
    shippingFee: formatEgp(order.shippingFee),
    tax: formatEgp(order.tax),
    discount: formatEgp(order.discount),
    totalPrice: formatEgp(order.totalPrice)
  };

  const safeUsername = escapeHtml(username.trim());
  const safeOrderId = escapeHtml(orderId);
  const safePaymentMethod = escapeHtml(order.paymentMethod.trim());
  const htmlItems = items.map((item) => `
    <tr>
      <td style="padding:12px 8px;border-bottom:1px solid #e5e7eb">${escapeHtml(item.title)}</td>
      <td style="padding:12px 8px;border-bottom:1px solid #e5e7eb;text-align:center">${item.quantity}</td>
      <td style="padding:12px 8px;border-bottom:1px solid #e5e7eb;text-align:right;white-space:nowrap">${item.unitPrice}</td>
      <td style="padding:12px 8px;border-bottom:1px solid #e5e7eb;text-align:right;white-space:nowrap">${item.lineTotal}</td>
    </tr>`).join("");
  const textItems = items.map((item) =>
    `- ${item.title} | Quantity: ${item.quantity} | Unit price: ${item.unitPrice} | Line total: ${item.lineTotal}`
  ).join("\n");

  const text = [
    "Your order has been received",
    "",
    `Hello ${username.trim()},`,
    `Order ID: ${String(orderId)}`,
    `Payment method: ${order.paymentMethod.trim()}`,
    "",
    "Items:",
    textItems,
    "",
    `Subtotal: ${amounts.subtotal}`,
    `Shipping Fee: ${amounts.shippingFee}`,
    `Tax: ${amounts.tax}`,
    `Discount: ${amounts.discount}`,
    `Final Total: ${amounts.totalPrice}`
  ].join("\n");

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Your order has been received</title>
  </head>
  <body style="margin:0;background:#f3f4f6;font-family:Arial,Helvetica,sans-serif;color:#111827">
    <div style="max-width:680px;margin:0 auto;padding:24px 16px">
      <div style="background:#ffffff;border-radius:12px;padding:28px;box-shadow:0 2px 8px rgba(17,24,39,.08)">
        <h1 style="margin:0 0 20px;color:#111827;font-size:24px">Your order has been received</h1>
        <p style="margin:0 0 8px">Hello ${safeUsername},</p>
        <p style="margin:0 0 6px">Order ID: <strong>${safeOrderId}</strong></p>
        <p style="margin:0 0 24px">Payment method: <strong>${safePaymentMethod}</strong></p>
        <h2 style="font-size:18px;margin:0 0 10px">Order items</h2>
        <div style="overflow-x:auto">
          <table role="presentation" style="width:100%;border-collapse:collapse;font-size:14px">
            <thead>
              <tr>
                <th scope="col" style="padding:10px 8px;text-align:left;border-bottom:2px solid #d1d5db">Product</th>
                <th scope="col" style="padding:10px 8px;text-align:center;border-bottom:2px solid #d1d5db">Quantity</th>
                <th scope="col" style="padding:10px 8px;text-align:right;border-bottom:2px solid #d1d5db">Unit price</th>
                <th scope="col" style="padding:10px 8px;text-align:right;border-bottom:2px solid #d1d5db">Line total</th>
              </tr>
            </thead>
            <tbody>${htmlItems}
            </tbody>
          </table>
        </div>
        <h2 style="font-size:18px;margin:24px 0 10px">Price breakdown</h2>
        <table role="presentation" style="width:100%;border-collapse:collapse;font-size:14px">
          <tbody>
            <tr><td style="padding:6px 0">Subtotal</td><td style="padding:6px 0;text-align:right">${amounts.subtotal}</td></tr>
            <tr><td style="padding:6px 0">Shipping Fee</td><td style="padding:6px 0;text-align:right">${amounts.shippingFee}</td></tr>
            <tr><td style="padding:6px 0">Tax</td><td style="padding:6px 0;text-align:right">${amounts.tax}</td></tr>
            <tr><td style="padding:6px 0">Discount</td><td style="padding:6px 0;text-align:right">${amounts.discount}</td></tr>
            <tr><td style="padding:12px 0;border-top:1px solid #d1d5db;font-weight:bold">Final Total</td><td style="padding:12px 0;border-top:1px solid #d1d5db;text-align:right;font-weight:bold">${amounts.totalPrice}</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  </body>
</html>`;

  return { email: email.trim(), orderId: String(orderId), html, text };
}

function isTransientSmtpFailure(error) {
  if (Number.isInteger(error?.responseCode)) {
    return error.responseCode >= 400 && error.responseCode < 500;
  }
  return TRANSIENT_SMTP_CODES.has(error?.code);
}

function delay(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

export class OrderConfirmationEmailError extends Error {
  constructor(message) {
    super(message);
    this.name = "OrderConfirmationEmailError";
    this.code = "ORDER_CONFIRMATION_EMAIL_FAILED";
  }
}

export function createOrderConfirmationEmailService({
  env = process.env,
  createTransport = nodemailer.createTransport,
  sleep = delay,
  maxAttempts = ORDER_EMAIL_MAX_ATTEMPTS,
  baseDelayMs = ORDER_EMAIL_BASE_DELAY_MS
} = {}) {
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 5) {
    throw new RangeError("maxAttempts must be an integer between 1 and 5.");
  }
  if (!Number.isFinite(baseDelayMs) || baseDelayMs < 0 || baseDelayMs > 5000) {
    throw new RangeError("baseDelayMs must be between 0 and 5000 milliseconds.");
  }

  return async function sendOrderConfirmationEmail({ email, username, order }) {
    const content = getOrderEmailContent({ email, username, order });
    const { transporter, from } = createTransporter(env, createTransport);
    const mail = {
      from,
      to: content.email,
      subject: "Your order has been received",
      html: content.html,
      text: content.text
    };

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        const result = await transporter.sendMail(mail);
        const recipientRejected = result?.rejected?.some((rejected) =>
          String(rejected).toLowerCase() === content.email.toLowerCase()
        );
        if (recipientRejected) {
          const rejectedError = result.rejectedErrors?.find((entry) =>
            String(entry?.recipient ?? "").toLowerCase() === content.email.toLowerCase()
          );
          if (isTransientSmtpFailure(rejectedError) && attempt < maxAttempts) {
            await sleep(baseDelayMs * (2 ** (attempt - 1)));
            continue;
          }
          throw new OrderConfirmationEmailError("Order confirmation email was rejected by the mail server.");
        }
        return result;
      } catch (error) {
        if (error instanceof OrderConfirmationEmailError) throw error;
        if (!isTransientSmtpFailure(error)) {
          throw new OrderConfirmationEmailError("Order confirmation email delivery failed.");
        }
        if (attempt === maxAttempts) {
          throw new OrderConfirmationEmailError("Order confirmation email delivery failed after bounded retries.");
        }
        await sleep(baseDelayMs * (2 ** (attempt - 1)));
      }
    }
  };
}

export const sendOrderConfirmationEmail = createOrderConfirmationEmailService();
const STATUS_MESSAGES = {
  confirmed: "Your order has been confirmed.",
  processing: "Your order is being prepared.",
  shipped: "Your order has been shipped and is on its way.",
  delivered: "Your order has been delivered. We hope you enjoy it!",
  cancelled: "Your order has been cancelled.",
  returned: "Your order has been marked as returned.",
};

export async function sendOrderStatusEmail({
  email,
  username,
  orderId,
  status,
  adminNote
}) {
  const { transporter, from } = createTransporter(
    process.env,
    nodemailer.createTransport
  );

  const lines = [
    `Hello ${username},`,
    "",
    STATUS_MESSAGES[status] || `Your order status is now: ${status}.`,
    "",
    `Order number: ${orderId}`,
    `New status: ${status}`
  ];
  if (adminNote) lines.push("", `Note from the store: ${adminNote}`);

  await transporter.sendMail({
    from,
    to: email,
    subject: `Order update: ${status}`,
    text: lines.join("\n")
  });
}
