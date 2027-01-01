import { SpendwiseBudgetService } from '../services/spendwise-budget.service.js';
import { SpendwiseCategoryService } from '../services/spendwise-category.service.js';
import { SpendwiseChallengeService } from '../services/spendwise-challenge.service.js';
import { SpendwiseDashboardService } from '../services/spendwise-dashboard.service.js';
import { savingService } from '../services/spendwise-entry.service.js';
import { SpendwiseLoanService } from '../services/spendwise-loan.service.js';
import { SpendwiseSalaryService } from '../services/spendwise-salary.service.js';
import { ownerScope } from '../services/spendwise-shared.js';
import { ApiResponse } from '../utils/api-response.js';
import { resolveUserToday } from '../utils/calendar-date.js';

// "Today" is the user's local date (clientDate query param), not the server's
const context = (req) => ({ scope: ownerScope(req.user), today: resolveUserToday(req.query.clientDate) });

export class SpendwiseDashboardController {
  /** GET /api/spendwise/dashboard */
  static async get(req, res) {
    const { scope, today } = context(req);
    return ApiResponse.success(res, 'Dashboard retrieved successfully', await SpendwiseDashboardService.getDashboard(scope, today));
  }
}

export class SpendwiseSalaryController {
  /** GET /api/spendwise/salary */
  static async get(req, res) {
    const { scope, today } = context(req);
    return ApiResponse.success(res, 'Salary retrieved successfully', await SpendwiseSalaryService.getOverview(scope, today));
  }

  /** PUT /api/spendwise/salary/config */
  static async saveConfig(req, res) {
    const { scope, today } = context(req);
    return ApiResponse.success(res, 'Salary updated successfully', await SpendwiseSalaryService.saveConfig(scope, req.body, today));
  }

  /** POST /api/spendwise/salary/records */
  static async confirm(req, res) {
    const { scope, today } = context(req);
    return ApiResponse.created(res, 'Salary confirmed successfully', await SpendwiseSalaryService.confirm(scope, req.body, today));
  }

  /** PATCH /api/spendwise/salary/records/:id */
  static async updateRecord(req, res) {
    const { scope, today } = context(req);
    const data = await SpendwiseSalaryService.updateRecord(scope, req.params.id, req.body, today);
    return ApiResponse.success(res, 'Salary record updated successfully', data);
  }

  /** DELETE /api/spendwise/salary/records/:id */
  static async deleteRecord(req, res) {
    const { scope, today } = context(req);
    const data = await SpendwiseSalaryService.deleteRecord(scope, req.params.id, today);
    return ApiResponse.success(res, 'Salary record deleted successfully', data);
  }

  /** GET /api/spendwise/salary/records/:id/budgets */
  static async getBudgets(req, res) {
    const { scope, today } = context(req);
    const data = await SpendwiseBudgetService.getForCycle(scope, req.params.id, today);
    return ApiResponse.success(res, 'Cycle budgets retrieved successfully', data);
  }
}

/** Handlers shared by /expenses, /income and /savings. */
export function createEntryController(service) {
  return {
    list: async (req, res) => {
      const { data, meta } = await service.list(ownerScope(req.user), req.validatedQuery);
      return ApiResponse.success(res, `${service.label} records retrieved successfully`, data, 200, meta);
    },
    create: async (req, res) => {
      const { scope, today } = context(req);
      return ApiResponse.created(res, `${service.label} added successfully`, await service.create(scope, req.body, today));
    },
    update: async (req, res) => {
      const { scope, today } = context(req);
      const data = await service.update(scope, req.params.id, req.body, today);
      return ApiResponse.success(res, `${service.label} updated successfully`, data);
    },
    remove: async (req, res) => {
      const data = await service.remove(ownerScope(req.user), req.params.id);
      return ApiResponse.success(res, `${service.label} deleted successfully`, data);
    }
  };
}

