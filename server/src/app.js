import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import compression from 'compression';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { env } from './config/env.js';
import { isApprovedOrigin } from './config/origins.js';
import authRoutes from './routes/auth.routes.js';
import somedayCategoryRoutes from './routes/someday-category.routes.js';
import somedayItemRoutes from './routes/someday-item.routes.js';
import dayflowTemplateRoutes from './routes/dayflow-template.routes.js';
import dayflowScheduleRoutes from './routes/dayflow-schedule.routes.js';
import gymTemplateRoutes from './routes/gym-template.routes.js';
import gymWeeklyScheduleRoutes from './routes/gym-weekly-schedule.routes.js';
import gymWorkoutSessionRoutes from './routes/gym-workout-session.routes.js';
import gymAnalyticsRoutes from './routes/gym-analytics.routes.js';
import dashboardRoutes from './routes/dashboard.routes.js';
import goodBitRoutes from './routes/good-bit.routes.js';
import spendwiseRoutes from './routes/spendwise.routes.js';
import memospaceRoutes from './routes/memospace.routes.js';
import yearlyGoalsRoutes from './routes/yearly-goals.routes.js';
import habitflowRoutes from './routes/habitflow.routes.js';
import threeSecondVideoRoutes from './routes/three-second-video.routes.js';
import { validateOrigin } from './middleware/auth.middleware.js';
import { notFoundHandler } from './middleware/not-found.middleware.js';
import { errorHandler } from './middleware/error.middleware.js';
import { ApiResponse } from './utils/api-response.js';
import { authCache } from './utils/auth-cache.js';
import { queryProfiler } from './utils/query-profiler.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const publicPath = path.resolve(__dirname, '../public');

// MemoSpace photos, videos and audio are delivered from ImageKit
const mediaOrigins = ['https://ik.imagekit.io', ...(env.IMAGEKIT_URL_ENDPOINT ? [new URL(env.IMAGEKIT_URL_ENDPOINT).origin] : [])];

const app = express();

// Trust reverse proxy (Render / Heroku / load balancers for HTTPS header detection)
app.set('trust proxy', 1);

// 1. HTTP Security Headers with Helmet
app.use(
  helmet({
    contentSecurityPolicy: env.NODE_ENV === 'production'
      ? {
          directives: {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'"],
            styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
            fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
            imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
            mediaSrc: ["'self'", 'blob:', ...new Set(mediaOrigins)],
            connectSrc: ["'self'"]
          }
        }
      : false,
    crossOriginEmbedderPolicy: false
  })
);

// 2. Cross-Origin Resource Sharing (CORS)
app.use(
  cors({
    // Only approved origins get CORS headers. Same-origin requests do not need them.
    origin: (origin, callback) => callback(null, Boolean(origin) && isApprovedOrigin(origin)),
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept', 'Origin']
  })
);

// 3. Response compression
app.use(compression());

// 4. Block state-changing requests from other websites (CSRF) before reading their body
app.use('/api', validateOrigin);

// 5. Body parsing with size limits per area to guard against payload-based DoS.
// Dayflow and GymFlow save a whole day or workout at once (a 12x4 workout is about 10kb, a
// 30 exercise x 10 set workout about 60kb). Other features hold one entry of up to 5,000
// characters, which can take 4 bytes each.
app.use('/api/auth', express.json({ limit: '10kb' }));
app.use(['/api/dayflow', '/api/gymflow'], express.json({ limit: '200kb' }));
// A new media order lists every item of a memory at about 27 bytes each. Uploads are multipart.
app.use('/api/memospace', express.json({ limit: '200kb' }));
app.use(express.json({ limit: '32kb' }));
app.use(express.urlencoded({ extended: true, limit: '10kb' }));

// 6. Cookie parsing for secure HttpOnly cookie handling
app.use(cookieParser());

// 7. Health check endpoint (Does not expose credentials, DB URI or internal secrets)
app.get('/api/health', (_req, res) => {
  return ApiResponse.success(res, 'My Chapters API service is operational', {
    status: 'UP',
    timestamp: new Date().toISOString(),
    uptime: `${Math.floor(process.uptime())}s`,
    cache: authCache.getStats(),
    database: {
      queries: queryProfiler.totalQueries,
      slowQueries: queryProfiler.slowQueries,
      avgQueryDurationMs: queryProfiler.getStats().avgDurationMs
    }
  });
});

// 8. Core Authentication Routes
app.use('/api/auth', authRoutes);

// 9. Someday Feature Routes
app.use('/api/someday/categories', somedayCategoryRoutes);
app.use('/api/someday/items', somedayItemRoutes);

// 10. Dayflow Feature Routes
app.use('/api/dayflow/templates', dayflowTemplateRoutes);
app.use('/api/dayflow/schedule', dayflowScheduleRoutes);
app.use('/api/dayflow', dayflowScheduleRoutes);

// 11. GymFlow Feature Routes
app.use('/api/gymflow/templates', gymTemplateRoutes);
app.use('/api/gymflow/schedule', gymWeeklyScheduleRoutes);
app.use('/api/gymflow/workout', gymWorkoutSessionRoutes);
app.use('/api/gymflow/analytics', gymAnalyticsRoutes);

// 12. Consolidated Dashboard Route
app.use('/api/dashboard', dashboardRoutes);

// 13. Good Bits Feature Routes
app.use('/api/goodbits', goodBitRoutes);

// SpendWise Feature Routes
app.use('/api/spendwise', spendwiseRoutes);

// MemoSpace Feature Routes
app.use('/api/memospace', memospaceRoutes);

// Yearly Goals & Tasks Feature Routes
app.use('/api/yearly-goals', yearlyGoalsRoutes);

// HabitFlow Feature Routes
app.use('/api/habitflow', habitflowRoutes);

// Three Second Video Feature Routes
app.use('/api/three-second-video', threeSecondVideoRoutes);

// 14. API 404 Catch-All: ensures unmatched /api routes always return a JSON 404 and never index.html
app.use('/api', notFoundHandler);

// 15. Serve Static Frontend Files from server/public directory
app.use(
  express.static(publicPath, {
    maxAge: '1y',
    immutable: true,
    setHeaders: (res, filePath) => {
      // Content-hashed assets in /assets/ get 1 year immutable caching
      if (filePath.includes(`${path.sep}assets${path.sep}`) || filePath.includes('/assets/')) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      } else {
        // index.html and root static files must always revalidate
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
      }
    }
  })
);

// 16. React SPA Fallback: for all non-API GET routes, serve index.html with no-cache revalidation
app.use((req, res, next) => {
  if (req.method !== 'GET') {
    return next();
  }
  const indexPath = path.join(publicPath, 'index.html');
  if (fs.existsSync(indexPath)) {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    return res.sendFile(indexPath);
  }
  next();
});

// 17. 404 Not Found Catch-All
app.use(notFoundHandler);

// 18. Centralized Error Handler
app.use(errorHandler);

export default app;

