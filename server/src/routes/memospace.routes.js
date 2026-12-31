import { Router } from 'express';
import { MemospaceController } from '../controllers/memospace.controller.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { receiveAudio, receiveMedia, receiveSong, storeReceivedFiles } from '../middleware/media-upload.middleware.js';
import { validateBody, validateParams, validateQuery } from '../middleware/validate.middleware.js';
import { asyncHandler } from '../utils/async-handler.js';
import * as schemas from '../validators/memospace.validator.js';

const router = Router();

// All MemoSpace routes require an active authenticated user session
router.use(requireAuth);

const memoryParams = validateParams(schemas.memoryParamsSchema);
const mediaParams = validateParams(schemas.mediaParamsSchema);
const requireOwnedMemory = asyncHandler(MemospaceController.requireOwnedMemory);

// Gallery templates
router.get('/templates', asyncHandler(MemospaceController.listTemplates));
router.patch(
  '/templates/:templateId',
  validateParams(schemas.templateParamsSchema),
  validateBody(schemas.renameTemplateSchema),
  asyncHandler(MemospaceController.renameTemplate)
);

// Songs for background music
router.get('/songs', asyncHandler(MemospaceController.listSongs));
router.post(
  '/songs',
  MemospaceController.requireStorage,
  receiveSong,
  validateBody(schemas.uploadSongSchema),
  asyncHandler(storeReceivedFiles(MemospaceController.addSong))
);

// Memories
router.get('/memories', validateQuery(schemas.listMemoriesQuerySchema), asyncHandler(MemospaceController.listMemories));
router.post('/memories', validateBody(schemas.createMemorySchema), asyncHandler(MemospaceController.createMemory));
router.get('/memories/:memoryId', memoryParams, asyncHandler(MemospaceController.getMemory));
router.patch(
  '/memories/:memoryId',
  memoryParams,
  validateBody(schemas.updateMemorySchema),
  asyncHandler(MemospaceController.updateMemory)
);
router.delete('/memories/:memoryId', memoryParams, asyncHandler(MemospaceController.deleteMemory));

// Photos and videos of a memory
router.get(
  '/memories/:memoryId/media',
  memoryParams,
  validateQuery(schemas.listMediaQuerySchema),
  asyncHandler(MemospaceController.listMedia)
);
router.post(
  '/memories/:memoryId/media',
  memoryParams,
  requireOwnedMemory,
  receiveMedia,
  validateBody(schemas.uploadFieldsSchema),
  asyncHandler(storeReceivedFiles(MemospaceController.uploadMedia))
);
router.put(
  '/memories/:memoryId/media/order',
  memoryParams,
  validateBody(schemas.reorderMediaSchema),
  asyncHandler(MemospaceController.reorderMedia)
);
router.patch(
  '/memories/:memoryId/media/:mediaId',
  mediaParams,
  validateBody(schemas.updateMediaSchema),
  asyncHandler(MemospaceController.updateMedia)
);
router.delete('/memories/:memoryId/media/:mediaId', mediaParams, asyncHandler(MemospaceController.deleteMedia));

// Audio of one photo or video
router.put(
  '/memories/:memoryId/media/:mediaId/audio',
  mediaParams,
  requireOwnedMemory,
  receiveAudio,
  asyncHandler(storeReceivedFiles(MemospaceController.setAudio))
);
router.delete('/memories/:memoryId/media/:mediaId/audio', mediaParams, asyncHandler(MemospaceController.removeAudio));

export default router;
