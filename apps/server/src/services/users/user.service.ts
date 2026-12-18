import prisma from "@repo/db";
import type { signupPayload } from "@repo/types";
import dotenv from "dotenv"
dotenv.config()

const JWT_SECRET = process.env.JWT_SECRET as string || "kunaldis092ue8012we"

export const createNewUser = async (userDetails: signupPayload, role: "OWNER" | "TEAM_MEMBER") => {
    try {
        const newUser = await prisma.users.create({
            data: {
                ...userDetails,
                role: role
            }
        })
        if (!newUser) return { user: null, error: "Unable to create user" };
        return { user: newUser, error: null }
    } catch (error) {
        console.log(error)
        return { error: error, user: null }
    }
}

export const createUserSession = async (userId: string, hashedRefreshToken: string) => {
    try {
        const newSession = await prisma.sessions.create({
            data: {
                tokenHash: hashedRefreshToken,
                userId: userId,
                expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
                createdAt: new Date()
            }
        })
        if (!newSession) return { session: null, error: 'Unable to create session' }
        return { session: newSession, error: null }
    } catch (error) {
        return { error: error, session: null }
    }
}

export const getUser = async (email: string) => {
    try {
        const user = await prisma.users.findUnique({
            where: {
                email: email
            },
        })
        if (!user) return null;
        return user
    } catch (error) {
        return null
    }
}


export const getUserById = async (userId: string) => {
    try {
        const user = await prisma.users.findUnique({
            where: {
                id: userId
            },
            select: {
                email: true,
                name: true,
                mobileNumber: true,
                id: true
            }
        })

        if (!user) return null;
        const orgs = await prisma.organizationMembers.findMany({
            where: {
                userId: user.id
            }
        })

        const teams = await prisma.teamMembers.findMany({
            where: {
                memberId: user.id,
                organizationId: {
                    in: orgs.map(o => o.organizationId)
                }
            },
            select: {
                team: {
                    select: {
                        id: true,
                        teamName: true
                    }
                }
            }
        })
        return { user, orgs, teams }
    } catch (error) {
        return null
    }
}

export const revokeSession = async (userId: string, sessionId: string) => {
    try {
        const deletedSession = await prisma.sessions.update({
            where: {
                userId: userId,
                id: sessionId
            },
            data: {
                revokedAT: new Date(),
            }
        })
        if (!deletedSession) return { revoked: false, message: "Session not revoked" }
        return { revoked: true, message: "Session not revoked" }
    } catch (error: any) {
        return { revoked: false, message: error.message }
    }
}