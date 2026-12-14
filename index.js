import express from 'express'
import dotenv from 'dotenv'
import adminUserRoutes from "./routes/admin.user.routes.js";
import {connect} from './DB/mongoose.js'
import authRoutes from './routes/auth.routes.js'
import { errorHandler } from './middleware/error-handler.js'
import userRoutes from "./routes/user.routes.js";

dotenv.config()

const app = express()


app.use(express.json())
app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/admin/users", adminUserRoutes);
app.use(errorHandler)

connect()

const port = process.env.PORT || 3000


app.listen(port, () => {
    console.log(`App is running on port : ${port}`)
})
