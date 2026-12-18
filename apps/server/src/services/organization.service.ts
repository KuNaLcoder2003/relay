import prisma from "@repo/db"
import { encrypt } from "../utils/crypto"
// import { encrypt } from "../utils/crypto"


export const getOrganizatonDetails = async (orgId: string) => {
    try {
        const org = await prisma.organization.findUnique({
            where: {
                id: orgId
            },
            select: {
                id: true,
                organizationName: true,
                createdAt: true,
                teams: {
                    select: {
                        id: true,
                        teamName: true,
                    }
                }
            }
        })
        if (!org) return { org: null, message: "No organization found" }
        return { org }
    } catch (error: any) {
        console.log(error)
        return { org: null, message: error.message ?? "Something went wrong" }
    }
}

export const createProviderKey = async (orgId: string, password: string, encryptSalt: string, bytes: number, key: string, provider: "OPEN_AI" | "ANTHROPIC") => {
    try {
        const org = await prisma.organization.findUnique({
            where: {
                id: orgId
            }
        })
        if (!org) return { message: "Organization not found", key: null }
        const { encryptedText, iv, salt, authTag, error } = await encrypt(key, password, encryptSalt, bytes);
        if (!encryptedText || !iv || !salt || !authTag) return { key: null, message: error }
        const last4 = key.slice(-4, -1) + key[key.length - 1]
        const providerKey = await prisma.$transaction(async (tx) => {
            const key = await tx.providerKeys.create({
                data: {
                    organizationId: org.id,
                    encryptedKey: encryptedText,
                    iv: JSON.stringify(iv),
                    salt: salt,
                    authTag: JSON.stringify(authTag),
                    createdAt: new Date(),
                    last4: last4,
                    provider: provider,
                    updatedAt: new Date()
                },
                select: {
                    id: true,
                    encryptedKey: true,
                    last4: true,
                    provider: true
                }
            })
            return key
        }, { maxWait: 5000, timeout: 5000 })
        if (!providerKey) return { message: "Unable to create key", key: null }
        return { message: "Key Created , please verify the otp sent to you", key: { ...providerKey, maskedKey: `rk_************_${last4}` } }
    } catch (error) {
        console.log(error)
        return { message: "Something went wrong", key: null }
    }
}