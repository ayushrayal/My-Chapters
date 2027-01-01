function HabitIcon({ size = 16, children, ...props }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.25"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {children}
    </svg>
  );
}

/** Build: growing upwards */
export const SproutIcon = (props) => (
  <HabitIcon {...props}>
    <path d="M12 21v-9" />
    <path d="M12 12c0-4 3-6 8-6 0 4-3 6-8 6Z" />
    <path d="M12 15c0-3-2.5-5-8-5 0 3.5 3 5 8 5Z" />
  </HabitIcon>
);

/** Quit: a stop sign */
export const StopIcon = (props) => (
  <HabitIcon {...props}>
    <circle cx="12" cy="12" r="9" />
    <path d="m5.7 5.7 12.6 12.6" />
  </HabitIcon>
);

export const FlameIcon = (props) => (
  <HabitIcon {...props}>
    <path d="M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-2 1-3.5 2-4.5 0 1.5 1 2.5 2 2.5 1.5 0 2-1 2-3s-1-3.5 0-6Z" />
  </HabitIcon>
);
