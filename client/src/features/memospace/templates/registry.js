import { lazy } from 'react';
import { CurvedGalleryPreview } from './curved-gallery/CurvedGalleryPreview.jsx';

/**
 * Renderers for the gallery templates the server offers, by template type. To add a template,
 * register it in `server/src/constants/memospace.js` and here.
 *
 * `Gallery` receives:
 * - memory, media (loaded so far, in order), total, hasMore, onLoadMore()
 * - openId: the item shown in the viewer, which covers the gallery, or null
 * - onOpen(id): opens an item in the viewer
 * - onMediaError(): a picture could not be loaded; the page asks the server for new links
 * - onUnavailable(): this browser cannot show the template; the page falls back to the list
 */
export const TEMPLATE_RENDERERS = {
  'curved-gallery': {
    Gallery: lazy(() => import('./curved-gallery/CurvedGallery.jsx').then((module) => ({ default: module.CurvedGallery }))),
    Preview: CurvedGalleryPreview,
    description: 'Walk through a curved corridor with your photos and videos on both walls.'
  }
};

export const getRenderer = (templateId) => TEMPLATE_RENDERERS[templateId] || null;
