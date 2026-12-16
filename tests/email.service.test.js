import { describe, expect, it, jest } from "@jest/globals";
import {
  createEmailService,
  createOrderConfirmationEmailService,
  OrderConfirmationEmailError
} from "../services/email.service.js";

const smtpConfig = {
  SMTP_HOST: "smtp.example.test",
  SMTP_PORT: "587",
  SMTP_USER: "smtp-user",
  SMTP_PASS: "smtp-password",
  SMTP_FROM: "no-reply@example.test"
};

function makeOrder(overrides = {}) {
  return {
    _id: "order-123",
    items: [{
      productId: "product-1",
      title: "Desk lamp",
      price: 150,
      quantity: 2,
      image: "https://example.test/lamp.png"
    }],
    subtotal: 300,
    shippingFee: 50,
    tax: 42,
    discount: 10,
    totalPrice: 382,
    paymentMethod: "cash",
    shippingAddress: {
      fullName: "Private Customer",
      phone: "01000000000",
      address: "Private Street"
    },
    ...overrides
  };
}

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

describe("order confirmation email service", () => {
  it("sends an itemized responsive HTML email and equivalent plain text with EGP amounts", async () => {
    const sendMail = jest.fn().mockResolvedValue({ accepted: ["customer@example.test"], rejected: [] });
    const createTransport = jest.fn(() => ({ sendMail }));
    const sendOrderConfirmationEmail = createOrderConfirmationEmailService({
      env: smtpConfig,
      createTransport
    });

    await sendOrderConfirmationEmail({
      email: "customer@example.test",
      username: "Amina",
      order: makeOrder()
    });

    expect(sendMail).toHaveBeenCalledTimes(1);
    const mail = sendMail.mock.calls[0][0];
    expect(mail).toMatchObject({
      from: smtpConfig.SMTP_FROM,
      to: "customer@example.test",
      subject: "Your order has been received"
    });
    expect(mail.html).toContain("<meta name=\"viewport\"");
    expect(mail.html).toContain("Your order has been received");
    expect(mail.html).toContain("Hello Amina,");
    expect(mail.html).toContain("order-123");
    expect(mail.html).toContain("Payment method: <strong>cash</strong>");
    expect(mail.html).toContain("Desk lamp");
    expect(mail.html).toContain("150.00 EGP");
    expect(mail.html).toContain("300.00 EGP");
    expect(mail.html).toContain("Subtotal");
    expect(mail.html).toContain("Shipping Fee");
    expect(mail.html).toContain("Tax");
    expect(mail.html).toContain("Discount");
    expect(mail.html).toContain("382.00 EGP");
    expect(mail.text).toContain("Your order has been received");
    expect(mail.text).toContain("Order ID: order-123");
    expect(mail.text).toContain("Desk lamp | Quantity: 2 | Unit price: 150.00 EGP | Line total: 300.00 EGP");
    expect(mail.text).toContain("Subtotal: 300.00 EGP");
    expect(mail.text).toContain("Shipping Fee: 50.00 EGP");
    expect(mail.text).toContain("Tax: 42.00 EGP");
    expect(mail.text).toContain("Discount: 10.00 EGP");
    expect(mail.text).toContain("Final Total: 382.00 EGP");
    expect(mail.html).not.toContain("Private Street");
    expect(mail.text).not.toContain("Private Street");
    expect(mail.html).not.toContain("01000000000");
    expect(mail.text).not.toContain("01000000000");
    expect(mail.html).not.toContain(smtpConfig.SMTP_PASS);
  });

  it("formats thousands with a comma and keeps the EGP suffix in both formats", async () => {
    const sendMail = jest.fn().mockResolvedValue({});
    const sendOrderConfirmationEmail = createOrderConfirmationEmailService({
      env: smtpConfig,
      createTransport: jest.fn(() => ({ sendMail }))
    });

    await sendOrderConfirmationEmail({
      email: "customer@example.test",
      username: "Amina",
      order: makeOrder({
        items: [{ title: "Table", price: 1250, quantity: 1 }],
        subtotal: 1250,
        shippingFee: 0,
        tax: 175,
        discount: 0,
        totalPrice: 1425
      })
    });

    const mail = sendMail.mock.calls[0][0];
    expect(mail.html).toContain("1,250.00 EGP");
    expect(mail.html).toContain("1,425.00 EGP");
    expect(mail.text).toContain("1,250.00 EGP");
    expect(mail.text).toContain("1,425.00 EGP");
  });

  it("keeps itemized line totals consistent with the subtotal for valid two-decimal prices", async () => {
    const sendMail = jest.fn().mockResolvedValue({ accepted: ["customer@example.test"], rejected: [] });
    const sendOrderConfirmationEmail = createOrderConfirmationEmailService({
      env: smtpConfig,
      createTransport: jest.fn(() => ({ sendMail }))
    });

    await sendOrderConfirmationEmail({
      email: "customer@example.test",
      username: "Amina",
      order: makeOrder({
        items: [
          { title: "Lamp", price: 10.25, quantity: 2 },
          { title: "Bulb", price: 0.30, quantity: 3 }
        ],
        subtotal: 21.40,
        shippingFee: 50,
        tax: 3,
        discount: 0,
        totalPrice: 74.40
      })
    });

    const { html, text } = sendMail.mock.calls[0][0];
    expect(html).toContain("20.50 EGP");
    expect(html).toContain("0.90 EGP");
    expect(html).toContain("21.40 EGP");
    expect(text).toContain("Line total: 20.50 EGP");
    expect(text).toContain("Line total: 0.90 EGP");
    expect(text).toContain("Subtotal: 21.40 EGP");
  });

  it("escapes all dynamic HTML text and does not include sensitive order details", async () => {
    const sendMail = jest.fn().mockResolvedValue({});
    const sendOrderConfirmationEmail = createOrderConfirmationEmailService({
      env: smtpConfig,
      createTransport: jest.fn(() => ({ sendMail }))
    });

    await sendOrderConfirmationEmail({
      email: "customer@example.test",
      username: "<script>alert('x')</script>",
      order: makeOrder({
        _id: "<order>&1",
        paymentMethod: "<b>cash</b>",
        items: [{ title: "<img src=x onerror=alert(1)>", price: 1.25, quantity: 3 }]
      })
    });

    const { html, text } = sendMail.mock.calls[0][0];
    expect(html).toContain("&lt;script&gt;alert(&#39;x&#39;)&lt;/script&gt;");
    expect(html).toContain("&lt;order&gt;&amp;1");
    expect(html).toContain("&lt;b&gt;cash&lt;/b&gt;");
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img src=x");
    expect(text).toContain("<script>alert('x')</script>");
    expect(text).toContain("1.25 EGP");
    expect(text).toContain("3.75 EGP");
    expect(html).not.toContain("Private Customer");
    expect(text).not.toContain("Private Customer");
    expect(JSON.stringify({ html, text })).not.toContain("012345");
    expect(JSON.stringify({ html, text })).not.toContain(smtpConfig.SMTP_PASS);
  });

  it("retries a temporary SMTP response with exponential backoff", async () => {
    const sendMail = jest.fn()
      .mockRejectedValueOnce(Object.assign(new Error("temporary SMTP detail"), { responseCode: 451 }))
      .mockRejectedValueOnce(Object.assign(new Error("temporary SMTP detail"), { responseCode: 421 }))
      .mockResolvedValueOnce({ accepted: ["customer@example.test"], rejected: [] });
    const sleep = jest.fn().mockResolvedValue(undefined);
    const sendOrderConfirmationEmail = createOrderConfirmationEmailService({
      env: smtpConfig,
      createTransport: jest.fn(() => ({ sendMail })),
      sleep,
      baseDelayMs: 100
    });

    await expect(sendOrderConfirmationEmail({
      email: "customer@example.test",
      username: "Amina",
      order: makeOrder()
    })).resolves.toMatchObject({ accepted: ["customer@example.test"] });

    expect(sendMail).toHaveBeenCalledTimes(3);
    expect(sleep.mock.calls).toEqual([[100], [200]]);
  });

  it("stops after the bounded number of attempts and returns a sanitized error", async () => {
    const sendMail = jest.fn().mockRejectedValue(
      Object.assign(new Error("secret SMTP response"), { code: "ETIMEDOUT" })
    );
    const sleep = jest.fn().mockResolvedValue(undefined);
    const sendOrderConfirmationEmail = createOrderConfirmationEmailService({
      env: smtpConfig,
      createTransport: jest.fn(() => ({ sendMail })),
      sleep,
      maxAttempts: 3,
      baseDelayMs: 10
    });

    let deliveryError;
    try {
      await sendOrderConfirmationEmail({
        email: "customer@example.test",
        username: "Amina",
        order: makeOrder()
      });
    } catch (error) {
      deliveryError = error;
    }

    expect(deliveryError).toMatchObject({
      name: "OrderConfirmationEmailError",
      code: "ORDER_CONFIRMATION_EMAIL_FAILED",
      message: "Order confirmation email delivery failed after bounded retries."
    });
    expect(deliveryError.message).not.toContain("secret SMTP response");

    expect(sendMail).toHaveBeenCalledTimes(3);
    expect(sleep.mock.calls).toEqual([[10], [20]]);
  });

  it("does not retry permanent SMTP, authentication, or configuration failures", async () => {
    const sendMail = jest.fn().mockRejectedValue(
      Object.assign(new Error("permanent SMTP detail"), { responseCode: 550 })
    );
    const sleep = jest.fn().mockResolvedValue(undefined);
    const sendOrderConfirmationEmail = createOrderConfirmationEmailService({
      env: smtpConfig,
      createTransport: jest.fn(() => ({ sendMail })),
      sleep
    });

    await expect(sendOrderConfirmationEmail({
      email: "customer@example.test",
      username: "Amina",
      order: makeOrder()
    })).rejects.toBeInstanceOf(OrderConfirmationEmailError);
    expect(sendMail).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();

    const invalidConfigurationSender = createOrderConfirmationEmailService({
      env: {},
      createTransport: jest.fn(),
      sleep
    });
    await expect(invalidConfigurationSender({
      email: "customer@example.test",
      username: "Amina",
      order: makeOrder()
    })).rejects.toThrow("SMTP configuration is incomplete.");
    expect(sleep).not.toHaveBeenCalled();
  });

  it("retries a transient recipient rejection reported in Nodemailer's result", async () => {
    const sendMail = jest.fn()
      .mockResolvedValueOnce({
        accepted: [],
        rejected: ["customer@example.test"],
        rejectedErrors: [{ recipient: "customer@example.test", responseCode: 451 }]
      })
      .mockResolvedValueOnce({ accepted: ["customer@example.test"], rejected: [] });
    const sleep = jest.fn().mockResolvedValue(undefined);
    const sendOrderConfirmationEmail = createOrderConfirmationEmailService({
      env: smtpConfig,
      createTransport: jest.fn(() => ({ sendMail })),
      sleep,
      baseDelayMs: 25
    });

    await expect(sendOrderConfirmationEmail({
      email: "customer@example.test",
      username: "Amina",
      order: makeOrder()
    })).resolves.toMatchObject({ accepted: ["customer@example.test"] });

    expect(sendMail).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(25);
  });
});
