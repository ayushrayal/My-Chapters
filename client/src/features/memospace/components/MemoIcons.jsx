function Icon({ size = 18, children }) {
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
    >
      {children}
    </svg>
  );
}

export const PhotosIcon = (props) => (
  <Icon {...props}>
    <path d="M18 22H4a2 2 0 0 1-2-2V6" />
    <path d="m22 13-1.3-1.3a2.4 2.4 0 0 0-3.4 0L11 18" />
    <circle cx="12" cy="8" r="2" />
    <rect width="16" height="16" x="6" y="2" rx="2" />
  </Icon>
);
export const PlayIcon = (props) => (
  <Icon {...props}>
    <path d="m7 4 13 8-13 8z" fill="currentColor" />
  </Icon>
);
export const NoteIcon = (props) => (
  <Icon {...props}>
    <path d="M4 5h16M4 12h16M4 19h9" />
  </Icon>
);
export const AudioIcon = (props) => (
  <Icon {...props}>
    <path d="M9 18V5l12-2v13" />
    <circle cx="6" cy="18" r="3" />
    <circle cx="18" cy="16" r="3" />
  </Icon>
);
export const UploadIcon = (props) => (
  <Icon {...props}>
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    <path d="m17 8-5-5-5 5M12 3v12" />
  </Icon>
);
export const ZoomInIcon = (props) => (
  <Icon {...props}>
    <circle cx="11" cy="11" r="8" />
    <path d="m21 21-4.3-4.3M11 8v6M8 11h6" />
  </Icon>
);
export const ZoomOutIcon = (props) => (
  <Icon {...props}>
    <circle cx="11" cy="11" r="8" />
    <path d="m21 21-4.3-4.3M8 11h6" />
  </Icon>
);
export const ListIcon = (props) => (
  <Icon {...props}>
    <rect x="3" y="3" width="7" height="8" />
    <rect x="14" y="3" width="7" height="5" />
    <rect x="14" y="12" width="7" height="9" />
    <rect x="3" y="15" width="7" height="6" />
  </Icon>
);
export const CorridorIcon = (props) => (
  <Icon {...props}>
    <path d="M3 3v18M21 3v18M3 7c6 1 12 1 18-3M3 17c6-1 12-1 18 3" />
  </Icon>
);
