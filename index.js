import express from 'express'
import dotenv from 'dotenv'
import {connect} from './DB/mongoose.js'

dotenv.config()

const app = express()

connect()

const port = process.env.PORT || 3000


app.listen(port, () => {
    console.log(`App is running on port : ${port}`)
})