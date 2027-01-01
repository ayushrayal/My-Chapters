import app from './app.js';
import { env } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import dns from 'dns';

if (process.env.USE_CUSTOM_DNS === 'true' || (process.env.NODE_ENV !== 'production' && process.env.USE_CUSTOM_DNS !== 'false')) {
  try {
    dns.setServers(['8.8.8.8', '8.8.4.4']);
  } catch (e) {
    // Ignore DNS set errors if unsupported
  }
}
let server;

async function startServer() {
  try {
    // 1. Establish MongoDB connection before starting HTTP listener
    await connectDatabase();

    // 2. Ensure Someday system 'Other' category is provisioned across all Spaces
    try {
      const { SomedayCategoryService } = await import('./services/someday-category.service.js');
      await SomedayCategoryService.ensureOtherCategoriesForAllSpaces();
    } catch (migErr) {
      console.warn('[Server] Notice: Someday category auto-provisioning deferred:', migErr.message);
    }

    // Finish MemoSpace work with ImageKit files that was interrupted earlier
    const { MediaCleanupService } = await import('./services/media-cleanup.service.js');
    const { MemoryFolderService } = await import('./services/memory-folder.service.js');
    void MemoryFolderService.resume().then(() => MediaCleanupService.run());

    // Continue yearly films of Three Second Video that were interrupted by a restart
    const { ThreeSecondFilmService } = await import('./services/three-second-film.service.js');
    ThreeSecondFilmService.resume();

    // 3. Start HTTP server listening on 0.0.0.0 for container/Render compatibility
    server = app.listen(env.PORT, '0.0.0.0', () => {
      console.log(`[Server] My Chapters backend running on http://0.0.0.0:${env.PORT} [${env.NODE_ENV}]`);
      console.log(`[Server] Health check available at http://localhost:${env.PORT}/api/health`);
    });
    // Node's default of 5 minutes would cut off a large video on a slow connection
    server.requestTimeout = 30 * 60 * 1000;
  } catch (error) {
    console.error('[Server] Fatal startup failure:', error.message);
    process.exit(1);
  }
}

/**
 * Graceful shutdown handler.
 * Closes HTTP listener to finish in-flight requests and cleanly disconnects from MongoDB.
 */
async function gracefulShutdown(signal) {
  console.log(`\n[Server] Received ${signal}. Commencing graceful shutdown...`);

  if (server) {
    server.close(async () => {
      console.log('[Server] HTTP listener closed.');
      await disconnectDatabase();
      console.log('[Server] Graceful shutdown completed.');
      process.exit(0);
    });

    // Force shutdown after timeout if pending requests do not drain
    setTimeout(() => {
      console.error('[Server] Forced shutdown due to timeout.');
      process.exit(1);
    }, 10000).unref();
  } else {
    await disconnectDatabase();
    process.exit(0);
  }
}

// Process signal listeners
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));

process.on('unhandledRejection', (reason) => {
  console.error('[Process] Unhandled Promise Rejection:', reason);
});

process.on('uncaughtException', (err) => {
  console.error('[Process] Uncaught Exception:', err);
  gracefulShutdown('uncaughtException');
});

startServer();

