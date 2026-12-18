import Product from "../models/product.js";

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const SORT_OPTIONS = {
  price_asc: { price: 1 },
  price_desc: { price: -1 },
  rating: { averageRating: -1 },
  newest: { createdAt: -1 },
};

export const searchProducts = async (req, res, next) => {
  try {
    const { q, category, subcategory, brand, tags, minPrice, maxPrice, sort } = req.query;


    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit) || 10, 1), 50);

    const filter = { isActive: true };

    if (q) filter.$text = { $search: q };
    if (category) filter.category = category.trim().toLowerCase();
    if (subcategory) filter.subcategory = new RegExp(`^${escapeRegex(subcategory.trim())}$`, "i");
    if (brand) filter.brand = new RegExp(`^${escapeRegex(brand.trim())}$`, "i");
    if (tags) {
      filter.tags = { $in: tags.split(",").map((t) => t.trim()).filter(Boolean) };
    }

    if (minPrice || maxPrice) {
      filter.price = {};
      if (minPrice && !Number.isNaN(Number(minPrice))) filter.price.$gte = Number(minPrice);
      if (maxPrice && !Number.isNaN(Number(maxPrice))) filter.price.$lte = Number(maxPrice);
    }

    let query = Product.find(filter);

    if (q && !sort) {
    
      query = query
        .select({ score: { $meta: "textScore" } })
        .sort({ score: { $meta: "textScore" } });
    } else {
      query = query.sort(SORT_OPTIONS[sort] || SORT_OPTIONS.newest);
    }

    const [products, total] = await Promise.all([
      query.skip((page - 1) * limit).limit(limit),
      Product.countDocuments(filter),
    ]);

    res.status(200).json({
      total,
      page,
      pages: Math.ceil(total / limit),
      count: products.length,
      products,
    });
  } catch (err) {
    next(err);
  }
};