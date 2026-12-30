/**
 * The drawings of the scrapbook. Each fits into a circle of 50 around (50, 50), which is how much
 * space the page layout keeps free for it. Flat fills and navy outlines, as in the rest of the app;
 * `currentColor` is the ink of the paper it lies on.
 */
const INK = '#252943';
const SUN = '#F6B93B';
const EARTH = '#D2694A';
const LEAF = '#4F8A5B';
const SKY = '#6FB4DE';
const CREAM = '#FFF8E8';
const BLUSH = '#F2A79D';

const outline = { stroke: INK, strokeWidth: 2.4, strokeLinejoin: 'round', strokeLinecap: 'round' };
const doodle = { fill: 'none', stroke: 'currentColor', strokeWidth: 3.6, strokeLinejoin: 'round', strokeLinecap: 'round' };
/** The white edge of a paper sticker, drawn under its shape. */
const dieCut = { fill: '#FFFFFF', stroke: '#FFFFFF', strokeWidth: 10, strokeLinejoin: 'round' };

const ring = (count, offset = 0) => Array.from({ length: count }, (_, index) => (index * 360) / count + offset);

function Sunflower() {
  return (
    <>
      <circle cx="50" cy="50" r="42" {...dieCut} strokeWidth="6" />
      {ring(14, 13).map((angle) => (
        <path key={angle} d="M50 50 C41 30 45 14 50 9 C55 14 59 30 50 50 Z" fill="#E59A24" transform={`rotate(${angle} 50 50)`} {...outline} strokeWidth="1.8" />
      ))}
      {ring(14).map((angle) => (
        <path key={angle} d="M50 50 C42 32 45 19 50 13 C55 19 58 32 50 50 Z" fill={SUN} transform={`rotate(${angle} 50 50)`} {...outline} strokeWidth="1.8" />
      ))}
      <circle cx="50" cy="50" r="15.5" fill="#6B3F26" {...outline} />
      {ring(10).map((angle) => (
        <circle key={angle} cx="50" cy="39.5" r="1.7" fill="#C98A45" transform={`rotate(${angle} 50 50)`} />
      ))}
      {ring(6, 20).map((angle) => (
        <circle key={angle} cx="50" cy="44.5" r="1.6" fill="#C98A45" transform={`rotate(${angle} 50 50)`} />
      ))}
    </>
  );
}

function Daisy() {
  return (
    <>
      {ring(9).map((angle) => (
        <ellipse key={angle} cx="50" cy="24" rx="10" ry="19" fill="#FFFFFF" transform={`rotate(${angle} 50 50)`} {...outline} />
      ))}
      <circle cx="50" cy="50" r="13" fill={SUN} {...outline} />
    </>
  );
}

function Plane() {
  return (
    <>
      <path d="M8 66 C18 84 38 82 38 70 C38 60 24 62 27 73 C30 84 48 78 55 62" {...doodle} strokeWidth="2.6" strokeDasharray="1 6.5" />
      <g transform="rotate(-24 62 42)">
        <path d="M28 42 C28 36 33 35 38 35 H52 L44 14 H53 L68 35 H84 C91 35 94 39 94 42 C94 45 91 49 84 49 H68 L53 70 H44 L52 49 H38 L31 58 H25 L28 42 L25 26 H31 L37 35" {...dieCut} strokeWidth="7" />
        <path d="M50 37 L44 14 H53 L70 37 Z" fill={SKY} {...outline} />
        <path d="M50 47 L44 70 H53 L70 47 Z" fill={SKY} {...outline} />
        <path d="M34 38 L25 26 H31 L42 37 Z M34 46 L25 58 H31 L42 47 Z" fill={EARTH} {...outline} />
        <path d="M30 42 C30 37 35 35 40 35 H84 C91 35 94 39 94 42 C94 45 91 49 84 49 H40 C35 49 30 47 30 42 Z" fill={CREAM} {...outline} />
        <path d="M83 36 C81 40 81 44 83 48" fill="none" {...outline} />
        <path d="M46 42 H47 M54 42 H55 M62 42 H63 M70 42 H71" {...outline} strokeWidth="3.4" />
      </g>
    </>
  );
}

function Stamp() {
  return (
    <>
      {/* Round dots along the edge look like the perforation */}
      <path d="M20 13 H80 V87 H20 Z" fill="#FFFFFF" stroke="#FFFFFF" strokeWidth="6" strokeLinecap="round" strokeDasharray="0 7.44" />
      <path d="M26 19 H74 V81 H26 Z" fill={SKY} {...outline} />
      <circle cx="62" cy="33" r="7" fill={SUN} {...outline} strokeWidth="2" />
      <path d="M26 66 L42 39 L54 58 L61 48 L74 67 V81 H26 Z" fill="#7C8FB5" {...outline} />
      <path d="M36 49 L42 39 L48 48.5 L44 47 L41 51 Z" fill="#FFFFFF" {...outline} strokeWidth="1.8" />
      <path d="M26 71 C38 63 50 76 74 66 V81 H26 Z" fill={LEAF} {...outline} />
    </>
  );
}

