import dotenv from "dotenv"
import jwt from "jsonwebtoken"
import prisma from "@repo/db";
import bcrypt from "bcrypt"
import { sendEmail } from "../../lib/mail";
import crypto from "node:crypto"
dotenv.config();
const JWT_SECRET = process.env.JWT_SECRET as string;

export const teamInviteEmail = ({ teamName, teamId, orgName, ownerName, token }: TeamInvite) => {
  const url = `http://localhost:3000/api/v1/team/acceptInvite/${encodeURIComponent(teamId)}?t=${encodeURIComponent(token)}`;

  const team = escapeHtml(teamName);
  const org = escapeHtml(orgName);
  const owner = escapeHtml(ownerName);
  const id = escapeHtml(teamId);

  return {
    subject: `${ownerName} invited you to join ${teamName} on Relay`,

    text: `Hello,

${ownerName} has invited you to join the team ${teamName} at ${orgName}.

Team: ${teamName}
Team ID: ${teamId}
Organization: ${orgName}
Invited by: ${ownerName}

Accept the invitation:
${url}

If you weren't expecting this invitation, you can ignore this email.

-Team Relay`,

    html: `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Team invitation</title>
</head>
<body style="margin:0; padding:0; background-color:#ffffff;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff">
    <tr>
      <td align="center" style="padding:24px 12px;">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%; max-width:600px; font-family:Arial, Helvetica, sans-serif;">
          <tr>
            <td style="padding:0 5px 12px; font-size:20px; font-weight:bold; color:#000000;">
              Join ${team} on Relay
            </td>
          </tr>
          <tr>
            <td style="padding:0 5px 20px; font-size:14px; line-height:22px; color:#555555;">
              <strong>${owner}</strong> has invited you to join the team <strong>${team}</strong> at <strong>${org}</strong>.
            </td>
          </tr>
          <tr>
            <td style="padding:0 5px 24px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f5f5f5" style="background-color:#f5f5f5;">
                <tr>
                  <td style="padding:16px; font-size:14px; line-height:24px; color:#444444;">
                    <strong>Team:</strong> ${team}<br>
                    <strong>Team ID:</strong> ${id}<br>
                    <strong>Organization:</strong> ${org}<br>
                    <strong>Invited by:</strong> ${owner}
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td align="center" style="padding:0 5px 24px;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="center" bgcolor="#1f5fa8" style="background-color:#1f5fa8; border-radius:6px;">
                    <a href="${url}" style="display:inline-block; padding:14px 32px; font-size:15px; font-weight:bold; color:#ffffff; text-decoration:none;">Accept invitation</a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:0 5px 24px; font-size:12px; line-height:18px; color:#666666;">
              Button not working? Open this link:<br>
              <a href="${url}" style="color:#1f5fa8; word-break:break-all;">${url}</a>
            </td>
          </tr>
          <tr>
            <td style="padding:0 5px 24px; font-size:14px; line-height:22px; color:#666666;">
              If you weren't expecting this invitation, you can ignore this email.
              <br><br>
              -Team Relay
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
</html>`,
  };
};

export const createNewTeam = async (organizationId: string, teamName: string) => {
  try {
    const newTeam = await prisma.$transaction(async (tx) => {
      const team = await tx.teams.create({
        data: {
          organizationId: organizationId,
          teamName: teamName,
          verified: false
        }
      })
      return team;
    }, { maxWait: 5000, timeout: 10000 })
    if (!newTeam) return { team: null, message: "Unable to create team" }
    return { team: newTeam }
  } catch (error: any) {
    console.log(error)
    return {
      team: null,
      message: error.message || "Something went wrong"
    }
  }
}

const createInvite = async (teamId: string, email: string, organizationId: string) => {
  const token = crypto.randomBytes(32).toString("hex"); // goes in the email
  const tokenHash = crypto.createHash("sha256").update(token).digest("hex"); // goes in the DB
  return {
    data: await prisma.invitations.create({
      data: {
        teamId: teamId,
        email: email,
        expiresAt: new Date(Date.now() + 15 * 60 * 1000),
        organizationId: organizationId,
        tokenHash: tokenHash,
        role: "MEMBER"
      }
    }),
    token: token
  }
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

type TeamInvite = {
  teamName: string;
  teamId: string;
  orgName: string;
  ownerName: string;
  token: string;
};

export const sendBulkInvite = async (teamId: string, emails: string[], organizationId: string, teamName: string, ownerName: string, orgName: string) => {
  try {
    const result = await Promise.allSettled(emails.map(async (email) => {
      const res = await createInvite(teamId, email, organizationId)
      return res
    }))

    const prob = emails.map((email, index) => {
      if (result[index]?.status == "rejected") {
        return email
      }
    })
    const success = result.filter(inv => inv.status == "fulfilled").map((obj) => obj.value);
    // send email => put out email job on redis queue and then a mail service pics it up from there and sends the invite

    const res = await Promise.all(success.map(async (obj) => {
      const { subject, text, html } = teamInviteEmail({ teamName, teamId, orgName, ownerName, token: obj.token })
      return await sendEmail((obj.data).email, subject + teamName, text, html)
    }))
    return {
      sent: success,
      unsent: prob
    }
  } catch (error) {
    console.log(error)
  }
}

export const getTeamDetails = async (teamId: string) => {
  try {
    const team = await prisma.teams.findUnique({
      where: {
        id: teamId
      },
      select: {
        id: true,
        organizationId: true,
        teamName: true
      }
    })
    if (!team) return { team: null, message: "Team not found" }
    return { team }
  } catch (error) {
    console.log(error)
    return { team: null, message: "Something went wrong" }
  }
}

export const addRelayKeys = async (keyHash: string, preFix: string, last4: string, teamId: string, keyName: string) => {
  try {
    const response = await prisma.$transaction(async (tx) => {
      const key = await tx.relayTeamKeys.create({
        data: {
          teamId: teamId,
          keyHash: keyHash,
          prefix: preFix,
          last4: last4,
          createdAt: new Date(),
          name: keyName
        },
        select: {
          id: true,
          last4: true,
          prefix: true
        }
      })
      return key;
    }, { maxWait: 5000, timeout: 5000 })
    if (!response) return { key: null, _message: "Unable to generate key" }
    return { key: response, _message: "Key created, please save it. As the key will only be shown once" }
  } catch (error) {
    console.log(error)
    return { key: null, _message: "Something went wrong" }
  }
}

export const getRelayKey = async (keyId: string) => {
  try {
    const key = await prisma.relayTeamKeys.findUnique({
      where: {
        id: keyId
      }
    })
    if (!key) return { key, _message: "Key not found" }
    return { key, _message: "Key created, please save it. As the key will only be shown once" }
  } catch (error) {
    console.log(error)
    return { key: null, _message: "Something went wrong" }
  }
}

