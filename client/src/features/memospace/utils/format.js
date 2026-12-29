import { formatDisplayDate } from '../../../utils/date-utils.js';

export const formatTravelDate = (date) => formatDisplayDate(date, { month: 'long', day: 'numeric', year: 'numeric' });
export const formatMonth = (date) => formatDisplayDate(date, { month: 'short', year: 'numeric' });

export const countItems = (count) => `${count} ${count === 1 ? 'item' : 'items'}`;

/** Names a photo or video for people who cannot see it. */
export function describeMedia(media, index) {
  const kind = media.mediaType === 'video' ? 'Video' : 'Photo';
  return media.note ? `${kind} ${index + 1}: ${media.note}` : `${kind} ${index + 1}`;
}
