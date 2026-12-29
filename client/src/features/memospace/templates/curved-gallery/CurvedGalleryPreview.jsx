/** Drawing of the corridor for the template picker. */
export function CurvedGalleryPreview() {
  return (
    <svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="320" height="180" fill="#FFFFFF" />
      <path d="M78 44 C150 44 236 28 320 -8 V-20 H78 Z" fill="#F5F7FB" />
      <path d="M78 124 C150 122 232 142 292 180 H50 C68 164 78 146 78 124 Z" fill="#DEE0ED" />
      <path d="M-4 -4 H78 V124 C78 146 68 164 50 184 H-4 Z" fill="#F5F7FB" />
      <g fill="none" stroke="#252943" strokeWidth="2.5">
        <path d="M78 44 C150 44 236 28 320 -8" />
        <path d="M78 124 C150 122 232 142 292 184" />
        <path d="M78 -4 V124 C78 146 68 164 50 184" />
      </g>
      <g stroke="#252943" strokeWidth="2.5" strokeLinejoin="round">
        <path d="M96 68 L116 67 V98 L96 98 Z" fill="#33A4FA" />
        <path d="M132 65 L158 63 V101 L132 99 Z" fill="#E3FF3B" />
        <path d="M178 60 L212 55 V109 L178 104 Z" fill="#3A4EFB" />
        <path d="M238 49 L292 38 V128 L238 115 Z" fill="#168B68" />
        <path d="M14 36 L52 48 V114 L14 126 Z" fill="#33A4FA" />
      </g>
    </svg>
  );
}
