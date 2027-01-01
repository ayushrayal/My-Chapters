import { Router } from 'express';
import { HabitflowController } from '../controllers/habitflow.controller.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { validateBody, validateParams, validateQuery } from '../middleware/validate.middleware.js';
import { asyncHandler } from '../utils/async-handler.js';
import * as schemas from '../validators/habitflow.validator.js';

const router = Router();

// All HabitFlow routes require an active authenticated user session
router.use(requireAuth);

const validId = validateParams(schemas.habitParamSchema);
const validDay = validateParams(schemas.checkInParamSchema);

router.get('/', validateQuery(schemas.yearQuerySchema), asyncHandler(HabitflowController.getYear));

// Habits
router.post('/habits', validateBody(schemas.createHabitSchema), asyncHandler(HabitflowController.createHabit));
router.patch('/habits/:id', validId, validateBody(schemas.updateHabitSchema), asyncHandler(HabitflowController.updateHabit));
router.delete('/habits/:id', validId, validateQuery(schemas.deleteQuerySchema), asyncHandler(HabitflowController.deleteHabit));

// Daily check-ins: one per habit and date, so saving again corrects it
router.put('/habits/:id/check-ins/:date', validDay, validateBody(schemas.checkInSchema), asyncHandler(HabitflowController.saveCheckIn));
router.delete('/habits/:id/check-ins/:date', validDay, asyncHandler(HabitflowController.clearCheckIn));

export default router;
