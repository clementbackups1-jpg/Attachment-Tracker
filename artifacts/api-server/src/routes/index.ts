import { Router, type IRouter } from "express";
import healthRouter from "./health";
import authRouter from "./auth";
import usersRouter from "./users";
import vendorsRouter from "./vendors";
import stageMasterRouter from "./stage-master";
import billsRouter from "./bills";
import stagesRouter from "./stages";
import analyticsRouter from "./analytics";
import logsRouter from "./logs";

const router: IRouter = Router();

router.use(healthRouter);
router.use(authRouter);
router.use(usersRouter);
router.use(vendorsRouter);
router.use(stageMasterRouter);
router.use(billsRouter);
router.use(stagesRouter);
router.use(analyticsRouter);
router.use(logsRouter);

export default router;
