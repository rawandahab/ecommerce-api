import { describe, expect, it } from "@jest/globals";
import cartRoutes from "../routes/cart.routes.js";
import couponRoutes from "../routes/coupon.routes.js";

function route(path, router = cartRoutes) {
  return router.stack.find((layer) => layer.route?.path === path)?.route;
}

describe("coupon route protection", () => {
  it("requires authentication and admin authorization to create coupons", () => {
    const create = route("/", couponRoutes);

    expect(create?.methods.post).toBe(true);
    expect(create?.stack.map(({ name }) => name)).toEqual([
      "protect",
      "adminOnly",
      "validateCreateCoupon",
      "createCoupon"
    ]);
  });

  it("protects both coupon operations on the authenticated user's Cart", () => {
    const apply = route("/coupon");
    const remove = applyRoutes().find((entry) => entry.methods.delete);

    expect(apply?.stack.map(({ name }) => name)).toEqual([
      "protect",
      "validateApplyCoupon",
      "applyCoupon"
    ]);
    expect(remove?.stack.map(({ name }) => name)).toEqual(["protect", "removeCoupon"]);
  });
});

function applyRoutes() {
  return cartRoutes.stack.flatMap((layer) => layer.route ? [layer.route] : []);
}
