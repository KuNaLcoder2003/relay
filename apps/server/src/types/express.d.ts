import "express";

declare global {
    namespace Express {
        interface Request {
            userId?: string;
            sessionId?: string;
            role?: "OWNER" | "TEAM_MEMBER",
            email?: string,
            keyId?: string,
            teamId?: string
        }
    }
}