function Camera() {
  return (
    <>
      <path d="M12 32 H32 L38 22 H62 L68 32 H88 V76 H12 Z" {...dieCut} strokeWidth="8" />
      <path d="M33 33 L38 22 H62 L67 33 Z" fill={INK} {...outline} />
      <rect x="12" y="32" width="76" height="44" rx="7" fill={EARTH} {...outline} />
      <path d="M12 42 H88 M12 66 H88" {...outline} />
      <circle cx="50" cy="54" r="17" fill={CREAM} {...outline} />
      <circle cx="50" cy="54" r="10.5" fill={SKY} {...outline} />
      <path d="M45 51 C46 48 49 47 51 47" fill="none" stroke="#FFFFFF" strokeWidth="2.6" strokeLinecap="round" />
      <rect x="71" y="35.5" width="10" height="5" rx="1.5" fill={SUN} {...outline} strokeWidth="1.8" />
    </>
  );
}

function MapPiece() {
  return (
    <>
      <path d="M14 26 L38 20 L62 28 L86 21 V73 L62 80 L38 72 L14 78 Z" {...dieCut} strokeWidth="8" />
      <path d="M14 26 L38 20 L62 28 L86 21 V73 L62 80 L38 72 L14 78 Z" fill="#CFE3B8" {...outline} />
      <path d="M38 20 L62 28 V80 L38 72 Z" fill="#E4EFCF" />
      <path d="M15 60 C26 50 32 66 44 58 C56 49 64 62 85 50 V60 C66 70 58 60 46 67 C34 73 26 60 15 69 Z" fill={SKY} />
      <path d="M38 20 V72 M62 28 V80" {...outline} strokeWidth="1.8" fill="none" />
      <path d="M14 26 L38 20 L62 28 L86 21 V73 L62 80 L38 72 L14 78 Z" fill="none" {...outline} />
      <path d="M24 42 C32 34 40 46 48 41 C54 37 58 38 66 46" fill="none" stroke={EARTH} strokeWidth="3" strokeLinecap="round" strokeDasharray="0.5 6" />
      <path d="M70 48 C61 38 62 27 70 27 C78 27 79 38 70 48 Z" fill={EARTH} {...outline} />
      <circle cx="70" cy="35" r="2.8" fill="#FFFFFF" />
    </>
  );
}

function Suitcase() {
  return (
    <>
      <path d="M38 30 V18 H62 V30 H86 V80 H14 V30 Z" {...dieCut} strokeWidth="8" />
      <path d="M39 30 V20 C39 18 40 17 42 17 H58 C60 17 61 18 61 20 V30" fill="none" {...outline} strokeWidth="4.5" />
      <rect x="14" y="29" width="72" height="51" rx="7" fill={SUN} {...outline} />
      <path d="M27 29 V80 M73 29 V80" {...outline} strokeWidth="5" stroke="#8A5530" />
      <path d="M40 48 L50 42 L60 48 V62 L50 68 L40 62 Z" fill={EARTH} {...outline} />
      <path d="M45 57 L50 49 L55 57 Z" fill={CREAM} />
    </>
  );
}

function Compass() {
  return (
    <>
      <circle cx="50" cy="52" r="38" {...dieCut} strokeWidth="7" />
      <circle cx="50" cy="14" r="6" fill="none" {...outline} strokeWidth="3.5" />
      <circle cx="50" cy="54" r="34" fill={SUN} {...outline} />
      <circle cx="50" cy="54" r="26" fill={CREAM} {...outline} />
      <path d="M50 32 V36 M50 72 V76 M28 54 H32 M68 54 H72" {...outline} />
      <path d="M62 40 L54 58 L46 50 Z" fill={EARTH} {...outline} strokeWidth="2" />
      <path d="M38 68 L54 58 L46 50 Z" fill={SKY} {...outline} strokeWidth="2" />
    </>
  );
}

function Mountain() {
  return (
    <>
      <circle cx="50" cy="50" r="42" {...dieCut} strokeWidth="6" />
      <circle cx="50" cy="50" r="40" fill="#F7D9B0" {...outline} />
      <circle cx="50" cy="37" r="11" fill={EARTH} {...outline} />
      <path d="M12 62 L33 38 L45 53 L58 34 L88 62 C84 79 68 90 50 90 C32 90 16 79 12 62 Z" fill="#5D7CA6" {...outline} />
      <path d="M26 46 L33 38 L39.5 46 L34 44 L31 48 Z M50 45.5 L58 34 L69 44.5 L61 42 L57 47 Z" fill="#FFFFFF" {...outline} strokeWidth="1.8" />
      <path d="M12.5 65 C30 58 44 74 87 64 C82 80 67 90 50 90 C33 90 17 80 12.5 65 Z" fill={LEAF} {...outline} />
      <path d="M31 80 V70 L26 74 M31 70 L36 74 M66 82 V72 L61 76 M66 72 L71 76" fill="none" {...outline} strokeWidth="2" />
    </>
  );
}

