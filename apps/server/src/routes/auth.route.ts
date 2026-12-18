import express from "express"
import crypto from "crypto"
import bcrypt, { compareSync } from "bcrypt"
import jwt from "jsonwebtoken"
import dotenv from "dotenv"
import { signinValidator, signupValidator, type signinPayload, type signupPayload } from "@repo/types"
import { createNewUser, createUserSession, getUser, getUserById, revokeSession } from "../services/users/user.service";
import { signinRateLimiter, signupRateLimiter } from "../utils/rateLimits"
import { authMiddleware } from "../middlewares/authMiddleware"
import prisma from "@repo/db"

dotenv.config()

const authRouter = express.Router()
const JWT_SECRET = process.env.JWT_SECRET as string || "kunaldis092ue8012we"


authRouter.post('/signup', signupRateLimiter, async (req: express.Request, res: express.Response) => {
    try {
        const body = req.body.userDetails as signupPayload;
        const role = req.body.role as "OWNER" | "TEAM_MEMBER"
        const { success } = signupValidator.safeParse(body);
        if (!success) {
            res.status(402).json({
                message: "Insufficient details",
                valid: false
            })
            return
        }
        const hashedPassword = await bcrypt.hash(body.password, 10)
        body.password = hashedPassword;
        // create a user
        const response = await createNewUser(body, role)
        if (!response.user) {
            res.status(402).json({
                message: response.error,
                valid: false
            })
            return
        }

        // user is created and now login the user in => create refresh token and session
        const refreshToken = crypto.randomBytes(32).toString("hex");
        const hashedRefreshToken = await bcrypt.hash(refreshToken, 10);
        // now create session
        const session = await createUserSession(response.user.id, hashedRefreshToken)
        if (!session.session) {
            res.status(401).json({
                message: "Unable to login",
                valid: false
            })
            return
        }
        // create access token
        const accessToken = jwt.sign({ userId: response.user.id, sessionId: session.session.id, role: response.user.role, email: response.user.email }, JWT_SECRET, { expiresIn: 15 * 60 * 1000 });

        // set cookies

        res.cookie("access", accessToken, {
            httpOnly: true,
            secure: true,
            sameSite: "lax",
            path: '/',
            maxAge: 15 * 60 * 1000
        })

        res.cookie("refresh", refreshToken, {
            httpOnly: true,
            secure: true,
            sameSite: "lax",
            path: "/auth/refresh",
            maxAge: 14 * 24 * 60 * 60 * 1000
        })

        res.status(200).json({
            message: "Account created",
            valid: true
        })
    } catch (error: any) {
        console.log(error)
        res.status(500).json({
            message: error.message || "Something went wrong",
            valid: false
        })
    }
})

authRouter.post('/signin', signinRateLimiter, async (req: express.Request, res: express.Response) => {
    try {
        const body = req.body.userDetails as signinPayload;

        const verified = signinValidator.safeParse(body);
        if (!verified.success) {
            res.status(402).json({
                message: "Insufficient details",
                valid: false
            })
            return
        }
        // check if user exixts
        const response = await getUser(body.email)
        if (!response) {
            res.status(403).json({
                message: `Account with ${body.email} does not exists, Create an account`,
                valid: false
            })
            return
        }
        const passwordMatched = await bcrypt.compare(body.password, response.password)
        if (!passwordMatched) {
            res.status(401).json({
                message: "Incorrect password",
                valid: false
            })
            return
        }
        // create refresh token and session
        const refreshToken = crypto.randomBytes(32).toString("hex");
        const hashedRefreshToken = await bcrypt.hash(refreshToken, 10);
        // now create session
        const session = await createUserSession(response.id, hashedRefreshToken)
        if (!session.session) {
            res.status(401).json({
                message: "Unable to login",
                valid: false
            })
            return
        }

        console.log('GENERATED TOKEN : ', refreshToken)
        // create access token
        const accessToken = jwt.sign({ userId: response.id, sessionId: session.session.id, role: response.role, email: response.email }, JWT_SECRET, { expiresIn: 15 * 60 * 1000 });

        // set cookies

        res.cookie("access", accessToken, {
            httpOnly: true,
            secure: true,
            sameSite: "lax",
            path: '/',
            maxAge: 15 * 60 * 1000
        })

        res.cookie("refresh", refreshToken, {
            httpOnly: true,
            secure: true,
            sameSite: "lax",
            maxAge: 14 * 24 * 60 * 60 * 1000
        })

        res.status(200).json({
            message: "Logged In successfully",
            valid: true,
            accessToken: accessToken,
            refreshToken: refreshToken
        })
    } catch (error: any) {
        res.status(500).json({
            message: error.message || "Something went wrong",
            valid: false
        })
    }
})

authRouter.post('/logout', async (req: express.Request, res: express.Response) => {
    try {
        const userId = req.userId as string
        const sessionId = req.sessionId as string
        if (!userId || !sessionId) {
            res.status(401).json({
                message: "Invalid access",
                valid: false
            })
            return
        }
        // clear cookies
        res.clearCookie("access")
        res.clearCookie("refresh")
        // revoke the session
        const response = await revokeSession(userId, sessionId)
        if (!response.revoked) {
            res.status(403).json({
                message: "Session expired , please login again",
                valid: false
            })
            return
        }
        res.status(200).json({
            message: "Loggedout successfully",
            valid: true
        })
    } catch (error: any) {
        res.status(500).json({
            message: error.message || "Something went wrong",
            valid: false
        })
    }
})

