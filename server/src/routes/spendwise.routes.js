import { Router } from 'express';
import {
  createEntryController,
  getMonthlySavings,
  SpendwiseCategoryController,
  SpendwiseChallengeController,
  SpendwiseDashboardController,
  SpendwiseLoanController,
  SpendwiseSalaryController
} from '../controllers/spendwise.controller.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { validateBody, validateParams, validateQuery } from '../middleware/validate.middleware.js';
import { expenseService, incomeService, savingService } from '../services/spendwise-entry.service.js';
import { asyncHandler } from '../utils/async-handler.js';
import * as schemas from '../validators/spendwise.validator.js';

const router = Router();

// All SpendWise routes require an active authenticated user session
router.use(requireAuth);

router.get('/dashboard', asyncHandler(SpendwiseDashboardController.get));

// Salary
router.get('/salary', asyncHandler(SpendwiseSalaryController.get));
router.put('/salary/config', validateBody(schemas.salaryConfigSchema), asyncHandler(SpendwiseSalaryController.saveConfig));
router.post('/salary/records', validateBody(schemas.confirmSalarySchema), asyncHandler(SpendwiseSalaryController.confirm));
router.patch(
  '/salary/records/:id',
  validateParams(schemas.idParamSchema),
  validateBody(schemas.updateSalaryRecordSchema),
  asyncHandler(SpendwiseSalaryController.updateRecord)
);
router.delete('/salary/records/:id', validateParams(schemas.idParamSchema), asyncHandler(SpendwiseSalaryController.deleteRecord));
router.get('/salary/records/:id/budgets', validateParams(schemas.idParamSchema), asyncHandler(SpendwiseSalaryController.getBudgets));

// Expense and income categories
router.get('/categories/:type', validateParams(schemas.categoryTypeParamSchema), asyncHandler(SpendwiseCategoryController.list));
router.post(
  '/categories/:type',
  validateParams(schemas.categoryTypeParamSchema),
  validateBody(schemas.createCategorySchema),
  asyncHandler(SpendwiseCategoryController.create)
);
router.patch(
  '/categories/:type/:id',
  validateParams(schemas.categoryParamsSchema),
  validateBody(schemas.updateCategorySchema),
  asyncHandler(SpendwiseCategoryController.update)
);
router.delete('/categories/:type/:id', validateParams(schemas.categoryParamsSchema), asyncHandler(SpendwiseCategoryController.remove));

// Expenses, additional income and savings
router.get('/savings/monthly', asyncHandler(getMonthlySavings));

function mountEntryRoutes(path, service, createSchema, updateSchema) {
  const controller = createEntryController(service);
  router.get(path, validateQuery(schemas.listQuerySchema), asyncHandler(controller.list));
  router.post(path, validateBody(createSchema), asyncHandler(controller.create));
  router.patch(`${path}/:id`, validateParams(schemas.idParamSchema), validateBody(updateSchema), asyncHandler(controller.update));
  router.delete(`${path}/:id`, validateParams(schemas.idParamSchema), asyncHandler(controller.remove));
}

mountEntryRoutes('/expenses', expenseService, schemas.createEntrySchema, schemas.updateEntrySchema);
mountEntryRoutes('/income', incomeService, schemas.createEntrySchema, schemas.updateEntrySchema);
mountEntryRoutes('/savings', savingService, schemas.createSavingSchema, schemas.updateSavingSchema);

// 365-Day Savings Challenge. A completed box is permanent, so there is no route to change or remove one.
router.get('/challenge', validateQuery(schemas.challengeQuerySchema), asyncHandler(SpendwiseChallengeController.get));
router.post('/challenge/boxes', validateBody(schemas.completeBoxSchema), asyncHandler(SpendwiseChallengeController.completeBox));

// Loans and their payments
router.get('/loans', asyncHandler(SpendwiseLoanController.list));
router.post('/loans', validateBody(schemas.createLoanSchema), asyncHandler(SpendwiseLoanController.create));
router.patch(
  '/loans/:id',
  validateParams(schemas.idParamSchema),
  validateBody(schemas.updateLoanSchema),
  asyncHandler(SpendwiseLoanController.update)
);
router.delete('/loans/:id', validateParams(schemas.idParamSchema), asyncHandler(SpendwiseLoanController.remove));
router.get('/loans/:id/payments', validateParams(schemas.idParamSchema), asyncHandler(SpendwiseLoanController.listPayments));
router.post(
  '/loans/:id/payments',
  validateParams(schemas.idParamSchema),
  validateBody(schemas.loanPaymentSchema),
  asyncHandler(SpendwiseLoanController.addPayment)
);
router.delete(
  '/loans/:id/payments/:paymentId',
  validateParams(schemas.loanPaymentParamsSchema),
  asyncHandler(SpendwiseLoanController.removePayment)
);

export default router;
