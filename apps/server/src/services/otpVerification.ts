

import express from "express"
import { getRedisClient } from "@repo/redis";
import bcrypt from "bcrypt"

const redisClient = await getRedisClient()

export const verifyOtp = async (req: express.Request, res: express.Response) => {
    const otp = req.query.otp as string
    const organizationId = req.params.organizationId as string;
    if (!organizationId) {
        res.status(402).json({
            message: "Invalid request",
            valid: false
        })
        return
    }
    if (!otp || otp.length !== 6) {
        res.status(402).json({
            message: "Invalid otp",
            valid: false
        })
        return
    }
    const redisKey = await redisClient.get(organizationId)
    if (!redisKey) {
        res.status(402).json({
            message: "OTP has expired",
            valid: false
        })
        return
    }
    const matched = await bcrypt.compare(otp, redisKey)
    if (!matched) {
        res.status(402).json({
            message: "Invalid otp",
            valid: false
        })
        return
    }
    await redisClient.del(organizationId)
}