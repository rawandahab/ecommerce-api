import Order from '../models/order.js'; 
import User from '../models/User.Model.js';   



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
              { $unwind: '$orderItems' },
              {
                $group: {
                  _id: '$orderItems.product',
                  unitsSold: { $sum: '$orderItems.quantity' },
                  revenue: {
                    $sum: { $multiply: ['$orderItems.quantity', '$orderItems.price'] },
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
                  image: '$productDetails.imageCover',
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
                    name: '$customer.name',
                    email: '$customer.email',
                  },
                },
              },
            ],
          },
        },
      ]),


      User.countDocuments({ role: 'user' }),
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

export default getAdminDashboard;