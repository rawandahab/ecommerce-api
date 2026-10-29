const mongoose = require('mongoose')

const orderItemSchema = new mongoose.Schema({
    productId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Product',
        required: true
    },
    title: {
        type: String,
        required: true
    },
    image: {
        type: String,
        required: true
    },
    price: {
        type: Number,
        required: true
    },
    quantity: {
        type: Number,
        required: true,
        min: 1
    }
})

const orderSchema = new mongoose.Schema({
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: [true, 'Order must belong to a user']
    },
    items: [orderItemSchema],
    shippingAddress: {
        fullName:{ type: String, required: true },
        phone:{ type: String, required: true },
        country:{ type: String, required: true },
        city:{ type: String, required: true },
        address:{ type: String, required: true },
        postalCode:{ type: String }
    },
    paymentMethod:{
        type: String,
        enum: ['cash', 'stripe', 'paypal', 'paymob'],
        default: 'cash'
    },
    paymentStatus: {
        type: String,
        enum: ['pending', 'paid', 'failed', 'refunded'],
        default: 'pending'
    },
    transactionId: {
        type: String
    },
    subtotal: {
       type: Number,
       required: [true, 'Subtotal is required']
    },
    shippingFee: {
        type: Number,
        required: true,
        default: 0
    },
    tax: {
        type: Number,
        required: true,
        default: 0
    },
    discount: {
        type: Number,
        default: 0
    },
    totalPrice: {
        type: Number,
        required: [true, 'Total Price is required']
    },
    status: {
        type: String,
        enum: ['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'returned'],
        default: 'pending'
    },
    paidAt: {
        type: Date
    },
    deliveredAt: {
        type: Date
    },
    cancelledAt: {
        type: Date
    },
    customerNote: {
        type: String,
        maxlength: [1000, 'Customer note cannot exceed 1000 characters']
    },
    adminNote: {
        type: String,
        maxlength: [1000, 'Admin note cannot exceed 1000 characters']
    }
 },{ timestamps: true
})

const Order = mongoose.model('Order', orderSchema)

module.exports = Order;