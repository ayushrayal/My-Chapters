import { CheckIcon, MoonIcon, SunIcon } from '../../../components/common/Icons.jsx';
import { useTheme } from '../../../lib/theme.js';

const OPTIONS = [
  { id: 'light', label: 'Light', icon: SunIcon },
  { id: 'dark', label: 'Dark', icon: MoonIcon }
];
const ARROWS = { ArrowLeft: 'light', ArrowUp: 'light', ArrowRight: 'dark', ArrowDown: 'dark' };

/** Chooses the theme of the whole app. Applies at once and is remembered in this browser. */
export function ThemeSwitch() {
  const [theme, setTheme] = useTheme();

  const handleKeyDown = (event) => {
    const next = ARROWS[event.key];
    if (!next) return;
    event.preventDefault();
    setTheme(next);
    event.currentTarget.querySelector(`[data-option="${next}"]`).focus();
  };

  return (
    <div className="theme-switch" role="radiogroup" aria-label="Theme" onKeyDown={handleKeyDown}>
      {OPTIONS.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          type="button"
          role="radio"
          data-option={id}
          aria-checked={theme === id}
          tabIndex={theme === id ? 0 : -1}
          className={`theme-switch__option ${theme === id ? 'theme-switch__option--on' : ''}`}
          onClick={() => setTheme(id)}
        >
          <span className="theme-switch__preview" data-theme={id} aria-hidden="true">
            <span className="theme-switch__card">
              <i />
              <i />
              <i />
            </span>
            <span className="theme-switch__swatches">
              <i />
              <i />
              <i />
              <i />
            </span>
          </span>
          <span className="theme-switch__label">
            <Icon size={18} />
            {label}
            {theme === id && <CheckIcon size={18} />}
          </span>
        </button>
      ))}
    </div>
  );
}
