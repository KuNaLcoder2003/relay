import dotenv from "dotenv"
import express from "express"
import jwt from "jsonwebtoken"
dotenv.config();
const JWT_SECRET = process.env.JWT_SECRET as string;


export async function authMiddleware(req: express.Request, res: express.Response, next: express.NextFunction) {
    try {
        const accessToken = req.cookies.access;
        if (!accessToken) {
            console.log('Here')
            res.status(401).json({
                message: "Invalid access",
                valid: false
            })
            return
        }

        const decoded = jwt.verify(accessToken, JWT_SECRET) as { userId: string, sessionId: string, role: "OWNER" | "TEAM_MEMBER", email: string }

        if (!decoded) {
            res.status(401).json({
                message: "Invalid access",
                valid: false
            })
            return
        }

        req.userId = decoded.userId
        req.sessionId = decoded.sessionId
        req.role = decoded.role
        req.email = decoded.email
        next()


    } catch (err: any) {
        console.log(err)
        if (err.name == "TokenExpiredError") {
            res.status(401).json({
                message: "Invalid access, token expired",
                valid: false,
                redirectUrl: '/auth/refresh'
            })

        } else if (err.name === 'JsonWebTokenError') {
            res.status(401).json({
                message: "Invalid access, invalid token",
                valid: false,
                redirectUrl: '/login'
            })

        } else {
            res.status(500).json({
                message: "Something went wrong",
                valid: false,
            })

        }
    }
}