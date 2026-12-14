import express from 'express'
import searchRoutes from "./routes/search.routes.js";
import dotenv from 'dotenv'
import {connect} from './DB/mongoose.js'
import authRoutes from './routes/auth.routes.js'
import { errorHandler } from './middleware/error-handler.js'
import userRoutes from "./routes/user.routes.js";
import uploadRoutes from "./routes/upload.routes.js";


dotenv.config()

const app = express()


app.use(express.json())
app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
 app.use("/api/upload", uploadRoutes); //the upload route must come before errorHandler. Express runs things top to bottom.
 app.use("/api/search", searchRoutes);
app.use(errorHandler)
//
connect()

const port = process.env.PORT || 3000


app.listen(port, () => {
    console.log(`App is running on port : ${port}`)
})
