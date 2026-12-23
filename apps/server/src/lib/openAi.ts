import OpenAI from "openai";
import type { ResponseInputItem } from "openai/resources/responses/responses.mjs";
import express, { response } from "express"
import { encrypt } from "../utils/crypto";
import { getRedisClient } from "@repo/redis";

import dotenv from "dotenv"

dotenv.config()

const LOGS_ENCRYPTION_PASSWORD = process.env.LOG_ENCRYPT_PASSWORD!;


const redisClient = await getRedisClient()

export async function getOpenAIClient(apiKey: string) {
    const openaiClient = new OpenAI({
        apiKey: apiKey
    })

    return openaiClient;
}


export async function streamOpenAIMessages(client: OpenAI, prompt: string, teamId: string, orgId: string, res: express.Response, req: express.Request, file?: string, fileType?: string, input_type?: ResponseInputItem) {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders(); // Send headers immediate


    const controller = new AbortController()

    req.on("close", () => {
        controller.abort()
        res.end()
    })
    const stream = client.responses.stream({
        model: "gpt-3.5-turbo-0125",
        input: [
            {
                role: "user",
                content: [
                    {
                        type: "input_text",
                        text: prompt,
                    }
                ]
            }
        ]
    })

    stream.on("response.output_text.delta", async (event) => {
        if (controller.signal.aborted) {
            res.end()
            return
        }
        const payload = JSON.stringify({
            type: "response",
            data: {
                content: event.delta,
                id: event.item_id,
            },
        });
        res.write(`data: ${payload}\n\n`);
    })

    stream.on("response.completed", async (ev) => {
        if (!res.writableEnded) {
            res.write(`data: ${JSON.stringify({ type: "done" })}\n\n`)
            res.end()
        }

        const encrypted = await encrypt(JSON.stringify({ prompt: prompt, response: ev.response.output_text }), LOGS_ENCRYPTION_PASSWORD, "SALT", 32)

        const payLoad = {
            teamId,
            organizationId: orgId,
            data: {
                inputTokens: ev.response.usage?.input_tokens,
                outputTokens: ev.response.usage?.output_tokens,
                encryptedResponse: encrypted.encryptedText,
                encryptedPrompt: prompt,
                timeStamps: new Date(),
                provider: "OPENAI"
            },
            metaData: {
                iv: JSON.stringify(encrypted.iv),
                authTage: JSON.stringify(encrypted.authTag),
                salt: encrypted.salt
            }

        }

        await redisClient.lPush("analytics", JSON.stringify(payLoad))
    })

    stream.on("error", (error) => {
        res.write(JSON.stringify({
            type: "error", data: {
                cause: error.cause,
                name: error.name,
                message: error.message
            }
        }))

        res.end()
    })

    res.end();
}