/** GET /api/spendwise/savings/monthly */
export async function getMonthlySavings(req, res) {
  const months = await savingService.totalsByMonth(ownerScope(req.user));
  return ApiResponse.success(res, 'Monthly savings retrieved successfully', months);
}

export class SpendwiseCategoryController {
  /** GET /api/spendwise/categories/:type */
  static async list(req, res) {
    const data = await SpendwiseCategoryService.list(ownerScope(req.user), req.validatedParams.type);
    return ApiResponse.success(res, 'Categories retrieved successfully', data);
  }

  /** POST /api/spendwise/categories/:type */
  static async create(req, res) {
    const { scope, today } = context(req);
    const data = await SpendwiseCategoryService.create(scope, req.validatedParams.type, req.body, today);
    return ApiResponse.created(res, 'Category created successfully', data);
  }

  /** PATCH /api/spendwise/categories/:type/:id */
  static async update(req, res) {
    const { scope, today } = context(req);
    const { type, id } = req.validatedParams;
    const data = await SpendwiseCategoryService.update(scope, type, id, req.body, today);
    return ApiResponse.success(res, 'Category updated successfully', data);
  }

  /** DELETE /api/spendwise/categories/:type/:id */
  static async remove(req, res) {
    const { type, id } = req.validatedParams;
    const data = await SpendwiseCategoryService.remove(ownerScope(req.user), type, id);
    return ApiResponse.success(res, 'Category deleted successfully', data);
  }
}

export class SpendwiseChallengeController {
  /** GET /api/spendwise/challenge?year=YYYY */
  static async get(req, res) {
    const { scope, today } = context(req);
    const data = await SpendwiseChallengeService.getYear(scope, req.validatedQuery.year, today);
    return ApiResponse.success(res, 'Challenge retrieved successfully', data);
  }

  /** POST /api/spendwise/challenge/boxes */
  static async completeBox(req, res) {
    const { scope, today } = context(req);
    return ApiResponse.created(res, 'Box completed successfully', await SpendwiseChallengeService.completeBox(scope, req.body, today));
  }
}

export class SpendwiseLoanController {
  /** GET /api/spendwise/loans */
  static async list(req, res) {
    const { scope, today } = context(req);
    return ApiResponse.success(res, 'Loans retrieved successfully', await SpendwiseLoanService.list(scope, today));
  }

  /** POST /api/spendwise/loans */
  static async create(req, res) {
    const { scope, today } = context(req);
    return ApiResponse.created(res, 'Loan added successfully', await SpendwiseLoanService.create(scope, req.body, today));
  }

  /** PATCH /api/spendwise/loans/:id */
  static async update(req, res) {
    const { scope, today } = context(req);
    return ApiResponse.success(res, 'Loan updated successfully', await SpendwiseLoanService.update(scope, req.params.id, req.body, today));
  }

  /** DELETE /api/spendwise/loans/:id */
  static async remove(req, res) {
    return ApiResponse.success(res, 'Loan deleted successfully', await SpendwiseLoanService.remove(ownerScope(req.user), req.params.id));
  }

  /** GET /api/spendwise/loans/:id/payments */
  static async listPayments(req, res) {
    const data = await SpendwiseLoanService.listPayments(ownerScope(req.user), req.params.id);
    return ApiResponse.success(res, 'Loan payments retrieved successfully', data);
  }

  /** POST /api/spendwise/loans/:id/payments */
  static async addPayment(req, res) {
    const { scope, today } = context(req);
    const data = await SpendwiseLoanService.addPayment(scope, req.params.id, req.body, today);
    return ApiResponse.created(res, 'Payment recorded successfully', data);
  }

  /** DELETE /api/spendwise/loans/:id/payments/:paymentId */
  static async removePayment(req, res) {
    const { scope, today } = context(req);
    const data = await SpendwiseLoanService.removePayment(scope, req.params.id, req.params.paymentId, today);
    return ApiResponse.success(res, 'Payment deleted successfully', data);
  }
}
