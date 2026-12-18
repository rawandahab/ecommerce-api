import crypto from "node:crypto";
import OTP from "../models/OTP.model.js";
import User from "../models/User.Model.js";
import { assertSmtpConfiguration, sendVerificationEmail } from "./email.service.js";
import { HttpError } from "../utils/http-error.js";
import { generateOTP, hashOTP } from "../utils/otp.js";

const OTP_LIFETIME_MS = 10 * 60 * 1000;

function isDuplicateKeyError(error) {
  return error?.code === 11000;
}

async function removeCreatedDocuments({ UserModel, OTPModel, user, otpDocument }) {
  const operations = [];

  if (otpDocument) {
    operations.push({
      name: "otp",
      run: () => OTPModel.deleteOne({
        _id: otpDocument._id,
        email: otpDocument.email
      })
    });
  }

  if (user) {
    operations.push({
      name: "user",
      run: () => UserModel.deleteOne({
        _id: user._id,
        email: user.email,
        isVerified: false
      })
    });
  }

  const results = await Promise.allSettled(
    operations.map(({ run }) => Promise.resolve().then(run))
  );

  const failures = results.flatMap((result, index) =>
    result.status === "rejected" ? [{ operation: operations[index].name, error: result.reason }] : []
  );

  for (const { operation, error } of failures) {
    console.error("Registration cleanup operation failed.", {
      operation,
      errorName: typeof error?.name === "string" ? error.name.replace(/[^\w.-]/g, "").slice(0, 40) : "Error",
      errorCode: typeof error?.code === "number" ||
        (typeof error?.code === "string" && /^[A-Z0-9_-]{1,32}$/i.test(error.code))
        ? error.code
        : undefined
    });
  }

  if (failures.length > 0) {
    throw new HttpError(
      500,
      "Registration failed and pending data cleanup could not be completed.",
      { expose: true }
    );
  }
}

export function createRegistrationService({
  UserModel = User,
  OTPModel = OTP,
  sendVerificationEmail: sendEmail = sendVerificationEmail,
  assertEmailConfiguration = assertSmtpConfiguration,
  generateOTP: generateCode = generateOTP,
  hashOTP: hashCode = hashOTP,
  now = Date.now
} = {}) {
  return async function registerUser({ username, email, phone }) {
    const normalizedEmail = email.trim().toLowerCase();
    const existingUser = await UserModel.findOne({ email: normalizedEmail });

    assertEmailConfiguration();

    if (existingUser?.isVerified) {
      return;
    }

    // Registration passwords are deliberately ignored. The email owner chooses
    // the account password in the OTP verification request.
    const isNewUser = !existingUser;
    const user = existingUser ?? new UserModel({
      username: username.trim(),
      email: normalizedEmail,
      password: crypto.randomBytes(32).toString("hex"),
      ...(phone === undefined ? {} : { phone: phone.trim() }),
      isVerified: false
    });

    // A TTL index is asynchronous. Remove an expired pending code here so the
    // email owner can request a replacement without waiting for the monitor.
    await OTPModel.deleteOne({
      email: normalizedEmail,
      expiresAt: { $lte: new Date(now()) }
    });

    const otp = generateCode();
    const otpHash = hashCode(normalizedEmail, otp);
    const otpDocument = new OTPModel({
      email: normalizedEmail,
      otpHash,
      expiresAt: new Date(now() + OTP_LIFETIME_MS),
      attempts: 0
    });
    let emailDeliveryAttempted = false;

    try {
      if (isNewUser) {
        await user.save();
      }
      await otpDocument.save();
      emailDeliveryAttempted = true;
      await sendEmail({
        email: normalizedEmail,
        username: user.username,
        otp
      });
    } catch (error) {
      try {
        await removeCreatedDocuments({
          UserModel,
          OTPModel,
          user: isNewUser ? user : null,
          otpDocument
        });
      } catch {
        throw new HttpError(
          500,
          "Registration failed and pending data cleanup could not be completed.",
          { expose: true }
        );
      }

      if (isDuplicateKeyError(error)) {
        // Do not reveal whether this address already has an account or pending
        // registration. The public response is intentionally the same.
        return;
      }

      if (emailDeliveryAttempted) {
        throw new HttpError(
          503,
          "Unable to send the verification email. Registration was not completed.",
          { expose: true }
        );
      }

      throw error;
    }
  };
}

export const registerUser = createRegistrationService();
