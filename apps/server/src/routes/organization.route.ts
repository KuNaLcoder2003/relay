import express from "express"
import bcrypt from "bcrypt"
import dotenv from "dotenv"
import { getRedisClient } from "@repo/redis"
import { authMiddleware } from "../middlewares/authMiddleware"
import prisma from "@repo/db"
dotenv.config()
import { sendEmail } from "../lib/mail"
import { verifyOtp } from "../services/otpVerification"
import { roleMiddleware } from "../middlewares/roleMiddleware"
import { createNewTeam } from "../services/teams/team.service"
import { otpRateLimitter } from "../utils/rateLimits"
import { getOrganizatonDetails, createProviderKey } from "../services/organization.service"
import { decrypt } from "../utils/crypto"

const organizationRouter = express.Router()
const JWT_SECRET = process.env.JWT_SECRET as string || "kunaldis092ue8012we"
const ORGANIZATION_KEY_PASS = process.env.ORGANIZATION_KEY_PASSWORD!

const redisClient = await getRedisClient()



organizationRouter.post('/newOrgnaization', authMiddleware, async (req: express.Request, res: express.Response) => {
    const name = req.body.organizationName;
    try {
        const response = await prisma.$transaction(async (tx) => {
            const org = await tx.organization.create({
                data: {
                    onBoardingSteps: "SUBMITTED",
                    organizationName: name
                }
            })
            return org;
        }, { maxWait: 5000, timeout: 10000 })
        if (!response) {
            res.status(403).json({
                message: "Unable to create organizartion , please try again",
                valid: false
            })
            return;
        }

        const otp = Math.floor(100000 + Math.random() * 900000)

        const otpHash = await bcrypt.hash(otp.toString(), 10)

        await redisClient.set(`${response.id}`, otpHash, {
            EX: 1 * 60 * 1000
        })

        // send via email

        await sendEmail(req.email!, `Organization verficatrion OTP`, `Dear User,\n\n${otp} is your OTP to verify your organization ${name} This OTP will be valid for 1 minute.\n\nIf you didn't request this, you can ignore this email.\n\n-Team Relay\nwww.relay.com`, `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${name} Organization verification OTP</title>
</head>
<body style="margin:0; padding:0; background-color:#ffffff;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff">
    <tr>
      <td align="center" style="padding:24px 12px;">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%; max-width:600px; font-family:Arial, Helvetica, sans-serif;">
          <tr>
            <td style="padding:0 5px 6px; font-size:16px; font-weight:bold; color:#000000;">
              Dear User,
            </td>
          </tr>
          <tr>
            <td style="padding:0 5px 24px; font-size:14px; line-height:22px; color:#666666;">
              <strong style="color:#444444;">${otp}</strong> is your OTP to verify your organization ${name} This OTP will be valid for 10 minutes.
              <br><br>
              If you didn't request this, you can ignore this email.
            </td>
          </tr>
          <tr>
            <td style="padding:0 5px 24px; font-size:14px; color:#666666;">
              -Team Relay
            </td>
          </tr>
          <tr>
            <td align="center" bgcolor="#e8e4df" style="padding:18px; background-color:#e8e4df;">
              <a href="https://www.relay.com" style="font-size:12px; font-weight:bold; color:#000000; text-decoration:none;">https://www.relay.com</a>
            </td>
          </tr>
          <tr>
            <td height="10" bgcolor="#f8d548" style="height:10px; font-size:0; line-height:0; background-color:#f8d548; background-image:linear-gradient(to right, #90c2f9, #f8d548);">&nbsp;</td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`)
        res.status(200).json({
            message: "An OTP is sent to your registered email id , please enter it to verify your organization",
            valid: true,
            organizationId: response.id
        })
    } catch (error) {
        console.log(error)
        res.status(500).json({
            message: "Something went wrong",
            valid: false
        })
    }
})

organizationRouter.post('/otp/verify/:organizationId', authMiddleware, otpRateLimitter, async (req: express.Request, res: express.Response) => {
    try {
        const organizationId = req.params.organizationId as string;
        await verifyOtp(req, res, organizationId);
        const userId = req.userId as string;
        await prisma.$transaction(async (tx) => {
            await tx.organization.update({
                where: {
                    id: organizationId
                },
                data: {
                    onBoardingSteps: "COMPLETED"
                }
            })
            await tx.organizationMembers.create({
                data: {
                    userId: userId,
                    organizationId: organizationId,
                    role: "OWNER",
                }
            })
        }, { maxWait: 5000, timeout: 10000 })
        // put mail to a queue
        res.status(200).json({
            message: "Orgnaization created",
            valid: true,
            organizationId: organizationId
        })
    } catch (error) {
        console.log(error)
        res.status(500).json({
            message: "Something went wrong",
            valid: false
        })
    }
})

