import mongoose from "mongoose";
import { calculateCouponDiscount, isCouponValidAt, roundMoney } from "../utils/discount.js";

const cartSchema = new mongoose.Schema({
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
        unique: true
    },
    items: [{
        product: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Product",
            required: true
        },
        name: {
            type: String,
            required: true,
            trim: true
        },
        image: {
            type: String,
            trim: true
        },
        price: {
            type: Number,
            required: true,
            min: 0
        },
        quantity: {
            type: Number,
            required: true,
            min:[1, 'Quantity must be at least 1'],
            default: 1
        }
    }],
    coupon: {
        // Legacy snapshot retained for safe hydration of old Cart documents.
        // It is intentionally ignored for discount calculations.
        code: {
            type: String,
            trim: true,
            uppercase: true
        },
        discountType: {
            type: String,
            enum: ["percentage", "fixed"]
        },
        discountValue: {
            type: Number,
            min: 0
        }
    },
    couponId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Coupon"
    }
}, {
    toJSON: { virtuals: true },
    toObject: { virtuals: true }
});


cartSchema.virtual("subtotal").get(function () {
    const subtotal = this.items.reduce((total, item) => {
        return total + item.price * item.quantity;
    }, 0);
    return roundMoney(subtotal);
});


cartSchema.virtual("discountAmount").get(function () {
    if (!this.couponId) return 0;
    if (!this.populated("couponId")) return null;

    const coupon = this.couponId;
    if (!isCouponValidAt(coupon)) return 0;
    return calculateCouponDiscount(this.subtotal, coupon);
});


cartSchema.virtual("total").get(function () {
    const discountAmount = this.discountAmount;
    if (discountAmount === null) return null;
    return Math.max(this.subtotal - discountAmount, 0);
});


cartSchema.virtual("itemCount").get(function () {
    return this.items.reduce((count, item) => {
        return count + item.quantity;
    }, 0);
});


const Cart = mongoose.model("Cart", cartSchema);

export default Cart;
