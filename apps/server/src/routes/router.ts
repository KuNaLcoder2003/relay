import express from "express"
import authRouter from "./auth.route";
import organizationRouter from "./organization.route";
import teamRouter from "./team.route";

const router = express.Router()

router.use('/auth', authRouter)
router.use('/organization', organizationRouter)
router.use('/team', teamRouter)
export default router;