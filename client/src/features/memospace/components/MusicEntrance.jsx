import { Button } from '../../../components/common/Button.jsx';
import { AudioIcon } from './MemoIcons.jsx';

/**
 * Lies over a gallery until the visitor enters it. Browsers only allow sound after a click, and
 * nobody should be surprised by music. Only shown for a memory that has some.
 */
export function MusicEntrance({ title, onEnter }) {
  return (
    <div className="music-entrance">
      <div className="music-entrance__card">
        <p className="music-entrance__title">{title}</p>
        <Button size="lg" variant="lime" onClick={onEnter} autoFocus>
          <AudioIcon size={20} />
          Start Exploring
        </Button>
      </div>
    </div>
  );
}