authRouter.post('/refresh', async (req: express.Request, res: express.Response) => {
    try {
        // const userId = req.userId as string
        // const sessionId = req.sessionId as string;
        // if (!sessionId || !userId) {
        //     console.log('Here 1')
        //     res.status(401).json({
        //         message: "Invalid access",
        //         valid: false
        //     })
        //     return
        // }
        // first find the session by refresh token hash
        const refreshToken = req.cookies.refresh
        console.log(refreshToken)
        // return
        if (!refreshToken) {
            console.log('Here 2')
            res.status(401).json({
                message: "Invalid access",
                valid: false,
                redirect: '/login'
            })
            return
        }
        const tokenHash = await bcrypt.hash(refreshToken, 10)
        console.log(tokenHash)
        const sessionExists = await prisma.sessions.findFirst({
            where: {
                tokenHash: tokenHash
            }
        })

        if (!sessionExists) {
            console.log('HEIIII THE SESSION DOES NOT EXISTS')
            const session = await prisma.sessions.findFirst({
                where: {
                    previousTokenHash: tokenHash,
                }
            })
            if (session) {
                await prisma.sessions.update({
                    where: {
                        previousTokenHash: tokenHash,
                        userId: session.userId,
                        id: session.id
                    },
                    data: {
                        ...session,
                        revokedAT: new Date()
                    }
                })
            }
            // if no session found then => revoke the cookies and send user to login
            res.clearCookie("access")
            res.clearCookie("refresh")
            res.status(401).json({
                message: "Session expired",
                valid: false,
                redirect: '/login'
            })
            return
        }
        // generate a new token
        console.log('INCOMING TOKEN : ', refreshToken)
        const comapre = await bcrypt.compare(refreshToken, sessionExists.tokenHash)
        if (!comapre) {
            console.log('Hiiiii')
            res.clearCookie("access")
            res.clearCookie("refresh")
            res.status(401).json({
                message: "Session expired",
                valid: false,
                redirect: '/login'
            })
            return
        }
        const newRefreshToken = crypto.randomBytes(32).toString("hex");
        const hashedRefreshToken = await bcrypt.hash(newRefreshToken, 10);
        await prisma.$transaction(async (tx) => {
            await tx.sessions.update({
                where: {
                    userId: sessionExists.userId,
                    id: sessionExists.id
                },
                data: {
                    previousTokenHash: tokenHash,
                    tokenHash: hashedRefreshToken,
                    expiresAt: new Date(Date.now() + 4 * 24 * 60 * 60 * 1000)
                }
            })
        }, { maxWait: 10000, timeout: 5000 })
        const accessToken = jwt.sign({ userId: sessionExists.userId, sessionId: sessionExists.id, role: req.role!, email: req.email }, JWT_SECRET, { expiresIn: 15 * 60 * 1000 });
        res.cookie("access", accessToken, {
            httpOnly: true,
            secure: true,
            sameSite: "lax",
            path: '/',
            maxAge: 15 * 60 * 1000
        })

        res.cookie("refresh", newRefreshToken, {
            httpOnly: true,
            secure: true,
            sameSite: "lax",
            maxAge: 14 * 24 * 60 * 60 * 1000
        })

        res.status(200).json({
            message: "Refreshed",
            valid: true
        })
    } catch (error: any) {
        console.log(error)
        res.status(500).json({
            message: "Something went wrong",
            valid: false
        })
    }
})


authRouter.get('/me', authMiddleware, async (req: express.Request, res: express.Response) => {
    try {
        const userId = req.userId as string
        const sessionId = req.sessionId as string
        if (!userId || !sessionId) {
            res.clearCookie("access")
            res.clearCookie("refresh")
            res.status(401).json({
                message: "Invalid access",
                valid: false,
                redirect: '/login'
            })
            return
        }
        const sessionExists = await prisma.sessions.findFirst({
            where: {
                id: sessionId,
                userId: userId
            }
        })
        if (!sessionExists) {
            res.clearCookie("access")
            res.clearCookie("refresh")
            res.status(401).json({
                message: "Invalid access",
                valid: false,
                redirect: '/login'
            })
            return
        }
        if (sessionExists.expiresAt <= new Date()) {
            await prisma.sessions.update({
                where: {
                    id: sessionExists.id,
                    userId: sessionExists.userId
                },
                data: {
                    revokedAT: new Date()
                }
            })
            res.clearCookie("access")
            res.clearCookie("refresh")
            res.status(401).json({
                message: "Invalid access",
                valid: false,
                redirect: '/login'
            })
            return
        }
        if (sessionExists.revokedAT && sessionExists.revokedAT >= new Date()) {
            res.clearCookie("access")
            res.clearCookie("refresh")
            res.status(401).json({
                message: "Invalid access",
                valid: false,
                redirect: '/login'
            })
            return
        }

        const details = await getUserById(userId);

        if (!details) {
            res.status(404).json({
                message: "User not found",
                valid: false,
                redirect: '/signup'
            })
            return
        }

        res.status(200).json({
            user: details.user,
            organizations: details.orgs,
            teams: details.teams,
            valid: true,
        })
    } catch (error) {
        console.log(error)
        res.status(500).json({
            message: "Something went wrong",
            valid: false
        })
    }
})

export default authRouter;