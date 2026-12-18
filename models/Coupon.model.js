import mongoose from "mongoose";

const couponSchema = new mongoose.Schema({
  code: {
    type: String,
    required: true,
    trim: true,
    uppercase: true,
    unique: true,
    maxlength: 64
  },
  discountType: {
    type: String,
    enum: ["percentage", "fixed"],
    required: true
  },
  discountValue: {
    type: Number,
    required: true,
    validate: {
      validator(value) {
        if (!Number.isFinite(value) || value <= 0) return false;
        return this.discountType !== "percentage" || value <= 100;
      },
      message: "Discount value must be greater than 0 and percentage discounts cannot exceed 100"
    }
  },
  startsAt: {
    type: Date,
    required: true
  },
  expiresAt: {
    type: Date,
    required: true
  },
  isActive: {
    type: Boolean,
    required: true,
    default: true
  }
}, { timestamps: true });

couponSchema.pre("validate", function () {
  if (this.startsAt && this.expiresAt && this.startsAt > this.expiresAt) {
    this.invalidate("expiresAt", "Coupon expiry must be on or after its start date");
  }
});

const Coupon = mongoose.model("Coupon", couponSchema);

export default Coupon;
