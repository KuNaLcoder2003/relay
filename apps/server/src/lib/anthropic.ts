import Anthropic from "@anthropic-ai/sdk";
import type { Base64PDFSource } from "@anthropic-ai/sdk/resources";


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
