/** Drawing of the floating park for the template picker. */
export function WorldGalleryPreview() {
  return (
    <svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="320" height="180" fill="#3322B4" />
      <path d="M200 0 H320 V180 H250 C290 120 250 60 200 0 Z" fill="#3A4EFB" />
      <path d="M62 154 L98 92 H232 L258 154 L236 160 L210 172 L150 164 L104 174 Z" fill="#12131D" />
      <path d="M62 154 V126 L98 70 H232 L258 126 V154 L232 98 H98 Z" fill="#1D1F2E" />
      {[
        [106, '#33A4FA'],
        [126, '#FFFFFF'],
        [146, '#E3FF3B'],
        [180, '#DC2626'],
        [200, '#33A4FA'],
        [218, '#FFFFFF']
      ].map(([x, color]) => (
        <rect key={x} x={x} y="77" width="11" height="14" fill={color} />
      ))}
      <path d="M70 124 L77 113 V128 L70 140 Z" fill="#E3FF3B" />
      <path d="M82 105 L89 94 V108 L82 119 Z" fill="#3A4EFB" />
      <path d="M250 124 L243 111 V126 L250 140 Z" fill="#168B68" />
      <ellipse cx="164" cy="128" rx="22" ry="7" fill="#33A4FA" />
      <path d="M160 60 H168 L171 128 H157 Z" fill="#CFF3FF" />
      <path d="M128 30 L164 66 L200 30 Z" fill="#12131D" />
      <ellipse cx="164" cy="30" rx="36" ry="9" fill="#168B68" />
      <path d="M152 28 V16 M174 28 V14" stroke="#12131D" strokeWidth="3" />
      <path d="M143 16 L152 4 L161 16 L152 21 Z M165 13 L174 1 L184 13 L174 19 Z" fill="#168B68" />
      <path d="M48 52 L58 46 L64 56 L54 62 Z M268 44 L282 40 L286 52 L272 56 Z M86 34 L92 32 L94 39 L87 40 Z M34 112 L42 108 L44 117 Z" fill="#12131D" />
    </svg>
  );
}
