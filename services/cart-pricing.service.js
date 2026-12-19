import Product from "../models/product.js";
import { HttpError } from "../utils/http-error.js";
import { hasAtMostTwoDecimalPlaces } from "../utils/money.js";
import { roundMoney } from "../utils/discount.js";

export function createCartPricingService({ ProductModel = Product } = {}) {
  return async function getCurrentCartPricing(cartItems, { session, checkStock = false } = {}) {
    const items = [];
    let subtotal = 0;

    for (const cartItem of cartItems) {
      let query = ProductModel.findOne({ _id: cartItem.product, isActive: true });
      if (session) query = query.session(session);
      const product = await query;

      if (!product) throw new HttpError(404, "Product not found or inactive");
      if (checkStock && product.stock < cartItem.quantity) {
        throw new HttpError(409, `Not enough stock for ${product.name}`);
      }

      const price = product.discountPrice > 0 ? product.discountPrice : product.price;
      if (!hasAtMostTwoDecimalPlaces(price)) {
        throw new HttpError(400, "Product price must have no more than two decimal places");
      }

      const image = product.images?.[0]?.url;
      if (!image) throw new HttpError(400, `Product ${product.name} has no image`);

      items.push({
        productId: product._id,
        title: product.name,
        image,
        price,
        quantity: cartItem.quantity
      });
      subtotal += price * cartItem.quantity;
    }

    return { items, subtotal: roundMoney(subtotal) };
  };
}

export const getCurrentCartPricing = createCartPricingService();
