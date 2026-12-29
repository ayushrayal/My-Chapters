import { formatDisplayDate } from '../../../utils/date-utils.js';

export const formatTravelDate = (date) => formatDisplayDate(date, { month: 'long', day: 'numeric', year: 'numeric' });
export const formatMonth = (date) => formatDisplayDate(date, { month: 'short', year: 'numeric' });

/** 75 seconds as 1:15. */
export function formatTime(seconds) {
  const total = Math.floor(seconds || 0);
  const minutes = Math.floor(total / 60);
  const rest = String(total % 60).padStart(2, '0');
  return minutes < 60 ? `${minutes}:${rest}` : `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}:${rest}`;
}

export const countItems = (count) => `${count} ${count === 1 ? 'item' : 'items'}`;

/** Names a photo or video for people who cannot see it. */
export function describeMedia(media, index) {
  const kind = media.mediaType === 'video' ? 'Video' : 'Photo';
  return media.note ? `${kind} ${index + 1}: ${media.note}` : `${kind} ${index + 1}`;
}
