import express from "express"
import { relayKeyMiddleWare } from "../middlewares/relayKeyMiddleware"
import prisma from "@repo/db"
import { decrypt } from "../utils/crypto"
import { getAnthropicClient, sendMessage, streamMessages } from "../lib/anthropic"
import { upload } from "../utils/multer"
import dotenv from "dotenv"
dotenv.config()
const chatsRouter = express.Router()


const ORGANIZATION_KEY_PASS = process.env.ORGANIZATION_KEY_PASSWORD!



chatsRouter.post('/completions', upload.single("file"), relayKeyMiddleWare, async (req: express.Request, res: express.Response) => {
    try {
        const prompt = req.body.content as string
        const file = req.file as Express.Multer.File
        const base64File = file.buffer.toString("base64")
        if (!prompt) {
            res.status(400).json({
                message: "Bad request",
                vlaid: false
            })
            return
        }
        const keyId = req.keyId
        const teamId = req.teamId;
        if (!keyId || !teamId) {
            res.status(401).json({
                message: "Invalid request",
                valid: false
            })
            return
        }
        const org = await prisma.teams.findFirst({
            where: {
                id: teamId
            },
            select: {
                organizationId: true
            }
        })
        if (!org) {
            res.status(401).json({
                message: "Invalid request",
                valid: false
            })
            return
        }
        const orgKey = await prisma.providerKeys.findFirst({
            where: {
                organizationId: org.organizationId,
                provider: "ANTHROPIC",
            },
            select: {
                authTag: true,
                encryptedKey: true,
                iv: true,
                salt: true,
            }
        })

        if (!orgKey) {
            res.status(403).json({
                message: "Failed to get provider details",
                valid: false
            })
            return
        }

        const parsed_iv = JSON.parse(orgKey.iv) as Record<string, number>;
        const iv = Uint8Array.from(Object.values(parsed_iv));
        const salt = orgKey.salt
        const parsedAuthTag = JSON.parse(orgKey.authTag) as { type: "Buffer"; data: number[] };
        const authTag = Buffer.from(parsedAuthTag.data);

        const { decrypted, error } = await decrypt(orgKey.encryptedKey, iv, salt, 32, authTag, ORGANIZATION_KEY_PASS)
        if (!decrypted) {
            res.status(403).json({
                message: error,
                valid: false
            })
            return
        }
        const anthropicClient = getAnthropicClient(decrypted)
        await streamMessages(anthropicClient, prompt, teamId, org.organizationId, res, req, base64File)
    } catch (error) {
        console.log(error)
        res.status(500).json({
            message: "Something went wrong",
            valid: false
        })
    }
})


export default chatsRouter