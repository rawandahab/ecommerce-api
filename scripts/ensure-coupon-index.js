import "dotenv/config";
import mongoose from "mongoose";

mongoose.set("autoIndex", false);
const { default: Coupon, COUPON_CODE_INDEX_NAME } = await import("../models/coupon.js");

try {
  if (!process.env.MONGO_URI) {
    throw new Error("MONGO_URI is required.");
  }

  await mongoose.connect(process.env.MONGO_URI);
  await Coupon.collection.createIndex(
    { code: 1 },
    {
      name: COUPON_CODE_INDEX_NAME,
      unique: true,
      collation: { locale: "en", strength: 2 }
    }
  );
  console.log(`Verified/created ${COUPON_CODE_INDEX_NAME}.`);
} catch (error) {
  console.error("Coupon code index creation failed.", {
    name: typeof error?.name === "string" ? error.name : "Error",
    code: error?.code
  });
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
