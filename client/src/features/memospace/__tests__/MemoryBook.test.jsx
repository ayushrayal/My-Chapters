import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../../../context/ToastContext.jsx';
import * as authHook from '../../auth/hooks/useAuth.js';
import { MemoryCreate } from '../pages/MemoryCreate.jsx';
import { MemoryEdit } from '../pages/MemoryEdit.jsx';
import { MemoryGallery } from '../pages/MemoryGallery.jsx';
import { memospaceApi } from '../services/memospace.api.js';
import { BookStage } from '../templates/memory-book/book-stage.js';

vi.mock('../services/memospace.api.js');
vi.mock('../templates/memory-book/book-stage.js');

const template = (id, name) => ({ id, type: id, name, defaultName: name, isActive: true });
const TEMPLATES = [template('curved-gallery', 'Curved Gallery'), template('orbit-gallery', 'Orbit Gallery'), template('3d-world-gallery', '3D World Gallery'), template('memory-book', 'My Scrapbook')];
const url = (name) => `https://media.test/${name}`;
const makeMedia = (id, changes = {}) => ({
  id,
  mediaType: 'image',
  urls: { thumb: url(`${id}-thumb`), wall: url(`${id}-wall`), view: url(`${id}-view`), original: url(`${id}-original`) },
  width: 1600,
  height: 1200,
  note: '',
  audio: null,
  ...changes
});
const PHOTO = makeMedia('p1', { note: 'Sunset at the viewpoint', audio: { url: url('sunset'), originalFileName: 'sunset.mp3' } });
const VIDEO = makeMedia('v1', { mediaType: 'video', duration: 75, urls: { thumb: url('v1-poster'), wall: url('v1-poster'), view: url('v1-poster'), preview: url('v1-preview'), original: url('v1-original') } });
const MEDIA = [PHOTO, makeMedia('p2'), VIDEO, makeMedia('p4'), makeMedia('p5'), makeMedia('p6'), makeMedia('p7')]; // on 3 pages
const MEMORY = {
  id: 'mem1',
  title: 'Rishikesh Memories',
  travelDate: '2026-12-18',
  description: 'Six days by the river',
  templateId: 'memory-book',
  templateName: 'My Scrapbook',
  coverMediaId: 'p2',
  cover: { mediaId: 'p2', mediaType: 'image', url: url('p2-wall') },
  mediaCount: 7,
  nextSortOrder: 7
};
const page = (items, changes) => ({ items, page: 1, totalItems: items.length, totalPages: 1, ...changes });

let location;
function LocationProbe() {
  location = useLocation();
  return null;
}
const open = (path = '/memospace/mem1') =>
  render(
    <ToastProvider>
      <MemoryRouter initialEntries={[path]}>
        <LocationProbe />
        <Routes>
          <Route path="/memospace" element={<p>Main screen</p>} />
          <Route path="/memospace/new" element={<MemoryCreate />} />
          <Route path="/memospace/:memoryId" element={<MemoryGallery />} />
          <Route path="/memospace/:memoryId/edit" element={<MemoryEdit />} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>
  );
const getBook = () => screen.findByRole('group', { name: /memory book/i });
const pointer = (type, target, { kind = 'mouse', ...props }) => {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, ...props });
  Object.defineProperties(event, { pointerId: { value: 1 }, pointerType: { value: kind } });
  act(() => void target.dispatchEvent(event));
};

