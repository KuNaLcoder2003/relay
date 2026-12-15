import express from "express"
import authRouter from "./auth.route";
import organizationRouter from "./organization.route";

const router = express.Router()

router.use('/auth', authRouter)
router.use('/organization', organizationRouter)
export default router;