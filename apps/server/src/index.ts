import dotenv from "dotenv"
import express from "express"
import cookieParser from "cookie-parser"
import cors from "cors"
import router from "./routes/router";

dotenv.config();
const PORT = process.env.PORT || 3000;
const app = express();


app.use(cors())
app.use(express.json())
app.use(cookieParser())

app.get('/health', (_, res: express.Response) => {
    res.status(200).json({
        message: "App is up",
        valid: true
    })
})

app.use('/api/v1', router)

app.listen(PORT, () => {
    console.log(`App started at port ${PORT}`)
})

