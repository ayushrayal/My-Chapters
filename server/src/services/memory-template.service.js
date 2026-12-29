import { GALLERY_TEMPLATES } from '../constants/memospace.js';
import { MemoryTemplate } from '../models/memory-template.model.js';
import { AppError } from '../utils/app-error.js';

export class MemoryTemplateService {
  /** Registered templates with this Space's display names. */
  static async list({ spaceId, userId }) {
    const renamed = await MemoryTemplate.find({ spaceId, userId }).lean();
    const names = new Map(renamed.map((item) => [item.templateId, item.name]));
    return GALLERY_TEMPLATES.map(({ id, type, defaultName, isActive }) => ({
      id,
      type,
      name: names.get(id) || defaultName,
      defaultName,
      isActive
    }));
  }

  /** Template names by ID, for showing next to memories. */
  static async names(owner) {
    return new Map((await this.list(owner)).map((template) => [template.id, template.name]));
  }

  static assertUsable(templateId) {
    if (!GALLERY_TEMPLATES.some((template) => template.id === templateId && template.isActive)) {
      throw AppError.badRequest('Validation failed', [{ field: 'templateId', message: 'This gallery template is not available' }]);
    }
  }

  static async rename({ spaceId, userId, templateId, name }) {
    if (!GALLERY_TEMPLATES.some((template) => template.id === templateId)) {
      throw AppError.notFound('Gallery template not found');
    }
    await MemoryTemplate.updateOne({ spaceId, userId, templateId }, { $set: { name } }, { upsert: true, runValidators: true });
    return (await this.list({ spaceId, userId })).find((template) => template.id === templateId);
  }
}
