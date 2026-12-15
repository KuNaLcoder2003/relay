import prisma from "@repo/db";
import express from "express"

export async function roleMiddleware(req: express.Request, res: express.Response, next: express.NextFunction) {
    try {
        const userId = req.userId as string;
        const orgId = req.params.organizationId as string
        if (!userId || !orgId) {
            console.log('Roleeeeeee')
            res.status(403).json({
                message: "Invalid request",
                valid: false
            })
            return
        }
        const org = await prisma.organizationMembers.findFirst({
            where: {
                userId: userId,
                organizationId: orgId
            }
        })
        if (!org) {
            res.status(404).json({
                message: "No such organization found",
                valid: false
            })
            return
        }
        if (org.role !== "OWNER") {
            req.role = "TEAM_MEMBER"
            res.status(401).json({
                message: "Access denied , this action can only be done by owner",
                valid: false
            })
            return
        }
        req.role = "OWNER"
        next()
    } catch (error) {
        console.log(error)
        res.status(500).json({
            message: "Something went wrong",
            valid: false
        })
    }
} 