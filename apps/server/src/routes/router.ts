import express from "express"
import authRouter from "./auth.route";
import organizationRouter from "./organization.route";
import teamRouter from "./team.route";
import chatsRouter from "./chat.route";

const router = express.Router()

router.use('/auth', authRouter)
router.use('/organization', organizationRouter)
router.use('/team', teamRouter)
router.use('/chat', chatsRouter)
export default router;