import Anthropic from "@anthropic-ai/sdk";
import express from "express";
import { getRedisClient } from "@repo/redis";
import { encrypt } from "../utils/crypto";
import dotenv from "dotenv"

dotenv.config()

const LOGS_ENCRYPTION_PASSWORD = process.env.LOG_ENCRYPT_PASSWORD!;

const redisClient = await getRedisClient();



export function getAnthropicClient(apiKey: string): Anthropic {
    const client = new Anthropic({
        apiKey: apiKey
    });
    return client
}

export const sendMessage = async (client: Anthropic, text: string, file?: string) => {

    console.log('Req reached here :')

    let content: string | Array<Anthropic.ContentBlockParam> | null = null
    if (file) {
        content = [
            {
                type: "document",
                source: {
                    type: "base64",
                    media_type: "application/pdf",
                    data: file
                }
            },
            { type: "text", text: text }
        ]
    }
    else {
        content = text
    }
    console.log(content)
    const response = await client.messages.create({
        max_tokens: 2000,
        messages: [{
            role: "user",
            content: content
        }],
        model: "claude-sonnet-5-5",
    })

    return { response: response.content, outputTokens: response.usage.output_tokens }
}

export const streamMessages = async (client: Anthropic, text: string, teamId: string, orgId: string, res: express.Response, req: express.Request, file?: string) => {
    let content: string | Array<Anthropic.ContentBlockParam> | null = null
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders(); // Send headers immediate

    const controller = new AbortController();
    req.on('close', () => {
        controller.abort();
        res.end();
    });
    if (file) {
        content = [
            {
                type: "document",
                source: {
                    type: "base64",
                    media_type: "application/pdf",
                    data: file
                }
            },
            { type: "text", text: text }
        ]
    }
    else {
        content = text
    }
    const stream = client.messages.stream({
        max_tokens: 2000,
        messages: [{
            role: "user",
            content: content
        }],
        model: "claude-sonnet-5-5",
    })

    stream.on('text', async (textChunk) => {
        if (controller.signal.aborted) return
        res.write(JSON.stringify({ type: "text", data: textChunk }))
        // console.log(textChunk)
        await new Promise((r) => setTimeout(r, 300));
    })

    stream.on("error", async (error) => {
        res.write(JSON.stringify({ type: "error", error: error.message, name: error.name, cause: error.cause! }))
        res.end()
    })

    console.log(teamId)
    console.log(orgId)

    stream.on("finalMessage", async (message) => {
        // encrypt the message and write to redis queue => picked by the worker that writes to mongo
        const encrypted = await encrypt(JSON.stringify({ prompt: text, response: message.content.toString() }), LOGS_ENCRYPTION_PASSWORD, "SALT", 32);
        const payLoad = {
            teamId,
            organizationId: orgId,
            data: {
                outputTokens: `${message.usage.output_tokens}`,
                inputTokens: `${message.usage.input_tokens}`,
                encryptedResponse: encrypted.encryptedText,
                encryptedPrompt: text,
                timeStamps: new Date(),
            },
            metaData: {
                iv: JSON.stringify(encrypted.iv),
                authTage: JSON.stringify(encrypted.authTag),
                salt: encrypted.salt
            }

        }
        await redisClient.lPush("analytics", JSON.stringify(payLoad))

    })
    res.end()
}
