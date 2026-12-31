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
export const PauseIcon = (props) => (
  <Icon {...props}>
    <path d="M6 4h4v16H6zM14 4h4v16h-4z" fill="currentColor" strokeWidth="1" />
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
export const AudioOffIcon = (props) => (
  <Icon {...props}>
    <path d="M9 13v5M9 5.7V5l12-2v11M3 3l18 18" />
    <circle cx="6" cy="18" r="3" />
    <path d="M18.4 13a3 3 0 0 1 2.5 3.8" />
  </Icon>
);
export const UploadIcon = (props) => (
  <Icon {...props}>
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    <path d="m17 8-5-5-5 5M12 3v12" />
  </Icon>
);
export const ShowIcon = (props) => (
  <Icon {...props}>
    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
    <circle cx="12" cy="12" r="3" />
  </Icon>
);
export const HideIcon = (props) => (
  <Icon {...props}>
    <path d="M10 5.2A9.8 9.8 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-2.6 3.5M6.5 6.6A16.5 16.5 0 0 0 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6" />
    <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2M3 3l18 18" />
  </Icon>
);
