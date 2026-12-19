import Order from '../models/order.js'; 
import User from '../models/User.Model.js';
import Cart from '../models/cart.js';
import Wishlist from '../models/Wishlist.model.js';   



const getAdminDashboard = async (req, res, next) => {
  try {
    const now = new Date();


    const startOfCurrentMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const endOfLastMonth = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);

    const sevenDaysAgo = new Date(now);
    sevenDaysAgo.setDate(now.getDate() - 6); 
    sevenDaysAgo.setHours(0, 0, 0, 0);

    
    const [orderStats, totalCustomers] = await Promise.all([
      Order.aggregate([
        {
          $facet: {
       
            revenueStats: [
              { $match: { status: { $ne: 'cancelled' } } },
              {
                $group: {
                  _id: null,
                  totalRevenue: { $sum: '$totalPrice' },
                  currentMonthRevenue: {
                    $sum: {
                      $cond: [{ $gte: ['$createdAt', startOfCurrentMonth] }, '$totalPrice', 0],
                    },
                  },
                  lastMonthRevenue: {
                    $sum: {
                      $cond: [
                        {
                          $and: [
                            { $gte: ['$createdAt', startOfLastMonth] },
                            { $lte: ['$createdAt', endOfLastMonth] },
                          ],
                        },
                        '$totalPrice',
                        0,
                      ],
                    },
                  },
                },
              },
            ],

            
            ordersByStatus: [
              {
                $group: {
                  _id: '$status',
                  count: { $sum: 1 },
                },
              },
              {
                $project: {
                  _id: 0,
                  status: '$_id',
                  count: 1,
                },
              },
            ],

           
            topSellingProducts: [
              { $match: { status: { $ne: 'cancelled' } } },
              { $unwind: '$items' },
              {
                $group: {
                  _id: '$items.productId',
                  unitsSold: { $sum: '$items.quantity' },
                  revenue: {
                    $sum: { $multiply: ['$items.quantity', '$items.price'] },
                  },
                },
              },
              { $sort: { unitsSold: -1, revenue: -1 } },
              { $limit: 5 },
              {
                $lookup: {
                  from: 'products',
                  localField: '_id',
                  foreignField: '_id',
                  as: 'productDetails',
                },
              },
              { $unwind: { path: '$productDetails', preserveNullAndEmptyArrays: true } },
              {
                $project: {
                  _id: 0,
                  productId: '$_id',
                  name: { $ifNull: ['$productDetails.name', '$productDetails.title', 'Deleted Product'] },
                  image: { $arrayElemAt: ['$productDetails.images.url', 0] },
                  unitsSold: 1,
                  revenue: 1,
                },
              },
            ],

            
            last7DaysStats: [
              {
                $match: {
                  createdAt: { $gte: sevenDaysAgo },
                  status: { $ne: 'cancelled' },
                },
              },
              {
                $group: {
                  _id: {
                    $dateToString: { format: '%Y-%m-%d', date: '$createdAt' },
                  },
                  dailyRevenue: { $sum: '$totalPrice' },
                  orderCount: { $sum: 1 },
                },
              },
              { $sort: { _id: 1 } },
              {
                $project: {
                  _id: 0,
                  date: '$_id',
                  dailyRevenue: 1,
                  orderCount: 1,
                },
              },
            ],

            
            recentOrders: [
              { $sort: { createdAt: -1 } },
              { $limit: 5 },
              {
                $lookup: {
                  from: 'users',
                  localField: 'user',
                  foreignField: '_id',
                  as: 'customer',
                },
              },
              { $unwind: { path: '$customer', preserveNullAndEmptyArrays: true } },
              {
                $project: {
                  _id: 1,
                  totalPrice: 1,
                  status: 1,
                  createdAt: 1,
                  customer: {
                    _id: '$customer._id',
                    name: '$customer.username',
                    email: '$customer.email',
                  },
                },
              },
            ],
          },
        },
      ]),


      User.countDocuments({ role: 'customer' }),
    ]);

    const stats = orderStats[0];

    // 3. استخراج قيم الإيرادات وحساب نسبة النمو الشهري (Month-over-Month Growth)
    const revenueData = stats.revenueStats[0] || {
      totalRevenue: 0,
      currentMonthRevenue: 0,
      lastMonthRevenue: 0,
    };

    const { totalRevenue, currentMonthRevenue, lastMonthRevenue } = revenueData;

    let momGrowthPercentage = 0;
    if (lastMonthRevenue > 0) {
      momGrowthPercentage = Number(
        (((currentMonthRevenue - lastMonthRevenue) / lastMonthRevenue) * 100).toFixed(2)
      );
    } else if (currentMonthRevenue > 0) {
      momGrowthPercentage = 100;
    }


    const last7DaysMap = new Map(
      stats.last7DaysStats.map((item) => [item.date, item])
    );
    const formattedLast7Days = [];

    for (let i = 0; i < 7; i++) {
      const d = new Date(sevenDaysAgo);
      d.setDate(sevenDaysAgo.getDate() + i);
      const dateStr = d.toISOString().split('T')[0];

      formattedLast7Days.push(
        last7DaysMap.get(dateStr) || {
          date: dateStr,
          dailyRevenue: 0,
          orderCount: 0,
        }
      );
    }


    res.status(200).json({
      status: 'success',
      data: {
        revenue: {
          totalRevenue,
          currentMonthRevenue,
          lastMonthRevenue,
          monthOverMonthGrowth: `${momGrowthPercentage}%`,
          monthOverMonthGrowthValue: momGrowthPercentage,
        },
        ordersByStatus: stats.ordersByStatus,
        topSellingProducts: stats.topSellingProducts,
        last7Days: formattedLast7Days,
        recentOrders: stats.recentOrders,
        totalCustomers,
      },
    });
  } catch (error) {
    next(error);
  }
};

