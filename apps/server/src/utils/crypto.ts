import crypto from "node:crypto"
import { promisify } from "node:util";


const scryptAsync = promisify(crypto.scrypt)
const randomFillAsync = promisify(crypto.randomFill)
async function generateCipherKey(password: string, salt: string, bytes: number): Promise<Buffer> {
    return (await scryptAsync(password, salt, bytes)) as Buffer; //. this generates the cipher key
}

async function generateInitializationVector(): Promise<Uint8Array> {
    return (await randomFillAsync(new Uint8Array(12))) as Uint8Array
}

export async function encrypt(text: string, password: string, salt: string, bytes: number) {
    try {
        const cipherKey = await generateCipherKey(password, salt, bytes)
        const iv = await generateInitializationVector()
        if (!iv || !cipherKey) return { error: "Unable to add key", encryptedText: null, iv: null, salt: null, authTagg: null }
        const cipher = crypto.createCipheriv("aes-256-gcm", cipherKey, iv);
        let encrypted = cipher.update(text, "utf-8", "hex")
        encrypted += cipher.final("hex")
        const authTag = cipher.getAuthTag()
        return { encryptedText: encrypted, iv, authTag, salt }
    } catch (error) {
        console.log(error)
        return { error: error, encryptedText: null, iv: null, salt: null, authTag: null }
    }
}


export async function decrypt(encryptedText: string, iv: Uint8Array, salt: string, bytes: number, authTag: NonSharedBuffer, password: string): Promise<{ error: string | null, decrypted: string | null }> {
    try {
        const deCipherKey = await generateCipherKey(password, salt, 32)
        if (!deCipherKey) return { error: "Unable to decrypt key", decrypted: null }
        const deCipher = crypto.createDecipheriv("aes-256-gcm", deCipherKey, iv);
        deCipher.setAuthTag(authTag)
        const decrypted = Buffer.concat([
            deCipher.update(Buffer.from(encryptedText, 'hex')),
            deCipher.final(),
        ]);
        return { error: null, decrypted: decrypted.toString("utf-8") }
    } catch (error) {
        console.log(error)
        return { error: "Something went wrong", decrypted: null }
    }
}

export function generateRandomByte() {
    const randomBytes = crypto.randomBytes(32).toString("base64url")
    return randomBytes;
}

export function generateKey(prefix: string = 'relay_live_') {
    const secretPart = generateRandomByte() // generating the random secret key
    const rawKey = `${prefix}${secretPart}` // this is the raw key , for showing the user only once
    const keyHash = crypto.createHash("sha256").update(rawKey).digest("hex") // hashing the generated key , for storing in db
    const last4 = secretPart.slice(-4, -2) + secretPart[secretPart.length - 1] // last 4 chars of key
    return { rawKey, keyHash, last4, prefix }
}


