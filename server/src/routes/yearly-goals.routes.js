import { Router } from 'express';
import { YearlyGoalsController } from '../controllers/yearly-goals.controller.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { validateBody, validateParams, validateQuery } from '../middleware/validate.middleware.js';
import { asyncHandler } from '../utils/async-handler.js';
import * as schemas from '../validators/yearly-goals.validator.js';

const router = Router();

// All Yearly Goals routes require an active authenticated user session
router.use(requireAuth);

const validId = validateParams(schemas.idParamSchema);

router.get('/', validateQuery(schemas.yearQuerySchema), asyncHandler(YearlyGoalsController.getWorkspace));
router.get('/years', asyncHandler(YearlyGoalsController.listYears));

// Main Goals
router.post('/goals', validateBody(schemas.createPlanSchema), asyncHandler(YearlyGoalsController.createGoal));
router.patch('/goals/:id', validId, validateBody(schemas.updatePlanSchema), asyncHandler(YearlyGoalsController.updateGoal));
router.delete('/goals/:id', validId, asyncHandler(YearlyGoalsController.deleteGoal));
router.put('/goals/:id/reflection', validId, validateBody(schemas.reflectionSchema), asyncHandler(YearlyGoalsController.saveReflection));
router.post('/goals/:id/tasks', validId, validateBody(schemas.createPlanSchema), asyncHandler(YearlyGoalsController.addTask));

// Tasks, Subtasks and Mini-tasks
router.post('/items/:id/children', validId, validateBody(schemas.createPlanSchema), asyncHandler(YearlyGoalsController.addChild));
router.patch('/items/:id', validId, validateBody(schemas.updatePlanSchema), asyncHandler(YearlyGoalsController.updateItem));
router.delete('/items/:id', validId, asyncHandler(YearlyGoalsController.deleteItem));
router.post('/items/:id/completion', validId, validateBody(schemas.completionSchema), asyncHandler(YearlyGoalsController.completeItem));
router.delete('/items/:id/completion', validId, asyncHandler(YearlyGoalsController.reopenItem));

export default router;
