import mongoose from "mongoose";
import slugify from "slugify";
import { hasAtMostTwoDecimalPlaces } from "../utils/money.js";

const productSchema = new mongoose.Schema({
    name: {
        type: String,
        required: true,
        trim: true,
        maxlength: 200
    },
    slug: {
        type: String
    },
    shortDescription: {
        type: String,
        required: true,
        trim: true,
        maxlength: 500
    },
    description: {
        type: String,
        required: true,
        trim: true
    },
    // Query-based price updates must use { runValidators: true } to enforce this rule.
    price: {
        type: Number,
        required: true,
        min: 0,
        validate: {
            validator: hasAtMostTwoDecimalPlaces,
            message: "Price must have no more than two decimal places"
        }
    },
    discountPrice: {
        type: Number,
        default: 0,
        min: 0,
        validate: [
            {
                validator: hasAtMostTwoDecimalPlaces,
                message: "Discount price must have no more than two decimal places"
            },
            {
                validator: function (value) {
                    return value === 0 || value < this.price;
                },
                message: "Discount price must be less than the original price"
            }
        ]
    },
    stock: {
        type: Number,
        required: true,
        min: 0,
        validate: {
            validator: Number.isInteger,
            message: "Stock must be a whole number"
        }
    },
    sku: {
        type: String,
        trim: true,
        set: function (value) {
            if (typeof value === "string" && value.trim() === "") {
                return undefined;
            }

            return value;
        }
    },
    images: {
        type: [{
            public_id: {
                type: String,
                required: true,
                trim: true
            },
            url: {
                type: String,
                required: true,
                trim: true
            }
        }],
        validate: {
            validator: function (images) {
                return Array.isArray(images) && images.length > 0;
            },
            message: "A product must have at least one image"
        }
    },
    category: {
        type: String,
        required: true,
        trim: true,
        lowercase: true
    },
    subcategory: {
        type: String,
        trim: true
    },
    brand: {
        type: String,
        trim: true
    },
    tags: [{
        type: String,
        trim: true
    }],
    reviews: [{
        user: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true
        },
        rating: {
            type: Number,
            required: true,
            min: 1,
            max: 5,
            validate: {
                validator: Number.isInteger,
                message: "Rating must be a whole number"
            }
        },
        comment: {
            type: String,
            trim: true
        }
    }],
    averageRating: {
        type: Number,
        default: 0
    },
    numReviews: {
        type: Number,
        default: 0
    },
    featured: {
        type: Boolean,
        default: false
    },
    isActive: {
        type: Boolean,
        default: true
    },
    createdBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true
    }
}, { timestamps: true });


productSchema.pre("save", function () {
    if (this.isModified("name")) {
        const nameSlug = slugify(this.name, {
            lower: true,
            strict: true,
            trim: true
        });

        this.slug = `${nameSlug || "product"}-${this._id}`;
    }
});


productSchema.methods.calcAverageRating = function () {
    this.numReviews = this.reviews.length;

    if (this.numReviews === 0) {
        this.averageRating = 0;
        return;
    }

    const totalRating = this.reviews.reduce((total, review) => {
        return total + review.rating;
    }, 0);

    this.averageRating = totalRating / this.numReviews;
};


productSchema.index({ name: "text", description: "text", brand: "text" });

productSchema.index({ category: 1 });
productSchema.index({ brand: 1 });
productSchema.index({ price: 1 });
productSchema.index({ averageRating: 1 });
productSchema.index({ createdAt: -1 });

productSchema.index({ slug: 1 }, { unique: true });
productSchema.index(
    { sku: 1 },
    { unique: true, partialFilterExpression: { sku: { $type: "string" } } }
);

const Product = mongoose.model("Product", productSchema);

export default Product;
