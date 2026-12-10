import z from "zod"

const signupValidator = z.object({
    email: z.email(),
    password: z.string().min(8, "Too short").regex(/[a-z]/, "Must contain at least one lowercase letter")
        .regex(/[A-Z]/, "Must contain at least one uppercase letter")
        .regex(/[0-9]/, "Must contain at least one number")
        .regex(/[^a-zA-Z0-9]/, "Must contain at least one special character"),
    name: z.string(),
    mobileNumber: z.string().regex(/^[0-9]{10}$/, "Enter a valid mobile number")
})

const signinValidator = z.object({
    email: z.email(),
    password: z.string().min(8, "Too short").regex(/[a-z]/, "Must contain at least one lowercase letter")
        .regex(/[A-Z]/, "Must contain at least one uppercase letter")
        .regex(/[0-9]/, "Must contain at least one number")
        .regex(/[^a-zA-Z0-9]/, "Must contain at least one special character"),
})

type signinPayload = z.infer<typeof signinValidator>
type signupPayload = z.infer<typeof signupValidator>



export { type signupPayload, type signinPayload, signinValidator, signupValidator }