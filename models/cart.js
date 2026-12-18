import mongoose from "mongoose";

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
    }
}, {
    toJSON: { virtuals: true },
    toObject: { virtuals: true }
});


cartSchema.virtual("subtotal").get(function () {
    return this.items.reduce((total, item) => {
        return total + item.price * item.quantity;
    }, 0);
});


cartSchema.virtual("discountAmount").get(function () {
    if (!this.coupon || !this.coupon.discountValue) {
        return 0;
    }

    let discount = 0;

    if (this.coupon.discountType === "percentage") {
        discount = (this.subtotal * this.coupon.discountValue) / 100;
    } else if (this.coupon.discountType === "fixed") {
        discount = this.coupon.discountValue;
    }

    return Math.min(discount, this.subtotal);
});


cartSchema.virtual("total").get(function () {
    return Math.max(this.subtotal - this.discountAmount, 0);
});


cartSchema.virtual("itemCount").get(function () {
    return this.items.reduce((count, item) => {
        return count + item.quantity;
    }, 0);
});


const Cart = mongoose.model("Cart", cartSchema);

export default Cart;
