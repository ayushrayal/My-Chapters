import { Router } from 'express';
import { ThreeSecondVideoController } from '../controllers/three-second-video.controller.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { receiveClip } from '../middleware/clip-upload.middleware.js';
import { storeReceivedFiles } from '../middleware/media-upload.middleware.js';
import { validateBody, validateParams, validateQuery } from '../middleware/validate.middleware.js';
import { asyncHandler } from '../utils/async-handler.js';
import * as schemas from '../validators/three-second-video.validator.js';

const router = Router();

// All Three Second Video routes require an active authenticated user session
router.use(requireAuth);

const validYear = validateParams(schemas.yearParamSchema);

router.get('/', validateQuery(schemas.yearQuerySchema), asyncHandler(ThreeSecondVideoController.getYear));

// The video of one day: POST adds the first one, PUT replaces it within 24 hours.
// There is no route to delete one.
const saveClip = [
  validateParams(schemas.dateParamSchema),
  validateQuery(schemas.todayQuerySchema),
  asyncHandler(ThreeSecondVideoController.checkDay),
  receiveClip,
  validateBody(schemas.clipFieldsSchema),
  asyncHandler(storeReceivedFiles(ThreeSecondVideoController.saveClip))
];
router.post('/clips/:date', saveClip);
router.put('/clips/:date', saveClip);

// The film of a year that is over
router.post('/years/:year/film', validYear, validateQuery(schemas.todayQuerySchema), asyncHandler(ThreeSecondVideoController.requestFilm));
router.get('/years/:year/film', validYear, validateQuery(schemas.filmQuerySchema), asyncHandler(ThreeSecondVideoController.sendFilm));

export default router;
