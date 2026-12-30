import { CanvasTexture, SRGBColorSpace } from 'three';

const WIDTH = 208;
const HEIGHT = 104;
export const LABEL_ASPECT = WIDTH / HEIGHT;

/** The small plate beside a picture: its number, and the start of its note. */
export function createLabelTexture(number, note) {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const context = canvas.getContext('2d');
  context.fillStyle = '#343748';
  context.fillRect(0, 0, WIDTH, HEIGHT);
  context.textBaseline = 'middle';
  context.fillStyle = '#FFFFFF';
  context.font = '700 40px Inter, Outfit, sans-serif';
  context.fillText(String(number).padStart(2, '0'), 14, note ? 32 : HEIGHT / 2);
  if (note) {
    context.font = '500 24px Inter, Outfit, sans-serif';
    context.fillStyle = '#C9CEE8';
    context.beginPath();
    context.rect(0, 0, WIDTH - 12, HEIGHT);
    context.clip();
    context.fillText(note.replace(/\s+/g, ' ').slice(0, 40), 14, 74);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}