organizationRouter.post('/createTeam/:organizationId', authMiddleware, roleMiddleware, async (req: express.Request, res: express.Response) => {
    try {
        const orgId = req.params.organizationId as string
        const teamName = req.body.teamName as string;
        if (!orgId) {
            res.status(400).json({
                message: "OrganizationId missing",
                valid: false
            })
            return
        }
        const org = await prisma.organization.findUnique({
            where: {
                id: orgId
            }
        })
        if (!org) {
            res.status(404).json({
                message: "No organization found",
                valid: false
            })
            return
        }
        if (!teamName) {
            res.status(400).json({
                message: "Team name is required",
                valid: false
            })
            return
        }
        const response = await createNewTeam(orgId, teamName)
        if (!response.team) {
            console.log('Here')
            res.status(403).json({
                message: response.message,
                valid: false
            })
            return
        }
        // generate otp and send to mail => use a redis queue for the same but for now send directly to mail service
        const otp = Math.floor(100000 + Math.random() * 900000)
        const hashedOtp = await bcrypt.hash(otp.toString(), 10)
        await redisClient.set(`${response.team.id}`, hashedOtp, {
            EX: 1 * 60 * 1000
        });
        await sendEmail(req.email!, `Organization verficatrion OTP`, `Dear User,\n\n${otp} is your OTP to verify your Team -  ${teamName} This OTP will be valid for 1 minute.\n\nIf you didn't request this, you can ignore this email.\n\n-Team Relay\nwww.relay.com`, `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${teamName} Organization verification OTP</title>
</head>
<body style="margin:0; padding:0; background-color:#ffffff;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff">
    <tr>
      <td align="center" style="padding:24px 12px;">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%; max-width:600px; font-family:Arial, Helvetica, sans-serif;">
          <tr>
            <td style="padding:0 5px 6px; font-size:16px; font-weight:bold; color:#000000;">
              Dear User,
            </td>
          </tr>
          <tr>
            <td style="padding:0 5px 24px; font-size:14px; line-height:22px; color:#666666;">
              <strong style="color:#444444;">${otp}</strong> is your OTP to verify your Team -  ${teamName} This OTP will be valid for 1 minutes.
              <br><br>
              If you didn't request this, you can ignore this email.
            </td>
          </tr>
          <tr>
            <td style="padding:0 5px 24px; font-size:14px; color:#666666;">
              -Team Relay
            </td>
          </tr>
          <tr>
            <td align="center" bgcolor="#e8e4df" style="padding:18px; background-color:#e8e4df;">
              <a href="https://www.relay.com" style="font-size:12px; font-weight:bold; color:#000000; text-decoration:none;">https://www.relay.com</a>
            </td>
          </tr>
          <tr>
            <td height="10" bgcolor="#f8d548" style="height:10px; font-size:0; line-height:0; background-color:#f8d548; background-image:linear-gradient(to right, #90c2f9, #f8d548);">&nbsp;</td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`)
        res.status(200).json({
            message: "An otp has been sent to your email , please enter it to verify your identity to add team",
            valid: true
        })
    } catch (error) {
        console.log(error)
        res.status(500).json({
            message: "Something went wrong",
            valid: false
        })
    }
})

organizationRouter.post('/otp/verify/team/:teamId', authMiddleware, otpRateLimitter, async (req: express.Request, res: express.Response) => {
    try {
        const teamId = req.params.teamId as string;
        await verifyOtp(req, res, teamId);
        await prisma.$transaction(async (tx) => {
            await tx.teams.update({
                where: {
                    id: teamId
                },
                data: {
                    verified: true
                }
            })
        }, { maxWait: 5000, timeout: 10000 })
        // put mail to a queue
        res.status(200).json({
            message: "Team created",
            valid: true,
            teamId: teamId
        })
    } catch (error) {
        console.log(error)
        res.status(500).json({
            message: "Something went wrong",
            valid: false
        })
    }
})

organizationRouter.post('/createInviteLink/:organizationId', authMiddleware, roleMiddleware, async (req: express.Request, res: express.Response) => {
    try {
        const inviteEmails = req.body.emails as string[]
        if (!inviteEmails || inviteEmails.length == 0) {
            res.status(400).json({
                message: "Please provide at least one email",
                valid: false
            })
            return
        }
    } catch (error) {

    }
})

organizationRouter.get('/:organizationId', authMiddleware, roleMiddleware, async (req: express.Request, res: express.Response) => {
    try {
        const orgId = req.params.organizationId as string;
        if (!orgId) {
            res.status(400).json({
                message: "Invalid request",
                valid: false
            })
            return
        }
        const { org, message } = await getOrganizatonDetails(orgId)
        if (!org) {
            res.status(403).json({
                message: message,
                valid: false
            })
            return
        }
        res.status(200).json({
            org,
            valid: true
        })
    } catch (error) {
        console.log(error)
        res.status(500).json({
            message: "Something went wrong",
            valid: false
        })
    }
})

