import "dotenv/config";
import mongoose from "mongoose";
import Coupon from "../models/Coupon.model.js";

const ONE_YEAR_MS = 365 * 24 * 60 * 60 * 1000;

const COUPONS = [
  { code: "SAVE10", discountType: "percentage", discountValue: 10 },
  { code: "SAVE20", discountType: "percentage", discountValue: 20 },
  { code: "SAVE50", discountType: "percentage", discountValue: 50 },
  { code: "SAVE80", discountType: "percentage", discountValue: 80 },
  { code: "OFF50", discountType: "fixed", discountValue: 50 }
];

async function seedCoupons() {
  await mongoose.connect(process.env.MONGO_URI);

  const startsAt = new Date();
  const expiresAt = new Date(startsAt.getTime() + ONE_YEAR_MS);

  for (const data of COUPONS) {
    // Load + save (instead of updateOne) so the model's validators run.
    const coupon = (await Coupon.findOne({ code: data.code })) ?? new Coupon({ code: data.code });

    coupon.discountType = data.discountType;
    coupon.discountValue = data.discountValue;
    coupon.startsAt = startsAt;
    coupon.expiresAt = expiresAt;
    coupon.isActive = true;

    await coupon.save();
    console.log(`Seeded coupon ${coupon.code}`);
  }
}

seedCoupons()
  .catch((error) => {
    console.error("Seeding coupons failed:", error.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
