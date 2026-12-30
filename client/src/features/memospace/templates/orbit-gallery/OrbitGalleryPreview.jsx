const NODES = [
  [44, 46, 24, 32, '#33A4FA'],
  [92, 26, 30, 20, '#E3FF3B'],
  [104, 92, 26, 34, '#3A4EFB'],
  [52, 128, 28, 22, '#168B68'],
  [142, 146, 24, 32, '#E3FF3B'],
  [150, 34, 22, 28, '#FFFFFF'],
  [212, 40, 26, 34, '#3A4EFB'],
  [222, 104, 34, 26, '#33A4FA'],
  [198, 150, 26, 26, '#FFFFFF'],
  [272, 66, 24, 30, '#168B68'],
  [276, 138, 26, 34, '#33A4FA']
];

/** Drawing of the orbit for the template picker. */
export function OrbitGalleryPreview() {
  return (
    <svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="320" height="180" fill="#0D0E16" />
      <g stroke="#DEE0ED" strokeWidth="1" opacity="0.5">
        {NODES.map(([x, y]) => (
          <path key={`${x}-${y}`} d={`M164 90 L${x} ${y}`} />
        ))}
      </g>
      {NODES.map(([x, y, width, height, color]) => (
        <rect key={`${x}-${y}`} x={x - width / 2} y={y - height / 2} width={width} height={height} fill={color} />
      ))}
      <circle cx="164" cy="90" r="4" fill="#FFFFFF" />
    </svg>
  );
}
