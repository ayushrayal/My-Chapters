import { HABIT_TYPES } from '../utils/habits.js';
import { SproutIcon, StopIcon } from './HabitIcons.jsx';

export const TYPE_ICONS = { BUILD: SproutIcon, QUIT: StopIcon };

export function TypeTag({ type }) {
  const Icon = TYPE_ICONS[type];
  return (
    <span className={`habit-type habit-type--${type.toLowerCase()}`}>
      <Icon size={13} />
      {HABIT_TYPES[type].label}
    </span>
  );
}