organizationRouter.post('/addProviderKey/:organizationId', authMiddleware, roleMiddleware, async (req: express.Request, res: express.Response) => {
    try {
        // get the orgId first
        // get the user entered key
        const orgId = req.params.organizationId as string;
        if (!orgId) {
            res.status(400).json({
                message: "Bad request",
                valid: false
            })
            return
        }
        const userkey = req.body.key; // make sure to add type checks in compliance with the provider format
        const provider = req.body.provider as "ANTHROPIC" || "OPEN_AI"
        if (!userkey) {
            res.status(400).json({
                message: "Bad request",
                valid: false
            })
            return
        }
        const response = await createProviderKey(orgId, ORGANIZATION_KEY_PASS, "SALTT", 32, userkey, provider)
        if (!response.key) {
            res.status(403).json({
                message: response.message ?? "Something went wrong",
                valid: false
            })
            return
        }
        // generate otp and send to user's mail for verification
        const otp = Math.floor(100000 + Math.random() * 900000)

        const otpHash = await bcrypt.hash(otp.toString(), 10)

        await redisClient.set(`PROVIDER_KEY_${orgId}_${provider}`, otpHash, {
            EX: 2 * 60 * 1000
        })
        await sendEmail(req.email!, `Organization verficatrion OTP`, `Dear User,\n\n${otp} is your OTP to verify your organization key for the provider ${provider} .  This OTP will be valid for 1 minute.\n\nIf you didn't request this, you can ignore this email.\n\n-Team Relay\nwww.relay.com`, `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${provider} key verification OTP for organization</title>
</head>
<body style="margin:0; padding:0; background-color:#ffffff;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff">
    <tr>
      <td align="center" style="padding:24px 12px;">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%; max-width:600px; font-family:Arial, Helvetica, sans-serif;">
          <tr>
            <td style="padding:0 5px 6px; font-size:16px; font-weight:bold; color:#000000;">
              Dear User,
            </td>
          </tr>
          <tr>
            <td style="padding:0 5px 24px; font-size:14px; line-height:22px; color:#666666;">
              <strong style="color:#444444;">${otp}</strong> is your OTP to verify your organization key verification for provider ${provider} This OTP will be valid for 10 minutes.
              <br><br>
              If you didn't request this, you can ignore this email.
            </td>
          </tr>
          <tr>
            <td style="padding:0 5px 24px; font-size:14px; color:#666666;">
              -Team Relay
            </td>
          </tr>
          <tr>
            <td align="center" bgcolor="#e8e4df" style="padding:18px; background-color:#e8e4df;">
              <a href="https://www.relay.com" style="font-size:12px; font-weight:bold; color:#000000; text-decoration:none;">https://www.relay.com</a>
            </td>
          </tr>
          <tr>
            <td height="10" bgcolor="#f8d548" style="height:10px; font-size:0; line-height:0; background-color:#f8d548; background-image:linear-gradient(to right, #90c2f9, #f8d548);">&nbsp;</td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
            </html>`)
        res.status(200).json({
            message: response.message,
            valid: true,
            orgId: orgId,
            provider: provider,
        })
    } catch (error) {
        console.log(error)
        res.status(500).json({
            message: "Something went wrong",
            valid: false
        })
    }
})

organizationRouter.get("/providerKey/:organizationId", authMiddleware, roleMiddleware, async (req: express.Request, res: express.Response) => {

    // this is just for testing , to be removed from code during production
    try {
        const orgId = req.params.organizationId as string;
        const provider = req.body.provider as "ANTHROPIC" | "OPEN_AI"
        if (!orgId || !provider) {
            res.status(400).json({
                message: "Bad request",
                valid: false
            })
            return
        }
        const providerKey = await prisma.providerKeys.findFirst({
            where: {
                organizationId: orgId,
                provider: provider
            }
        })
        if (!providerKey) {
            res.status(404).json({
                message: "No keys stored",
                valid: false
            })
            return
        }
        const parsed_iv = JSON.parse(providerKey.iv) as Record<string, number>;
        const iv = Uint8Array.from(Object.values(parsed_iv));
        const salt = providerKey.salt
        const parsedAuthTag = JSON.parse(providerKey.authTag) as { type: "Buffer"; data: number[] };
        const authTag = Buffer.from(parsedAuthTag.data);
        const encryptedKey = providerKey.encryptedKey;
        const response = await decrypt(encryptedKey, iv, salt, 32, authTag, ORGANIZATION_KEY_PASS)
        if (!response.decrypted) {
            res.status(403).json({
                message: response.error,
                valid: false
            })
            return
        }
        res.status(200).json({
            decryptedText: response.decrypted,
            valid: true
        })
    } catch (error) {
        console.log(error)
        res.status(500).json({
            message: "Something went wrong",
            valid: false
        })
    }
})



export default organizationRouter


