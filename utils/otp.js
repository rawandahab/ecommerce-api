import bcrypt from "bcryptjs";

/** Compare a submitted OTP with its stored bcrypt hash. */
export async function verifyOTP(otp, otpHash) {
  if (typeof otp !== "string" || typeof otpHash !== "string") return false;
  return bcrypt.compare(otp, otpHash);
}