let stage;
let screenSize;
beforeEach(() => {
  screenSize = { width: 1200, height: 800 };
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => screenSize.width);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => screenSize.height);
  vi.spyOn(authHook, 'useAuth').mockReturnValue({ space: { id: 'space1' }, user: { id: 'user1' } });
  memospaceApi.getTemplates.mockResolvedValue({ templates: TEMPLATES, isStorageReady: true, maxFileSizes: { image: 1e8, video: 1e8, audio: 1e8 } });
  memospaceApi.getMemory.mockResolvedValue(MEMORY);
  memospaceApi.getMedia.mockResolvedValue(page(MEDIA));
  globalThis.ResizeObserver = class {
    observe() {}
    disconnect() {}
  };
  globalThis.IntersectionObserver = globalThis.ResizeObserver;
  globalThis.CSS = { escape: (value) => value };
  Element.prototype.setPointerCapture = vi.fn();
  HTMLMediaElement.prototype.play = vi.fn(() => Promise.resolve());
  HTMLMediaElement.prototype.pause = vi.fn();
  HTMLMediaElement.prototype.load = vi.fn();
  URL.createObjectURL = vi.fn(() => 'blob:preview');
  URL.revokeObjectURL = vi.fn();
  BookStage.mockImplementation(function MockStage(options) {
    const show = (view) => {
      stage.view = view;
      options.onView(view);
    };
    stage = { options, view: 0, show: vi.fn(show), turn: vi.fn((step) => show(stage.view + step)), focus: vi.fn(() => Promise.resolve()), releaseFocus: vi.fn(() => Promise.resolve()) };
    for (const name of ['setBook', 'pull', 'drop', 'peek', 'setZoom', 'dispose']) stage[name] = vi.fn();
    return stage;
  });
});
afterEach(() => {
  delete globalThis.CSS;
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

describe('Memory Book', () => {
  it('can be chosen for a new memory, under the name the Space gave it', async () => {
    memospaceApi.createMemory.mockResolvedValue(MEMORY);
    memospaceApi.uploadMedia.mockResolvedValue(PHOTO);
    open('/memospace/new');
    await userEvent.click(await screen.findByRole('radio', { name: /my scrapbook/i }));
    await userEvent.type(screen.getByLabelText(/memory title/i), 'Rishikesh');
    fireEvent.change(screen.getByTestId('media-input'), { target: { files: [new File(['x'], 'a.jpg', { type: 'image/jpeg' })] } });
    await userEvent.click(screen.getByRole('button', { name: 'Save memory' }));
    await waitFor(() => expect(location.pathname).toBe('/memospace/mem1'));
    expect(memospaceApi.createMemory).toHaveBeenCalledWith(expect.objectContaining({ templateId: 'memory-book' }));
  });

  it('is closed at first, with title, date and the chosen photo on its cover', async () => {
    open();
    await getBook();
    const cover = document.querySelector('[data-part="front"] .book-cover');
    expect(within(cover).getByText('Rishikesh Memories')).toBeDefined();
    expect(within(cover).getByText('December 18, 2026')).toBeDefined();
    expect(cover.querySelector('img').getAttribute('src')).toBe(url('p2-wall'));
    expect(screen.getByRole('status', { name: 'Front cover' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Previous page' }).disabled).toBe(true);
  });

  it('opens with a tap, and turns with buttons, keys and taps on either side', async () => {
    open();
    const book = await getBook();
    fireEvent.click(book, { clientX: 600, clientY: 400 });
    expect(await screen.findByRole('status', { name: 'Pages 1 and 2 of 4' })).toBeDefined();
    fireEvent.click(book, { clientX: 1100, clientY: 400 });
    expect(await screen.findByRole('status', { name: 'Pages 3 and 4 of 4' })).toBeDefined();
    fireEvent.click(book, { clientX: 100, clientY: 400 });
    expect(await screen.findByRole('status', { name: 'Pages 1 and 2 of 4' })).toBeDefined();
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    fireEvent.keyDown(window, { key: ' ' });
    expect(await screen.findByRole('status', { name: 'Back cover' })).toBeDefined();
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    await userEvent.click(screen.getByRole('button', { name: 'Previous page' }));
    expect(await screen.findByRole('status', { name: 'Pages 1 and 2 of 4' })).toBeDefined();
  });

  it('shows one page at a time on a phone', async () => {
    screenSize = { width: 390, height: 844 };
    open();
    await getBook();
    expect(stage.setBook.mock.lastCall[0].isSingle).toBe(true);
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(await screen.findByRole('status', { name: 'Page 1 of 4' })).toBeDefined();
  });

  it('turns with a drag, which never opens the photo it started on', async () => {
    open();
    const book = await getBook();
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    const photo = await screen.findByRole('button', { name: /photo 1/i });
    pointer('pointerdown', photo, { clientX: 900, clientY: 300 });
    pointer('pointermove', photo, { clientX: 700, clientY: 310 });
    expect(stage.pull).toHaveBeenLastCalledWith(-200);
    pointer('pointerup', photo, { clientX: 700, clientY: 310 });
    fireEvent.click(photo);
    expect(stage.drop).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
    // A drag up or down is not a page turn
    pointer('pointerdown', book, { clientX: 900, clientY: 300 });
    pointer('pointermove', book, { clientX: 915, clientY: 500 });
    expect(stage.pull).toHaveBeenCalledTimes(1);
  });

  it('opens a photo with its own note and audio, zooms it, and goes back to the page', async () => {
    open();
    await getBook();
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    await userEvent.click(await screen.findByRole('button', { name: /photo 1/i }));
    const viewer = await screen.findByRole('dialog', { name: /photo 1/i });
    expect(location.search).toBe('?item=p1');
    expect(stage.focus.mock.lastCall[0]).toBe('p1');
    expect(await within(viewer).findByText('Sunset at the viewpoint')).toBeDefined();
    expect(within(viewer).getByRole('group', { name: 'Audio: sunset.mp3' })).toBeDefined();
    expect(document.querySelector('.memory-book__flight img[src$="p1-original"]')).toBeNull();
    fireEvent.keyDown(window, { key: '+' });
    fireEvent.keyDown(window, { key: '+' });
    expect(stage.setZoom.mock.lastCall[0].scale).toBeCloseTo(2.56);
    expect(document.querySelector('.memory-book__flight img[src$="p1-original"]')).not.toBeNull();
    fireEvent.keyDown(window, { key: 'ArrowRight' }); // belongs to the opened photo now
    expect(stage.view).toBe(1);
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(stage.releaseFocus).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status', { name: 'Pages 1 and 2 of 4' })).toBeDefined();
  });

  it('opens at the page of an item in the address, and plays a video with normal controls', async () => {
    open('/memospace/mem1?item=v1');
    const viewer = await screen.findByRole('dialog', { name: 'Video 3' });
    expect(stage.show).toHaveBeenCalledWith(1);
    await waitFor(() => expect(viewer.querySelector('video')?.controls).toBe(true));
    expect(document.querySelector('.memory-book video')).toBeNull(); // only the poster is on the page
  });

  it('loads small pictures of the pages around the open ones only', async () => {
    memospaceApi.getMedia.mockResolvedValue(page(Array.from({ length: 40 }, (_, index) => makeMedia(`m${index}`))));
    open();
    await getBook();
    const sources = [...document.querySelectorAll('.scrap-photo img')].map((image) => image.getAttribute('src'));
    expect(new Set(sources.map((source) => source.match(/m\d+/)[0])).size).toBeLessThanOrEqual(4);
    expect(sources.some((source) => /original|view/.test(source))).toBe(false);
  });

  it('asks for the remaining media by itself', async () => {
    memospaceApi.getMedia.mockImplementation(async (_id, number) => page(number === 1 ? MEDIA.slice(0, 3) : MEDIA.slice(3), { page: number, totalItems: 7, totalPages: 2 }));
    open();
    await getBook();
    await waitFor(() => expect(stage.setBook.mock.lastCall[0].leafCount).toBe(3));
  });

  it('asks for new links when a picture fails, and tries again when it is tapped', async () => {
    open();
    await getBook();
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    fireEvent.error((await screen.findByRole('button', { name: 'Photo 2' })).querySelector('img'));
    const failed = await screen.findByRole('button', { name: 'Photo 2, could not be loaded' });
    await waitFor(() => expect(memospaceApi.getMedia).toHaveBeenCalledTimes(2));
    await userEvent.click(failed);
    expect((await screen.findByRole('button', { name: 'Photo 2' })).querySelector('img')).not.toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows the list on a browser without 3D pages', async () => {
    globalThis.CSS = { escape: String, supports: () => false };
    open();
    expect(await screen.findByText(/could not start on this device/i)).toBeDefined();
  });

  it('frees everything when the memory is closed', async () => {
    open();
    await getBook();
    await userEvent.click(screen.getByRole('link', { name: 'Back to MemoSpace' }));
    expect(stage.dispose).toHaveBeenCalled();
  });
});

describe('Template of an existing memory', () => {
  it('can be changed, and is only sent when it was', async () => {
    memospaceApi.updateMemory.mockImplementation(async (_id, body) => ({ ...MEMORY, ...body }));
    open('/memospace/mem1/edit');
    await userEvent.click(await screen.findByRole('radio', { name: /orbit gallery/i }));
    await userEvent.click(screen.getByRole('button', { name: 'Save details' }));
    await waitFor(() => expect(memospaceApi.updateMemory).toHaveBeenCalledWith('mem1', expect.objectContaining({ templateId: 'orbit-gallery' })));
    await userEvent.type(screen.getByLabelText(/memory title/i), '!');
    await userEvent.click(screen.getByRole('button', { name: 'Save details' }));
    await waitFor(() => expect(memospaceApi.updateMemory).toHaveBeenCalledTimes(2));
    expect(memospaceApi.updateMemory.mock.lastCall[1]).not.toHaveProperty('templateId');
  });
});
