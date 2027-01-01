function Icon({ size = 18, children }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

export const CameraIcon = (props) => (
  <Icon {...props}>
    <path d="m22 8-6 4 6 4V8Z" />
    <rect x="2" y="6" width="14" height="12" rx="2" />
  </Icon>
);
export const GalleryIcon = (props) => (
  <Icon {...props}>
    <rect x="3" y="3" width="18" height="18" rx="2" />
    <path d="m10 8.5 5 3.5-5 3.5z" />
  </Icon>
);
export const ReplaceIcon = (props) => (
  <Icon {...props}>
    <path d="M3 12a9 9 0 0 1 15.5-6.2L21 8" />
    <path d="M21 3v5h-5" />
    <path d="M21 12a9 9 0 0 1-15.5 6.2L3 16" />
    <path d="M3 21v-5h5" />
  </Icon>
);
export const PlayIcon = (props) => (
  <Icon {...props}>
    <path d="m7 4 12 8-12 8z" fill="currentColor" />
  </Icon>
);
export const PauseIcon = (props) => (
  <Icon {...props}>
    <path d="M8 5v14M16 5v14" strokeWidth="3.5" />
  </Icon>
);
export const DownloadIcon = (props) => (
  <Icon {...props}>
    <path d="M12 3v12m-5-5 5 5 5-5M4 21h16" />
  </Icon>
);
