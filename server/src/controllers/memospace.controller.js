import { inspectFile, UPLOAD_LIMITS } from '../middleware/media-upload.middleware.js';
import { MAX_FILES_PER_REQUEST } from '../constants/memospace.js';
import { ImageKitService } from '../services/imagekit.service.js';
import { MemoryMediaService } from '../services/memory-media.service.js';
import { MemorySongService } from '../services/memory-song.service.js';
import { MemoryService } from '../services/memory.service.js';
import { MemoryTemplateService } from '../services/memory-template.service.js';
import { ApiResponse } from '../utils/api-response.js';
import { AppError } from '../utils/app-error.js';

/** The authenticated user and active Space. Every service call is scoped by both. */
const owner = (req) => ({ spaceId: req.user.spaceId, userId: req.user._id });
const target = (req) => ({ ...owner(req), ...req.params });

export class MemospaceController {
  /** GET /api/memospace/templates */
  static async listTemplates(req, res) {
    const templates = await MemoryTemplateService.list(owner(req));
    return ApiResponse.success(res, 'Templates retrieved successfully', templates, 200, {
      isStorageReady: ImageKitService.isConfigured,
      maxFileSizes: UPLOAD_LIMITS,
      maxFilesPerRequest: MAX_FILES_PER_REQUEST
    });
  }

  /** PATCH /api/memospace/templates/:templateId */
  static async renameTemplate(req, res) {
    const template = await MemoryTemplateService.rename({ ...target(req), name: req.body.name });
    return ApiResponse.success(res, 'Template renamed successfully', template);
  }

  /** GET /api/memospace/songs */
  static async listSongs(req, res) {
    return ApiResponse.success(res, 'Songs retrieved successfully', await MemorySongService.list(owner(req)));
  }

  /** Runs before the upload is read, so nothing is received that could not be stored. */
  static requireStorage(_req, _res, next) {
    ImageKitService.assertConfigured();
    next();
  }

  /** POST /api/memospace/songs */
  static async addSong(req, res) {
    if (!req.file) throw AppError.badRequest('Choose an audio file');
    const file = await inspectFile(req.file, 'audio');
    return ApiResponse.created(res, 'Song uploaded successfully', await MemorySongService.add({ ...owner(req), ...req.body, file }));
  }

  /** GET /api/memospace/memories */
  static async listMemories(req, res) {
    const { items, meta } = await MemoryService.list({ ...owner(req), ...req.validatedQuery });
    return ApiResponse.success(res, 'Memories retrieved successfully', items, 200, meta);
  }

  /** POST /api/memospace/memories */
  static async createMemory(req, res) {
    const memory = await MemoryService.create({ ...owner(req), ...req.body });
    return ApiResponse.created(res, 'Memory created. Add its photos and videos next.', memory);
  }

  /** GET /api/memospace/memories/:memoryId */
  static async getMemory(req, res) {
    return ApiResponse.success(res, 'Memory retrieved successfully', await MemoryService.get(target(req)));
  }

  /** PATCH /api/memospace/memories/:memoryId */
  static async updateMemory(req, res) {
    const memory = await MemoryService.update({ ...target(req), changes: req.body });
    return ApiResponse.success(res, 'Memory updated successfully', memory);
  }

  /** DELETE /api/memospace/memories/:memoryId */
  static async deleteMemory(req, res) {
    return ApiResponse.success(res, 'Memory deleted successfully', await MemoryService.remove(target(req)));
  }

  /** Runs before the upload is read, so nobody can fill the disk for a memory that is not theirs. */
  static async requireOwnedMemory(req, _res, next) {
    ImageKitService.assertConfigured();
    await MemoryService.findOwned(target(req));
    next();
  }

  /** GET /api/memospace/memories/:memoryId/media */
  static async listMedia(req, res) {
    await MemoryService.findOwned(target(req));
    const { items, meta } = await MemoryMediaService.list({ ...target(req), ...req.validatedQuery });
    return ApiResponse.success(res, 'Media retrieved successfully', items, 200, meta);
  }

  /**
   * POST /api/memospace/memories/:memoryId/media
   * Every file succeeds or fails by itself: 201 when all were saved, 207 when some were.
   */
  static async uploadMedia(req, res) {
    const files = req.files || [];
    if (files.length === 0) throw AppError.badRequest('Choose at least one photo or video');
    const { requestId } = req.body;
    const sortOrder =
      req.body.sortOrder.length === files.length
        ? req.body.sortOrder
        : await MemoryMediaService.reserveSortOrders({ ...target(req), count: files.length });

    const outcomes = await Promise.all(
      files.map(async (received, index) => {
        const base = { fileName: received.originalname, requestId: requestId[index] };
        try {
          const file = await inspectFile(received, 'media');
          const media = await MemoryMediaService.addFile({
            ...target(req),
            file,
            requestId: requestId[index],
            sortOrder: sortOrder[index]
          });
          return { ...base, status: 'uploaded', media };
        } catch (error) {
          if (!error.isOperational) console.error('[MemoSpace] Upload failed:', error);
          return {
            ...base,
            status: 'failed',
            statusCode: error.statusCode || 500,
            message: error.isOperational ? error.message : 'This file could not be saved. Please try again.'
          };
        }
      })
    );

    const failed = outcomes.filter((outcome) => outcome.status === 'failed');
    if (failed.length === outcomes.length) {
      throw new AppError(
        failed[0].message,
        failed[0].statusCode,
        failed.map(({ fileName, message }) => ({ field: fileName, message }))
      );
    }
    const uploaded = outcomes.length - failed.length;
    return ApiResponse.success(
      res,
      failed.length > 0 ? `${uploaded} of ${outcomes.length} files were saved` : 'Media uploaded successfully',
      outcomes,
      failed.length > 0 ? 207 : 201,
      { uploaded, failed: failed.length }
    );
  }

  /** PUT /api/memospace/memories/:memoryId/media/order */
  static async reorderMedia(req, res) {
    await MemoryService.findOwned(target(req));
    const result = await MemoryMediaService.reorder({ ...target(req), mediaIds: req.body.mediaIds });
    return ApiResponse.success(res, 'Order saved successfully', result);
  }

  /** PATCH /api/memospace/memories/:memoryId/media/:mediaId */
  static async updateMedia(req, res) {
    const media = await MemoryMediaService.updateNote({ ...target(req), note: req.body.note });
    return ApiResponse.success(res, 'Note saved successfully', media);
  }

  /** DELETE /api/memospace/memories/:memoryId/media/:mediaId */
  static async deleteMedia(req, res) {
    return ApiResponse.success(res, 'Media deleted successfully', await MemoryMediaService.remove(target(req)));
  }

  /** PUT /api/memospace/memories/:memoryId/media/:mediaId/audio */
  static async setAudio(req, res) {
    if (!req.file) throw AppError.badRequest('Choose an audio file');
    const file = await inspectFile(req.file, 'audio');
    const media = await MemoryMediaService.setAudio({ ...target(req), file });
    return ApiResponse.success(res, 'Audio saved successfully', media);
  }

  /** DELETE /api/memospace/memories/:memoryId/media/:mediaId/audio */
  static async removeAudio(req, res) {
    return ApiResponse.success(res, 'Audio removed successfully', await MemoryMediaService.removeAudio(target(req)));
  }
}
