import { CanvasTexture, SRGBColorSpace } from 'three';

const NAVY = '#252943';
const WHITE = '#FFFFFF';
const LIME = '#E3FF3B';
const HEADING = '"Plus Jakarta Sans", Outfit, sans-serif';
const BODY = 'Inter, Outfit, sans-serif';

function draw(width, height, paint) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  paint(canvas.getContext('2d'));
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function truncate(context, text, maxWidth) {
  if (context.measureText(text).width <= maxWidth) return text;
  let end = text.length;
  while (end > 0 && context.measureText(`${text.slice(0, end).trimEnd()}…`).width > maxWidth) end -= 1;
  return `${text.slice(0, end).trimEnd()}…`;
}

function wrap(context, text, maxWidth, maxLines) {
  const lines = [''];
  for (const word of text.split(/\s+/)) {
    const line = lines.at(-1) ? `${lines.at(-1)} ${word}` : word;
    if (context.measureText(line).width <= maxWidth || !lines.at(-1)) lines[lines.length - 1] = line;
    else lines.push(word);
  }
  const shown = lines.slice(0, maxLines);
  if (lines.length > maxLines) shown[maxLines - 1] = `${shown[maxLines - 1]} ${lines[maxLines]}`;
  return shown.map((line) => truncate(context, line, maxWidth));
}

/** The panel at the start of the corridor: title, note, date and size of the memory. */
export function createBoardTexture({ title, description, date, count }, aspect) {
  const width = 1024;
  const height = Math.round(width / aspect);
  const margin = 84;
  return draw(width, height, (context) => {
    context.fillStyle = WHITE;
    context.fillRect(0, 0, width, height);
    context.fillStyle = NAVY;
    context.textBaseline = 'top';

    const titleHeight = height * (description ? 0.42 : 0.6);
    let size = 168;
    let lines;
    do {
      size -= 8;
      context.font = `800 ${size}px ${HEADING}`;
      lines = wrap(context, title.toUpperCase(), width - margin * 2, 4);
    } while (size > 72 && (lines.length * size * 1.02 > titleHeight || lines.some((line) => line.endsWith('…'))));
    lines.forEach((line, index) => context.fillText(line, margin, margin + index * size * 1.02));

    if (description) {
      const top = margin + lines.length * size * 1.02 + 20;
      const available = height - margin - (date ? 190 : 70) - top;
      context.font = `500 42px ${BODY}`;
      const text = wrap(context, description, width - margin * 2, Math.max(1, Math.min(4, Math.floor(available / 56))));
      text.forEach((line, index) => context.fillText(line, margin, top + index * 56));
    }

    const footer = height - margin;
    context.textBaseline = 'alphabetic';
    context.font = `600 44px ${BODY}`;
    context.fillText(count, margin, footer);
    if (date) {
      context.font = `700 46px ${BODY}`;
      const label = context.measureText(date).width + 48;
      context.fillStyle = LIME;
      context.fillRect(margin, footer - 158, label, 80);
      context.strokeStyle = NAVY;
      context.lineWidth = 6;
      context.strokeRect(margin, footer - 158, label, 80);
      context.fillStyle = NAVY;
      context.fillText(date, margin + 24, footer - 102);
    }
  });
}

export const NOTE_ASPECT = 9;

/** The start of a note, hung under its picture like a museum label. */
export function createNoteTexture(note) {
  const width = 900;
  const height = width / NOTE_ASPECT;
  return draw(width, height, (context) => {
    context.font = `600 46px ${BODY}`;
    context.textBaseline = 'middle';
    context.fillStyle = NAVY;
    context.fillText(truncate(context, note.replace(/\s+/g, ' '), width - 4), 0, height / 2);
  });
}

/** Marks a video, so it is recognised before it starts to move. */
export function createPlayTexture() {
  return draw(128, 128, (context) => {
    context.fillStyle = LIME;
    context.fillRect(0, 0, 128, 128);
    context.strokeStyle = NAVY;
    context.lineWidth = 12;
    context.strokeRect(6, 6, 116, 116);
    context.fillStyle = NAVY;
    context.beginPath();
    context.moveTo(46, 36);
    context.lineTo(96, 64);
    context.lineTo(46, 92);
    context.fill();
  });
}

export function createUnavailableTexture() {
  return draw(512, 384, (context) => {
    context.fillStyle = '#F5F7FB';
    context.fillRect(0, 0, 512, 384);
    context.fillStyle = NAVY;
    context.textAlign = 'center';
    context.font = `700 36px ${BODY}`;
    context.fillText('Could not load', 256, 186);
    context.font = `500 26px ${BODY}`;
    context.fillText('Tap to try again', 256, 230);
  });
}
