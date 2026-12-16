# Coupon code index deployment

The Coupon schema declares the case-insensitive unique index `coupon_code_unique_ci` on `code`. Before enabling coupon writes in an existing environment, inspect the current indexes with `mongosh`:

```javascript
db.coupons.getIndexes()
```

Check for duplicate normalized codes before creating the unique index:

```javascript
db.coupons.aggregate([
  { $match: { code: { $type: "string" } } },
  { $project: { normalizedCode: { $toUpper: { $trim: { input: "$code" } } } } },
  { $group: { _id: "$normalizedCode", count: { $sum: 1 }, ids: { $push: "$_id" } } },
  { $match: { count: { $gt: 1 } } }
])
```

If duplicates exist, pause coupon writes and review each group. Choose the canonical Coupon, update any Cart `couponId` references to it, and only then remove or reconcile duplicate Coupon documents. Do not automatically delete duplicates because that can orphan a Cart's coupon reference.

After resolving duplicates, run `npm run ensure:coupon-index` in an environment with the intended `MONGO_URI`. The script disables Mongoose automatic index creation for its connection and creates the named unique index explicitly. It fails if MongoDB rejects the index, including when duplicates remain. It does not change application data.
