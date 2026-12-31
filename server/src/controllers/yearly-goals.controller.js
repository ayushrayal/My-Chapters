import { ownerScope } from '../services/spendwise-shared.js';
import { YearlyGoalsService } from '../services/yearly-goals.service.js';
import { ApiResponse } from '../utils/api-response.js';
import { resolveUserToday } from '../utils/calendar-date.js';

// The current year follows the user's local date (clientDate query param), not the server's
const context = (req) => ({ scope: ownerScope(req.user), today: resolveUserToday(req.query.clientDate) });

export class YearlyGoalsController {
  /** GET /api/yearly-goals/years */
  static async listYears(req, res) {
    const { scope, today } = context(req);
    return ApiResponse.success(res, 'Years retrieved successfully', await YearlyGoalsService.listYears(scope, today));
  }

  /** GET /api/yearly-goals?year=YYYY */
  static async getWorkspace(req, res) {
    const { scope, today } = context(req);
    const data = await YearlyGoalsService.getWorkspace(scope, req.validatedQuery.year, today);
    return ApiResponse.success(res, 'Yearly goals retrieved successfully', data);
  }

  /** POST /api/yearly-goals/goals */
  static async createGoal(req, res) {
    const { scope, today } = context(req);
    return ApiResponse.created(res, 'Goal added successfully', await YearlyGoalsService.createGoal(scope, req.body, today));
  }

  /** PATCH /api/yearly-goals/goals/:id */
  static async updateGoal(req, res) {
    const { scope, today } = context(req);
    const data = await YearlyGoalsService.updateGoal(scope, req.params.id, req.body, today);
    return ApiResponse.success(res, 'Goal updated successfully', data);
  }

  /** DELETE /api/yearly-goals/goals/:id */
  static async deleteGoal(req, res) {
    const { scope, today } = context(req);
    return ApiResponse.success(res, 'Goal deleted successfully', await YearlyGoalsService.deleteGoal(scope, req.params.id, today));
  }

  /** PUT /api/yearly-goals/goals/:id/reflection */
  static async saveReflection(req, res) {
    const { scope, today } = context(req);
    const data = await YearlyGoalsService.saveReflection(scope, req.params.id, req.body.reflection, today);
    return ApiResponse.success(res, 'Reflection saved successfully', data);
  }

  /** POST /api/yearly-goals/goals/:id/tasks */
  static async addTask(req, res) {
    const { scope, today } = context(req);
    return ApiResponse.created(res, 'Task added successfully', await YearlyGoalsService.addTask(scope, req.params.id, req.body, today));
  }

  /** POST /api/yearly-goals/items/:id/children */
  static async addChild(req, res) {
    const { scope, today } = context(req);
    return ApiResponse.created(res, 'Item added successfully', await YearlyGoalsService.addChild(scope, req.params.id, req.body, today));
  }

  /** PATCH /api/yearly-goals/items/:id */
  static async updateItem(req, res) {
    const { scope, today } = context(req);
    const data = await YearlyGoalsService.updateItem(scope, req.params.id, req.body, today);
    return ApiResponse.success(res, 'Item updated successfully', data);
  }

  /** DELETE /api/yearly-goals/items/:id */
  static async deleteItem(req, res) {
    const { scope, today } = context(req);
    return ApiResponse.success(res, 'Item deleted successfully', await YearlyGoalsService.deleteItem(scope, req.params.id, today));
  }

  /** POST /api/yearly-goals/items/:id/completion */
  static async completeItem(req, res) {
    const { scope, today } = context(req);
    const data = await YearlyGoalsService.completeItem(scope, req.params.id, req.body, today);
    return ApiResponse.success(res, 'Marked as completed', data);
  }

  /** DELETE /api/yearly-goals/items/:id/completion */
  static async reopenItem(req, res) {
    const { scope, today } = context(req);
    return ApiResponse.success(res, 'Reopened successfully', await YearlyGoalsService.reopenItem(scope, req.params.id, today));
  }
}
