import { lazy } from 'react';
import { CurvedGalleryPreview } from './curved-gallery/CurvedGalleryPreview.jsx';
import { MemoryBookPreview } from './memory-book/MemoryBookPreview.jsx';
import { OrbitGalleryPreview } from './orbit-gallery/OrbitGalleryPreview.jsx';
import { WorldGalleryPreview } from './world-gallery/WorldGalleryPreview.jsx';

/**
 * Renderers for the gallery templates the server offers, by template type. To add a template,
 * register it in `server/src/constants/memospace.js` and here.
 *
 * `isDark` makes the icons on top of the gallery white.
 *
 * Background music starts when the visitor enters the memory. The page asks for that with a "Start
 * Exploring" button. A template that already has to be opened sets `hasEntrance`, and calls
 * `onEnter()` when the visitor does that. Nothing else about music concerns a template.
 *
 * `Gallery` receives:
 * - memory, media (loaded so far, in order), total, hasMore, onLoadMore()
 * - openId: the opened item, or null
 * - onOpen(id): opens an item
 * - onEnter(): only with `hasEntrance`, see above. Can be called more than once
 * - onReady(wall): hands over what the viewer needs to show an opened item in its place on the wall,
 *   and null when that is gone:
 *   - focus(id, layout, { instantly, onAspect }): brings the item to `layout.picture` on the screen
 *     and keeps `layout.panel` free, see `utils/viewer-stage.js`. Resolves when it is there.
 *   - zoom({ scale, x, y }): enlarges it, see `utils/zoom.js`
 *   - retry(id): loads it again if that failed
 *   The template goes back to the gallery by itself when `openId` becomes null.
 * - onMediaError(): a picture could not be loaded; the page asks the server for new links
 * - onUnavailable(): this browser cannot show the template; the page falls back to the list
 */
export const TEMPLATE_RENDERERS = {
  'curved-gallery': {
    Gallery: lazy(() => import('./curved-gallery/CurvedGallery.jsx').then((module) => ({ default: module.CurvedGallery }))),
    Preview: CurvedGalleryPreview,
    description: 'Walk through a curved corridor with your photos and videos on both walls.'
  },
  'orbit-gallery': {
    Gallery: lazy(() => import('./orbit-gallery/OrbitGallery.jsx').then((module) => ({ default: module.OrbitGallery }))),
    Preview: OrbitGalleryPreview,
    isDark: true,
    description: 'All your photos and videos around one point, each joined to it by a line.'
  },
  '3d-world-gallery': {
    Gallery: lazy(() => import('./world-gallery/WorldGallery.jsx').then((module) => ({ default: module.WorldGallery }))),
    Preview: WorldGalleryPreview,
    isDark: true,
    description: 'Explore a floating park in space, with your photos and videos glowing on its walls.'
  },
  'memory-book': {
    Gallery: lazy(() => import('./memory-book/MemoryBook.jsx').then((module) => ({ default: module.MemoryBook }))),
    Preview: MemoryBookPreview,
    isDark: true,
    hasEntrance: true,
    description: 'Open a travel scrapbook and turn its pages, with your photos and videos glued in between drawings.'
  }
};

export const getRenderer = (templateId) => TEMPLATE_RENDERERS[templateId] || null;
