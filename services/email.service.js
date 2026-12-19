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

const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);

const formatMoney = (value) => `${Number(value || 0).toFixed(2)} EGP`;

export async function sendOrderConfirmationEmail({ email, username, order }) {
  const { transporter, from } = createTransporter(
    process.env,
    nodemailer.createTransport
  );

  const orderId = order._id.toString();
  const address = order.shippingAddress || {};

  const textLines = [
    `Hello ${username},`,
    "",
    "Thank you for your order! We have received it.",
    "",
    `Order number: ${orderId}`,
    `Payment method: ${order.paymentMethod}`,
    "",
    "Items:",
    ...order.items.map(
      (item) =>
        `- ${item.title} x ${item.quantity} @ ${formatMoney(item.price)} = ${formatMoney(item.price * item.quantity)}`
    ),
    "",
    `Subtotal: ${formatMoney(order.subtotal)}`,
    `Shipping: ${formatMoney(order.shippingFee)}`,
    `Tax (14%): ${formatMoney(order.tax)}`,
    `Discount: -${formatMoney(order.discount)}`,
    `Total: ${formatMoney(order.totalPrice)}`,
    "",
    `Shipping to: ${address.fullName}, ${address.address}, ${address.city}, ${address.country}`
  ];

  const rows = order.items
    .map(
      (item) => `
        <tr>
          <td style="padding:8px;border:1px solid #ddd">${escapeHtml(item.title)}</td>
          <td style="padding:8px;border:1px solid #ddd;text-align:center">${item.quantity}</td>
          <td style="padding:8px;border:1px solid #ddd;text-align:right">${formatMoney(item.price)}</td>
          <td style="padding:8px;border:1px solid #ddd;text-align:right">${formatMoney(item.price * item.quantity)}</td>
        </tr>`
    )
    .join("");

  const summaryRow = (label, value, bold = false) => `
    <tr>
      <td style="padding:4px 8px;${bold ? "font-weight:bold;" : ""}">${label}</td>
      <td style="padding:4px 8px;text-align:right;${bold ? "font-weight:bold;" : ""}">${value}</td>
    </tr>`;

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:600px">
      <h2>Thank you for your order, ${escapeHtml(username)}!</h2>
      <p>Order number: <strong>${escapeHtml(orderId)}</strong><br>
         Payment method: ${escapeHtml(order.paymentMethod)}</p>
      <table style="border-collapse:collapse;width:100%">
        <thead>
          <tr style="background:#f5f5f5">
            <th style="padding:8px;border:1px solid #ddd;text-align:left">Item</th>
            <th style="padding:8px;border:1px solid #ddd">Qty</th>
            <th style="padding:8px;border:1px solid #ddd;text-align:right">Price</th>
            <th style="padding:8px;border:1px solid #ddd;text-align:right">Total</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
      <table style="margin-top:16px;margin-left:auto">
        ${summaryRow("Subtotal", formatMoney(order.subtotal))}
        ${summaryRow("Shipping", formatMoney(order.shippingFee))}
        ${summaryRow("Tax (14%)", formatMoney(order.tax))}
        ${summaryRow("Discount", `-${formatMoney(order.discount)}`)}
        ${summaryRow("Total", formatMoney(order.totalPrice), true)}
      </table>
      <p>Shipping to: ${escapeHtml(address.fullName)}, ${escapeHtml(address.address)},
         ${escapeHtml(address.city)}, ${escapeHtml(address.country)}</p>
    </div>`;

  await transporter.sendMail({
    from,
    to: email,
    subject: `Order confirmation #${orderId}`,
    text: textLines.join("\n"),
    html
  });
}
