import nodemailer from "nodemailer";
import dotenv from "dotenv"
dotenv.config()
const transporter = nodemailer.createTransport({
    service: "gmail", // use STARTTLS (upgrade connection to TLS after connecting)
    auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
    },
});



export const sendEmail = async (to: string, subject: string, text: string, html: string) => {
    try {

        const info = await transporter.sendMail({
            from: process.env.SMTP_USER, // sender address
            to: to, // list of recipients
            subject: subject, // subject line
            text: text,// plain text body
            html: html, // HTML body
        });
        if (info.rejected) {
            return {
                status: false,
                message: info.rejectedErrors
            }
        }
        return {
            status: true,
            message: info.response
        }
    } catch (error) {
        console.log(error)
        return {
            status: false,
            message: "Something went wrong"
        }
    }
}
