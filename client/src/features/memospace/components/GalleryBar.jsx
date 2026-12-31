import { Link } from 'react-router-dom';
import { ChevronLeftIcon } from '../../../components/common/Icons.jsx';
import { HideIcon, ShowIcon } from './MemoIcons.jsx';
import { MusicControl } from './MusicControl.jsx';

/**
 * All there is on top of a gallery and of an opened item: a way back and, if the item has a note
 * or audio, a button that hides them. A memory with background music also has a button for that.
 * Plain icons without boxes, so the photos have the screen.
 *
 * @param {{ backLabel: string, backTo?: string, onBack?: () => void, description?: { isHidden: boolean, onToggle: () => void },
 *   music?: object }} props - `music` is what `useMusicPlayer` returns
 */
export function GalleryBar({ backLabel, backTo, onBack, description, music }) {
  const icon = <ChevronLeftIcon size={30} />;
  return (
    <div className="gallery-bar">
      {backTo ? (
        <Link to={backTo} className="gallery-bar__icon" aria-label={backLabel}>
          {icon}
        </Link>
      ) : (
        <button type="button" className="gallery-bar__icon" aria-label={backLabel} onClick={onBack}>
          {icon}
        </button>
      )}
      <div className="gallery-bar__group">
        {music?.player && <MusicControl music={music} />}
        {description && (
          <button
            type="button"
            className="gallery-bar__icon"
            aria-label={description.isHidden ? 'Show description' : 'Hide description'}
            onClick={description.onToggle}
          >
            {description.isHidden ? <ShowIcon size={26} /> : <HideIcon size={26} />}
          </button>
        )}
      </div>
    </div>
  );
}
