/** Drawing of the open scrapbook for the template picker. */
export function MemoryBookPreview() {
  const ink = { stroke: '#252943', strokeWidth: 2, strokeLinejoin: 'round' };
  return (
    <svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="320" height="180" fill="#4A5580" />
      <path d="M66 40 H270 V166 H66 Z" fill="#37406A" />
      <path d="M50 26 Q50 22 54 22 L160 28 L266 22 Q270 22 270 26 V152 Q270 156 266 156 L160 150 L54 156 Q50 156 50 152 Z" fill="#D2694A" {...ink} />
      <path d="M57 30 Q57 26 61 26 L160 32 V146 L61 152 Q57 152 57 148 Z" fill="#F8EFDA" {...ink} />
      <path d="M263 30 Q263 26 259 26 L160 32 V146 L259 152 Q263 152 263 148 Z" fill="#F8EFDA" {...ink} />
      <path d="M160 32 V146" stroke="#252943" strokeWidth="2" />
      <g transform="rotate(-5 98 62)">
        <rect x="70" y="42" width="58" height="42" fill="#FFFFFF" {...ink} />
        <rect x="75" y="47" width="48" height="32" fill="#33A4FA" />
        <path d="M75 79 L90 60 L101 71 L108 64 L123 79 Z" fill="#168B68" />
      </g>
      <g transform="rotate(4 126 113)">
        <rect x="104" y="94" width="42" height="42" fill="#FFFFFF" {...ink} />
        <rect x="109" y="99" width="32" height="27" fill="#F6B93B" />
        <circle cx="125" cy="112" r="7" fill="#D2694A" />
      </g>
      <g transform="rotate(4 212 66)">
        <rect x="176" y="42" width="72" height="50" fill="#FFFFFF" {...ink} />
        <rect x="181" y="47" width="62" height="40" fill="#3A4EFB" />
        <path d="M181 87 L203 62 L217 77 L226 69 L243 87 Z" fill="#E3FF3B" />
      </g>
      <g transform="rotate(-4 234 122)">
        <rect x="216" y="102" width="36" height="38" fill="#FFFFFF" {...ink} />
        <rect x="221" y="107" width="26" height="24" fill="#168B68" />
      </g>
      <path d="M86 38 L108 35 L109 42 L87 45 Z M200 38 L222 40 L221 47 L199 45 Z" fill="#E3FF3B" opacity="0.9" />
      <g transform="translate(82 118)" {...ink} strokeWidth="1.4">
        {[0, 45, 90, 135, 180, 225, 270, 315].map((angle) => (
          <ellipse key={angle} cx="0" cy="-10" rx="4.5" ry="8" fill="#F6B93B" transform={`rotate(${angle})`} />
        ))}
        <circle r="6" fill="#6B3F26" />
      </g>
      <path d="M172 128 C180 114 192 112 200 122" fill="none" stroke="#252943" strokeWidth="2" strokeLinecap="round" strokeDasharray="1 5" />
      <path d="M205 114 L190 118 L196 122 L198 129 Z" fill="#33A4FA" {...ink} strokeWidth="1.4" />
    </svg>
  );
}
