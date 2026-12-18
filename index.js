import express from 'express'
import searchRoutes from "./routes/search.routes.js";
import dotenv from 'dotenv'
import adminUserRoutes from "./routes/admin.user.routes.js";
import {connect} from './DB/mongoose.js'
import authRoutes from './routes/auth.routes.js'
import { errorHandler } from './middlewares/error-handler.js'
import userRoutes from "./routes/user.routes.js";
import orderRoutes from "./routes/order.routes.js";
import couponRoutes from "./routes/coupon.routes.js";
import cartRoutes from "./routes/cart.routes.js";
import adminOrderRoutes from "./routes/admin.order.routes.js";
import cartRoutes from "./routes/cartRoutes.js";
import uploadRoutes from "./routes/upload.routes.js";
import adminRoutes from './routes/adminRoutes.js';
import productRoutes from "./routes/product.routes.js";

dotenv.config()

const app = express()

app.use(express.json())
app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/coupons", couponRoutes);
app.use("/api/cart", cartRoutes);
app.use("/api/admin/orders", adminOrderRoutes);
app.use("/api/admin/users", adminUserRoutes);
app.use("/api/upload", uploadRoutes); //the upload route must come before errorHandler. Express runs things top to bottom.
app.use("/api/search", searchRoutes);
app.use("/api/cart", cartRoutes);
app.use('/api/admin', adminRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/products", productRoutes);
app.use(errorHandler)


connect()

const port = process.env.PORT || 3000

app.listen(port, () => {
    console.log(`App is running on port : ${port}`)
})