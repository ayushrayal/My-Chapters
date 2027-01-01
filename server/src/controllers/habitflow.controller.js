import { HabitflowService } from '../services/habitflow.service.js';
import { ownerScope } from '../services/spendwise-shared.js';
import { ApiResponse } from '../utils/api-response.js';
import { resolveUserToday } from '../utils/calendar-date.js';

// The current day and year follow the user's local date (clientDate query param), not the server's
const context = (req) => ({ scope: ownerScope(req.user), today: resolveUserToday(req.query.clientDate) });

export class HabitflowController {
  /** GET /api/habitflow?year=YYYY */
  static async getYear(req, res) {
    const { scope, today } = context(req);
    const data = await HabitflowService.getYear(scope, req.validatedQuery.year, today);
    return ApiResponse.success(res, 'Habits retrieved successfully', data);
  }

  /** POST /api/habitflow/habits */
  static async createHabit(req, res) {
    const { scope, today } = context(req);
    return ApiResponse.created(res, 'Habit created successfully', await HabitflowService.createHabit(scope, req.body, today));
  }

  /** PATCH /api/habitflow/habits/:id */
  static async updateHabit(req, res) {
    const { scope, today } = context(req);
    const data = await HabitflowService.updateHabit(scope, req.params.id, req.body, today);
    return ApiResponse.success(res, 'Habit updated successfully', data);
  }

  /** DELETE /api/habitflow/habits/:id?history=keep|delete */
  static async deleteHabit(req, res) {
    const { scope, today } = context(req);
    const data = await HabitflowService.deleteHabit(scope, req.params.id, req.validatedQuery.history, today);
    return ApiResponse.success(res, 'Habit deleted successfully', data);
  }

  /** PUT /api/habitflow/habits/:id/check-ins/:date */
  static async saveCheckIn(req, res) {
    const { scope, today } = context(req);
    const data = await HabitflowService.saveCheckIn(scope, req.params.id, req.params.date, req.body, today);
    return ApiResponse.success(res, 'Check-in saved successfully', data);
  }

  /** DELETE /api/habitflow/habits/:id/check-ins/:date */
  static async clearCheckIn(req, res) {
    const { scope, today } = context(req);
    const data = await HabitflowService.clearCheckIn(scope, req.params.id, req.params.date, today);
    return ApiResponse.success(res, 'Check-in removed successfully', data);
  }
}
