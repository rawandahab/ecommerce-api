import mongoose from "mongoose";
import { hasAtMostTwoDecimalPlaces } from "../utils/money.js";

const couponSchema = new mongoose.Schema({
  code: {
    type: String,
    required: true,
    trim: true,
    uppercase: true,
    minlength: 1,
    maxlength: 64
  },
  discountType: {
    type: String,
    required: true,
    enum: ["percentage", "fixed"]
  },
  discountValue: {
    type: Number,
    required: true,
    min: 0.01,
    validate: [
      {
        validator: function (value) {
          return this.discountType !== "percentage" || value <= 100;
        },
        message: "Percentage discounts cannot exceed 100"
      },
      {
        validator: function (value) {
          return this.discountType !== "fixed" || hasAtMostTwoDecimalPlaces(value);
        },
        message: "Fixed discounts must have no more than two decimal places"
      }
    ]
  },
  isActive: {
    type: Boolean,
    default: true
  },
  startDate: {
    type: Date,
    required: true,
    default: Date.now
  },
  expiryDate: {
    type: Date,
    required: true,
    validate: {
      validator: function (value) {
        return !this.startDate || value > this.startDate;
      },
      message: "Expiry date must be after the start date"
    }
  },
  checkoutValidationVersion: {
    type: Number,
    default: 0,
    select: false
  }
}, { timestamps: true });

export const COUPON_CODE_INDEX_NAME = "coupon_code_unique_ci";
couponSchema.index(
  { code: 1 },
  {
    name: COUPON_CODE_INDEX_NAME,
    unique: true,
    collation: { locale: "en", strength: 2 }
  }
);

const Coupon = mongoose.model("Coupon", couponSchema);

export default Coupon;
