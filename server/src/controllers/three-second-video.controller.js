import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { FILM_STATUS } from '../constants/three-second-video.js';
import { ownerScope } from '../services/spendwise-shared.js';
import { ThreeSecondFilmService } from '../services/three-second-film.service.js';
import { ThreeSecondVideoService } from '../services/three-second-video.service.js';
import { ApiResponse } from '../utils/api-response.js';
import { AppError } from '../utils/app-error.js';
import { resolveUserToday } from '../utils/calendar-date.js';

// Dates and years follow the user's local date (clientDate query param), not the server's
const context = (req) => ({ scope: ownerScope(req.user), today: resolveUserToday(req.query.clientDate) });

const isReplacing = (req) => req.method === 'PUT';

export class ThreeSecondVideoController {
  /** GET /api/three-second-video?year=YYYY */
  static async getYear(req, res) {
    const { scope, today } = context(req);
    const data = await ThreeSecondVideoService.getYear(scope, req.validatedQuery.year, today);
    // Continues a film whose server was stopped, for example by the sleep of a free Render instance
    if (data.film?.status === FILM_STATUS.GENERATING) void ThreeSecondFilmService.runPending();
    return ApiResponse.success(res, 'Videos retrieved successfully', data);
  }

  /** Runs before the upload is read, so nothing is received that could not be saved. */
  static async checkDay(req, _res, next) {
    const { scope, today } = context(req);
    await ThreeSecondVideoService.assertCanSave(scope, req.params.date, today, { isReplacing: isReplacing(req) });
    next();
  }

  /** POST /api/three-second-video/clips/:date adds, PUT replaces */
  static async saveClip(req, res) {
    if (!req.file) throw AppError.badRequest('Choose a video');
    const { scope, today } = context(req);
    const data = await ThreeSecondVideoService.saveClip({
      scope,
      today,
      date: req.params.date,
      file: req.file,
      ...req.body,
      isReplacing: isReplacing(req)
    });
    return isReplacing(req)
      ? ApiResponse.success(res, 'Video replaced successfully', data)
      : ApiResponse.created(res, 'Video saved successfully', data);
  }

  /** POST /api/three-second-video/years/:year/film */
  static async requestFilm(req, res) {
    const { scope, today } = context(req);
    await ThreeSecondFilmService.request(scope, req.params.year, today);
    return ApiResponse.success(res, 'The film is being made', await ThreeSecondVideoService.getYear(scope, req.params.year, today), 202);
  }

  /** GET /api/three-second-video/years/:year/film?download=1 : the film as one MP4, with seeking */
  static async sendFilm(req, res) {
    const { year } = req.params;
    const film = await ThreeSecondFilmService.findReady(ownerScope(req.user), year);
    res.set({
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'private, no-store',
      // The development frontend runs on another port
      'Cross-Origin-Resource-Policy': 'same-site',
      'Content-Type': 'video/mp4',
      'Content-Disposition': `${req.validatedQuery.download === '1' ? 'attachment' : 'inline'}; filename="Three Second Video ${year}.mp4"`
    });

    const ranges = req.range(film.size);
    if (ranges === -1) return res.status(416).set('Content-Range', `bytes */${film.size}`).end();
    // Several ranges in one request are rare and may be answered with the whole file
    const range = Array.isArray(ranges) && ranges.type === 'bytes' && ranges.length === 1 ? ranges[0] : null;
    const { start, end } = range ?? { start: 0, end: film.size - 1 };
    if (range) res.status(206).set('Content-Range', `bytes ${start}-${end}/${film.size}`);
    res.set('Content-Length', String(end - start + 1));
    if (req.method === 'HEAD') return res.end();

    const abort = new AbortController();
    res.once('close', () => abort.abort());
    try {
      await pipeline(Readable.from(ThreeSecondFilmService.read(film, { start, end, signal: abort.signal }), { objectMode: false }), res);
    } catch (error) {
      if (abort.signal.aborted && !error.isOperational) return undefined; // the viewer closed it or moved on
      console.error(`[ThreeSecondVideo] The film of ${year} could not be sent:`, error.message);
      if (!res.headersSent) throw error;
      res.destroy();
    }
    return undefined;
  }
}
