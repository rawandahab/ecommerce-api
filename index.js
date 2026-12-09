import express from 'express'
import dotenv from 'dotenv'
import {connect} from './DB/mongoose.js'
import authRoutes from './routes/auth.routes.js'
import { errorHandler } from './middleware/error-handler.js'

dotenv.config()

const app = express()


app.use(express.json())
app.use('/api/auth', authRoutes)
app.use(errorHandler)

connect()

app.use("/api/auth", authRoutes);

const port = process.env.PORT || 3000


app.listen(port, () => {
    console.log(`App is running on port : ${port}`)
})
