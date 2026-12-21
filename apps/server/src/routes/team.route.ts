import express from "express"
import { authMiddleware } from "../middlewares/authMiddleware"
import prisma from "@repo/db"
import { roleMiddleware } from "../middlewares/roleMiddleware"
import { addRelayKeys, getRelayKey, getTeamDetails, sendBulkInvite } from "../services/teams/team.service"
import crypto from "node:crypto"
import { generateKey } from "../utils/crypto"
import { relayKeyMiddleWare } from "../middlewares/relayKeyMiddleware"



const acceptInvitePage = (nonce: string) => `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Team invitation | Relay</title>
  <style nonce="${nonce}">
    body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; background: #f5f5f5; font-family: Arial, Helvetica, sans-serif; }
    main { width: 100%; max-width: 420px; margin: 16px; padding: 32px; box-sizing: border-box; background: #fff; border-radius: 8px; text-align: center; }
    h1 { margin: 0 0 12px; font-size: 22px; color: #111; }
    p { margin: 0; font-size: 15px; line-height: 22px; color: #555; }
    button { margin-top: 24px; padding: 12px 28px; border: 0; border-radius: 6px; background: #1f5fa8; color: #fff; font-size: 15px; font-weight: bold; cursor: pointer; }
    [hidden] { display: none; }
  </style>
</head>
<body>
  <main aria-live="polite">
    <h1 id="title">Joining team...</h1>
    <p id="message">Please wait while we accept your invitation.</p>
    <button id="retry" type="button" hidden>Try again</button>
  </main>

  <script nonce="${nonce}">
    const title = document.getElementById("title");
    const message = document.getElementById("message");
    const retry = document.getElementById("retry");

    function show(heading, text, canRetry) {
      title.textContent = heading;
      message.textContent = text;
      retry.hidden = !canRetry;
    }

    async function acceptInvite() {
      const token = new URLSearchParams(location.search).get("t");
      if (!token) {
        show("Invalid link", "This invitation link is incomplete.", false);
        return;
      }

      show("Joining team...", "Please wait while we accept your invitation.", false);

      try {
        // Same path as this page, but POST
        const res = await fetch(location.pathname, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({ token }),
        });
        const data = await res.json().catch(() => ({}));

        if (res.ok) {
          show("You're in!", data.message || "You have joined the team.", false);
        } else if (res.status === 401) {
          show("Please log in", "Log in to Relay, then try again.", true);
        } else {
          show("Couldn't join the team", data.message || "This invitation is invalid or has expired.", res.status >= 500);
        }
      } catch {
        show("Connection problem", "Check your internet connection and try again.", true);
      }
    }

    retry.addEventListener("click", acceptInvite);
    acceptInvite(); // runs on page load
  </script>
</body>
</html>`;

export const showConfirmPage = (_req: express.Request, res: express.Response) => {
    const nonce = crypto.randomBytes(16).toString("base64");

    res.set({
        "Content-Security-Policy": `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'`,
        "Referrer-Policy": "no-referrer",
        "Cache-Control": "no-store",
    });

    res.type("html").send(acceptInvitePage(nonce));
};

const teamRouter = express.Router();

teamRouter.post('/createInviteLink/:organizationId/:teamId', authMiddleware, roleMiddleware, async (req: express.Request, res: express.Response) => {
    try {
        const inviteEmails = req.body.emails as string[]
        const userId = req.userId as string;
        const user = await prisma.users.findUnique({
            where: {
                id: userId
            }
        })

        if (!user) {
            return
        }
        const team = await prisma.teams.findUnique({
            where: {
                id: req.params.teamId as string
            },
            select: {
                id: true,
                teamName: true,
                organization: {
                    select: {
                        organizationName: true,
                        id: true
                    }
                },
                organizationId: true
            }
        })
        if (!team) {
            return
        }
        if (!inviteEmails || inviteEmails.length == 0) {
            res.status(400).json({
                message: "Please provide at least one email",
                valid: false
            })
            return
        }
        const c = await sendBulkInvite(team.id, inviteEmails, team.organization.id, team.teamName, user.name, team.organization.organizationName)
        res.status(200).json({
            details: c,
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
teamRouter.post('/acceptInvite/:teamId', async (req: express.Request, res: express.Response) => {
    try {
        const { teamId } = req.params;
        const { token } = req.body;
        if (typeof token !== "string") {
            return res.status(400).json({ message: "Invalid invitation" });
        }
        const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
        // console.log(tokenHash)
        const invite = await prisma.invitations.findUnique({
            where: {
                tokenHash: tokenHash,
                teamId: teamId as string,
            }
        })
        console.log(invite)
        if (!invite || invite.expiresAt <= new Date()) {
            console.log("Hereeeeeeee at the invite clause")
            res.status(403).json({
                message: "Invite expired",
                valid: false
            })
            return
        }
        if (invite.acceptedAt) {
            res.status(403).json({
                message: "Invite already accepted",
                valid: false
            })
            return
        }
        const user = await prisma.users.findFirst({
            where: {
                email: invite.email
            }
        })
        console.log(user)
        if (!user) {
            res.status(400).json({
                message: "Create an account first",
                valid: false
            })
            return
        }
        await prisma.$transaction(async (tx) => {
            await tx.invitations.update({
                where: {
                    id: invite.id
                },
                data: {
                    acceptedAt: new Date()
                }
            })
            const og = await tx.organizationMembers.create({
                data: {
                    organizationId: invite.organizationId,
                    role: "MEMBER",
                    userId: user.id
                }
            })
            await tx.teamMembers.create({
                data: {
                    teamId: teamId as string,
                    organizationId: invite.organizationId,
                    memberId: og.id,
                }
            })
        }, { maxWait: 5000, timeout: 5000 })
        res.status(200).json({
            message: "You're now a part of the team",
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
teamRouter.post('/generateRealayKey/:teamId/:organizationId', authMiddleware, roleMiddleware, async (req: express.Request, res: express.Response) => {
    try {
        const teamId = req.params.teamId as string;
        const keyName = req.body.keyName as string;
        if (!teamId) {
            res.status(400).json({
                message: "Bad request",
                valid: false
            })
            return
        }
        const { team, message } = await getTeamDetails(teamId)
        if (!team) {
            res.status(403).json({
                message: message,
                valid: false
            })
            return
        }
        const { id, organizationId, teamName } = team;
        // generate a key , and hash it and then save it in db
        const { rawKey, keyHash, last4, prefix } = generateKey("relay_test_");

        const { key, _message } = await addRelayKeys(keyHash, prefix, last4, id, keyName)

        if (!key) {
            res.status(403).json({
                message: _message,
                valid: false
            })
            return
        }
        res.status(200).json({
            message: _message,
            valid: true,
            last4,
            rawKey,
            prefix
        })

    } catch (error) {
        console.log(error)
        res.status(500).json({
            message: "Something went wrong",
            valid: false
        })
    }
})
teamRouter.get('/acceptInvite/:teamId', showConfirmPage)

teamRouter.post('/relayKey/:teamId', authMiddleware, relayKeyMiddleWare, async (req: express.Request, res: express.Response) => {
    try {
        const keyId = req.keyId as string
        if (!keyId) {
            res.status(401).json({
                message: "Key id missing",
                valid: false
            })
            return
        }
        const key = await getRelayKey(keyId)
        res.status(200).json({
            key,
            valid: true
        })

    } catch (error) {
        console.log(error)
        res.status(500).json({
            message: "Something went wrong"
        })
    }
})


export default teamRouter;