const getPagination = (query) => {
  const page = Math.max(parseInt(query.page) || 1, 1);
  const limit = Math.min(Math.max(parseInt(query.limit) || 10, 1), 50);
  return { page, limit };
};

// GET /api/admin/carts
// All active carts (carts that still have items), with the owner's info.
export const getAllCarts = async (req, res, next) => {
  try {
    const { page, limit } = getPagination(req.query);
    const filter = { "items.0": { $exists: true } };

    const [carts, total] = await Promise.all([
      Cart.find(filter)
        .populate("user", "username email phone")
        .sort({ _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      Cart.countDocuments(filter)
    ]);

    return res.status(200).json({
      success: true,
      total,
      page,
      pages: Math.ceil(total / limit),
      carts
    });
  } catch (error) {
    return next(error);
  }
};

// GET /api/admin/wishlists
export const getAllWishlists = async (req, res, next) => {
  try {
    const { page, limit } = getPagination(req.query);

    const [wishlists, total] = await Promise.all([
      Wishlist.find()
        .populate("user", "username email")
        .sort({ _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      Wishlist.countDocuments()
    ]);

    return res.status(200).json({
      success: true,
      total,
      page,
      pages: Math.ceil(total / limit),
      wishlists
    });
  } catch (error) {
    return next(error);
  }
};

// GET /api/admin/wishlists/stats
// Top 10 most wishlisted products.
export const getWishlistStats = async (req, res, next) => {
  try {
    const topProducts = await Wishlist.aggregate([
      { $unwind: "$products" },
      { $group: { _id: "$products", wishlistCount: { $sum: 1 } } },
      { $sort: { wishlistCount: -1 } },
      { $limit: 10 },
      {
        $lookup: {
          from: "products",
          localField: "_id",
          foreignField: "_id",
          as: "product"
        }
      },
      // Drops products that were deleted after being wishlisted.
      { $unwind: "$product" },
      {
        $project: {
          _id: 0,
          productId: "$_id",
          name: "$product.name",
          price: "$product.price",
          discountPrice: "$product.discountPrice",
          image: { $arrayElemAt: ["$product.images.url", 0] },
          wishlistCount: 1
        }
      },
      { $sort: { wishlistCount: -1 } }
    ]);

    return res.status(200).json({ success: true, topProducts });
  } catch (error) {
    return next(error);
  }
};

export default getAdminDashboard;