const Star = () => <path d="M50 10 L61 37 L90 39 L68 58 L75 86 L50 70 L25 86 L32 58 L10 39 L39 37 Z" fill={SUN} {...outline} strokeWidth="4" />;
const Heart = () => <path d="M50 84 C18 62 10 44 17 30 C25 16 43 19 50 34 C57 19 75 16 83 30 C90 44 82 62 50 84 Z" fill={EARTH} {...outline} strokeWidth="4" />;
const Cloud = () => <path d="M26 70 C10 70 8 50 24 48 C24 30 48 26 54 40 C66 30 82 42 76 52 C92 54 90 70 76 70 Z" fill="#FFFFFF" {...outline} strokeWidth="3.6" />;

function LeafSprig() {
  return (
    <>
      <path d="M50 92 C48 66 50 40 56 12" {...doodle} />
      {[
        [51, 72, -58],
        [49, 60, 52],
        [51, 48, -56],
        [51, 36, 50]
      ].map(([x, y, angle]) => (
        <path key={y} d={`M${x} ${y} c-9 -8 -9 -20 0 -28 c9 8 9 20 0 28 Z`} transform={`rotate(${angle} ${x} ${y})`} fill={LEAF} {...outline} />
      ))}
      <path d="M56 14 c-7 -3 -8 -6 -4 -9 c6 -1 8 3 4 9 Z" fill={LEAF} {...outline} strokeWidth="2" />
    </>
  );
}

function Sun() {
  return (
    <>
      {ring(10).map((angle) => (
        <path key={angle} d="M50 20 V8" {...doodle} strokeWidth="4.5" transform={`rotate(${angle} 50 50)`} />
      ))}
      <circle cx="50" cy="50" r="23" fill={SUN} {...outline} strokeWidth="3.2" />
      <path d="M42 46 V47 M58 46 V47" {...outline} strokeWidth="5" />
      <path d="M41 55 C45 62 55 62 59 55" fill="none" {...outline} strokeWidth="3.2" />
      <path d="M36 54 H37 M63 54 H64" stroke={BLUSH} strokeWidth="5" strokeLinecap="round" />
    </>
  );
}

// Points to the right. The layout turns it towards a photo.
const Arrow = () => <path d="M9 36 C20 66 34 70 41 56 C47 43 30 38 31 53 C32 70 62 68 88 48 M72 42 L89 47.5 L82 64" {...doodle} strokeWidth="4.5" />;

function Stars() {
  const sparkle = (x, y, size) => <path d={`M${x} ${y - size} Q${x} ${y} ${x + size} ${y} Q${x} ${y} ${x} ${y + size} Q${x} ${y} ${x - size} ${y} Q${x} ${y} ${x} ${y - size} Z`} fill="currentColor" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" />;
  return (
    <>
      {sparkle(40, 56, 27)}
      {sparkle(74, 28, 15)}
      {sparkle(75, 74, 10)}
    </>
  );
}

/** A round postmark with the month of the trip. */
function Postmark({ text }) {
  return (
    <g fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round">
      <circle cx="50" cy="50" r="39" />
      <circle cx="50" cy="50" r="32" strokeWidth="1.6" />
      <path d="M22 38 H78 M22 62 H78" strokeWidth="1.8" />
      <text x="50" y="56.5" textAnchor="middle" fill="currentColor" stroke="none" className="memory-book__postmark">
        {text}
      </text>
      <path d="M50 24 l2 4.5 5 .5 -3.7 3.2 1.2 4.8 -4.5 -2.6 -4.5 2.6 1.2 -4.8 -3.7 -3.2 5 -.5 Z M41 72 H59" strokeWidth="1.8" />
    </g>
  );
}

const DRAWINGS = {
  sunflower: Sunflower,
  daisy: Daisy,
  plane: Plane,
  stamp: Stamp,
  camera: Camera,
  map: MapPiece,
  suitcase: Suitcase,
  compass: Compass,
  mountain: Mountain,
  star: Star,
  heart: Heart,
  cloud: Cloud,
  leaf: LeafSprig,
  sun: Sun,
  arrow: Arrow,
  stars: Stars,
  postmark: Postmark
};

export function Sticker({ kind, text, className = '', ...props }) {
  const Drawing = DRAWINGS[kind];
  return (
    <svg viewBox="0 0 100 100" className={`memory-book__sticker ${className}`} {...props} aria-hidden="true">
      <Drawing text={text} />
    </svg>
  );
}
