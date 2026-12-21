import express from "express"
import prisma from "@repo/db";
import crypto from "node:crypto"
export async function relayKeyMiddleWare(req: express.Request, res: express.Response, next: express.NextFunction) {
    try {
        const teamId = req.body.teamId as string;
        const relayKey = req.headers.relayauth as string;
        console.log(relayKey)
        if (!relayKey) {
            res.status(401).json({
                message: "Relay key expected",
                valid: false
            })
            return
        }
        // add regex on the key later
        if (!relayKey.includes("relay_test_")) {
            res.status(401).json({
                message: "Key format not supported",
                valid: false
            })
            return
        }
        // fetch the key 
        const relayTeamKey = await prisma.relayTeamKeys.findUnique({
            where: {
                teamId: teamId
            },
            select: {
                teamId: true,
                keyHash: true,
                last4: true,
                id: true
            }
        })
        if (!relayTeamKey) {
            res.status(404).json({
                message: "Key not found",
                valid: false
            })
            return
        }

        // convert the incoming key into a hash and then match

        const hash = crypto.createHash("sha-256").update(relayKey).digest("hex")
        if (hash !== relayTeamKey.keyHash) {
            res.status(401).json({
                message: "Key does not match",
                valid: false
            })
            return
        }
        req.keyId = relayTeamKey.id
        req.teamId = relayTeamKey.teamId
        next()
    } catch (error) {
        console.log(error)
        res.status(500).json({
            message: "Something went wrong",
            valid: false
        })
    }
}