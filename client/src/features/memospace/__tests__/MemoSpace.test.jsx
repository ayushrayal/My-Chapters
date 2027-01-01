import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../../../context/ToastContext.jsx';
import * as authHook from '../../auth/hooks/useAuth.js';
import { AudioPlayer } from '../components/AudioPlayer.jsx';
import { MediaViewer } from '../components/MediaViewer.jsx';
import { MemoryCreate } from '../pages/MemoryCreate.jsx';
import { MemoryEdit } from '../pages/MemoryEdit.jsx';
import { MemoryGallery } from '../pages/MemoryGallery.jsx';
import { MemoSpace } from '../pages/MemoSpace.jsx';
import { memospaceApi } from '../services/memospace.api.js';
import { GalleryScene } from '../templates/curved-gallery/gallery-scene.js';

vi.mock('../services/memospace.api.js');
vi.mock('../templates/curved-gallery/gallery-scene.js');

const TEMPLATE = { id: 'curved-gallery', type: 'curved-gallery', name: 'Curved Gallery', defaultName: 'Curved Gallery', isActive: true };
const SETTINGS = { templates: [TEMPLATE], isStorageReady: true, maxFileSizes: { image: 26214400, video: 104857600, audio: 26214400 } };
const url = (name) => `https://media.test/${name}`;

const makeMemory = (changes = {}) => ({
  id: 'mem1',
  title: 'Mussoorie Trip',
  travelDate: '2026-12-20',
  description: '',
  templateId: 'curved-gallery',
  templateName: 'Curved Gallery',
  coverMediaId: null,
  cover: { mediaId: 'p1', mediaType: 'image', url: url('p1-wall') },
  mediaCount: 3,
  nextSortOrder: 3,
  ...changes
});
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
const PHOTO = makeMedia('p1', { note: 'Sunset at the viewpoint', audio: { url: url('sunset'), originalFileName: 'sunset-memory.mp3' } });
const PLAIN = makeMedia('p2');
const VIDEO = makeMedia('v1', {
  mediaType: 'video',
  urls: { thumb: url('v1-poster'), wall: url('v1-poster'), view: url('v1-poster'), preview: url('v1-preview'), original: url('v1-original'), fallback: url('v1-fallback') }
});
const page = (items) => ({ items, page: 1, totalItems: items.length, totalPages: 1 });
const httpError = (status, message = '') => ({ response: { status, data: { message } } });

let location;
function LocationProbe() {
  location = useLocation();
  return null;
}
function open(path) {
  render(
    <ToastProvider>
      <MemoryRouter initialEntries={[path]}>
        <LocationProbe />
        <Routes>
          <Route path="/memospace" element={<MemoSpace />} />
          <Route path="/memospace/new" element={<MemoryCreate />} />
          <Route path="/memospace/:memoryId" element={<MemoryGallery />} />
          <Route path="/memospace/:memoryId/edit" element={<MemoryEdit />} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>
  );
}
const photoFile = (name) => new File(['x'], name, { type: 'image/jpeg' });

beforeEach(() => {
  vi.spyOn(authHook, 'useAuth').mockReturnValue({ space: { id: 'space1' }, user: { id: 'user1' } });
  memospaceApi.getTemplates.mockResolvedValue(SETTINGS);
  memospaceApi.getMemories.mockResolvedValue(page([makeMemory()]));
  memospaceApi.getMemory.mockResolvedValue(makeMemory());
  memospaceApi.getMedia.mockResolvedValue(page([PHOTO, PLAIN, VIDEO]));
  globalThis.ResizeObserver = class {
    observe() {}
    disconnect() {}
  };
  globalThis.IntersectionObserver = class {
    observe() {}
    disconnect() {}
  };
  Element.prototype.setPointerCapture = vi.fn();
  HTMLMediaElement.prototype.play = vi.fn(() => Promise.resolve());
  HTMLMediaElement.prototype.pause = vi.fn();
  HTMLMediaElement.prototype.load = vi.fn();
  URL.createObjectURL = vi.fn(() => 'blob:preview');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

describe('MemoSpace main screen', () => {
  it('shows a card with cover, title, date, month and template', async () => {
    open('/memospace');
    const card = (await screen.findByRole('heading', { name: 'Mussoorie Trip' })).closest('article');
    expect(card.querySelector('img').src).toBe(url('p1-wall'));
    expect(within(card).getByText('Dec 2026')).toBeDefined();
    expect(within(card).getByText('December 20, 2026')).toBeDefined();
    expect(within(card).getByText(/Curved Gallery, 3 items/)).toBeDefined();
    expect(within(card).getByRole('link').getAttribute('href')).toBe('/memospace/mem1');
  });

  it('invites to add the first memory', async () => {
    memospaceApi.getMemories.mockResolvedValue(page([]));
    open('/memospace');
    await userEvent.click(await screen.findByRole('button', { name: 'Add your first memory' }));
    expect(location.pathname).toBe('/memospace/new');
  });

  it('offers a retry when loading fails', async () => {
    memospaceApi.getMemories.mockRejectedValue(httpError(400, 'Broken'));
    open('/memospace');
    memospaceApi.getMemories.mockResolvedValue(page([makeMemory()]));
    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Mussoorie Trip')).toBeDefined();
  });

  it('deletes only after asking, and stays open when it fails', async () => {
    memospaceApi.deleteMemory.mockRejectedValueOnce(httpError(500, 'Server trouble')).mockResolvedValue({});
    open('/memospace');
    await userEvent.click(await screen.findByRole('button', { name: 'Delete Mussoorie Trip' }));
    expect(memospaceApi.deleteMemory).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Server trouble')).toBeDefined();
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Memory deleted')).toBeDefined();
    expect(memospaceApi.deleteMemory).toHaveBeenCalledWith('mem1');
  });

  it('shows the templates as cards in the place of the memories, not in a dialog', async () => {
    open('/memospace');
    await screen.findByRole('heading', { name: 'Mussoorie Trip' });
    await userEvent.click(screen.getByRole('button', { name: 'Templates' }));
    const card = (await screen.findByRole('heading', { name: 'Curved Gallery' })).closest('article');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByText('Mussoorie Trip')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Memories' }));
    expect(await screen.findByRole('heading', { name: 'Mussoorie Trip' })).toBeDefined();
    await userEvent.click(screen.getByRole('button', { name: 'Templates' }));
    expect(card).toBeDefined();
    await userEvent.click(await screen.findByRole('button', { name: 'Use Curved Gallery' }));
    expect(location.pathname + location.search).toBe('/memospace/new?template=curved-gallery');
  });

  it('renames a template', async () => {
    memospaceApi.renameTemplate.mockResolvedValue({ ...TEMPLATE, name: 'Memory Lane' });
    open('/memospace?view=templates');
    await userEvent.click(await screen.findByRole('button', { name: 'Rename Curved Gallery' }));
    const input = screen.getByLabelText('Template name');
    await userEvent.clear(input);
    await userEvent.click(screen.getByRole('button', { name: 'Save name' }));
    expect(screen.getByText('Template name is required')).toBeDefined();
    await userEvent.type(input, 'Memory Lane');
    await userEvent.click(screen.getByRole('button', { name: 'Save name' }));
    await waitFor(() => expect(memospaceApi.renameTemplate).toHaveBeenCalledWith('curved-gallery', 'Memory Lane'));
  });
});

describe('Creating a memory', () => {
  it('requires a title and at least one photo or video, but no date', async () => {
    open('/memospace/new');
    await userEvent.click(await screen.findByRole('button', { name: 'Save memory' }));
    expect(screen.getByText('Memory title is required')).toBeDefined();
    expect(screen.getByText('Add at least one photo or video')).toBeDefined();
    expect(screen.getByLabelText(/travel date \(optional\)/i)).toBeDefined();
    expect(memospaceApi.createMemory).not.toHaveBeenCalled();
  });

  it('creates it, uploads a mixed batch, sets the chosen cover and opens the gallery', async () => {
    memospaceApi.createMemory.mockResolvedValue(makeMemory());
    memospaceApi.updateMemory.mockResolvedValue(makeMemory());
    memospaceApi.uploadMedia.mockImplementation(async (_id, { file }) => makeMedia(`saved-${file.name}`));
    open('/memospace/new');
    await userEvent.type(await screen.findByLabelText(/memory title/i), 'Mussoorie Trip');
    await userEvent.type(screen.getByLabelText(/memory note \(optional\)/i), 'With everyone');
    fireEvent.change(screen.getByTestId('media-input'), {
      target: { files: [photoFile('a.jpg'), new File(['x'], 'clip.mp4'), photoFile('b.jpg'), new File(['x'], 'notes.txt')] }
    });
    expect(screen.getByText('notes.txt')).toBeDefined(); // refused, with a reason
    expect(screen.getAllByRole('button', { name: 'Use as cover' })).toHaveLength(1); // not for the video or the current cover
    await userEvent.click(screen.getByRole('button', { name: 'Use as cover' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save memory' }));

    await waitFor(() => expect(location.pathname).toBe('/memospace/mem1'));
    expect(memospaceApi.createMemory).toHaveBeenCalledWith({
      title: 'Mussoorie Trip',
      travelDate: null,
      description: 'With everyone',
      templateId: 'curved-gallery'
    });
    expect(memospaceApi.uploadMedia.mock.calls.map(([, item]) => [item.file.name, item.sortOrder])).toEqual([['a.jpg', 0], ['clip.mp4', 1], ['b.jpg', 2]]);
    expect(memospaceApi.updateMemory).toHaveBeenCalledWith('mem1', { coverMediaId: 'saved-b.jpg' });
  });

  it('stays on the page after a partial failure and retries only that file', async () => {
    memospaceApi.createMemory.mockResolvedValue(makeMemory());
    memospaceApi.uploadMedia.mockImplementation(async (_id, { file }) => {
      if (file.name === 'b.jpg' && memospaceApi.uploadMedia.mock.calls.length <= 2) throw httpError(503, 'Media storage is not available right now.');
      return makeMedia(file.name);
    });
    open('/memospace/new');
    await userEvent.type(await screen.findByLabelText(/memory title/i), 'Trip');
    fireEvent.change(screen.getByTestId('media-input'), { target: { files: [photoFile('a.jpg'), photoFile('b.jpg')] } });
    await userEvent.click(screen.getByRole('button', { name: 'Save memory' }));
    expect(await screen.findByText('Media storage is not available right now.')).toBeDefined();
    expect(screen.getByText('1 of 2 uploaded, 1 failed')).toBeDefined();
    expect(screen.getByRole('button', { name: /open memory without the failed files/i })).toBeDefined();

    await userEvent.click(screen.getByRole('button', { name: 'Retry failed' }));
    await waitFor(() => expect(location.pathname).toBe('/memospace/mem1'));
    expect(memospaceApi.uploadMedia.mock.calls.map(([, item]) => item.file.name)).toEqual(['a.jpg', 'b.jpg', 'b.jpg']);
    expect(memospaceApi.createMemory).toHaveBeenCalledTimes(1);
  });

  it('says so when no template or no storage is available', async () => {
    memospaceApi.getTemplates.mockResolvedValue({ ...SETTINGS, templates: [] });
    open('/memospace/new');
    expect(await screen.findByText('No templates available')).toBeDefined();
  });

  it('cannot save while storage is not set up', async () => {
    memospaceApi.getTemplates.mockResolvedValue({ ...SETTINGS, isStorageReady: false });
    open('/memospace/new');
    expect((await screen.findByRole('button', { name: 'Save memory' })).disabled).toBe(true);
    expect(screen.getByText(/storage is not set up/i)).toBeDefined();
  });
});

describe('Editing a memory', () => {
  it('changes title and date', async () => {
    memospaceApi.updateMemory.mockResolvedValue(makeMemory({ title: 'Landour', travelDate: null }));
    open('/memospace/mem1/edit');
    const title = await screen.findByLabelText(/memory title/i);
    fireEvent.change(title, { target: { value: 'Landour' } });
    await userEvent.click(screen.getByRole('button', { name: 'Clear travel date (optional)' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save details' }));
    await waitFor(() => expect(memospaceApi.updateMemory).toHaveBeenCalledWith('mem1', { title: 'Landour', travelDate: null, description: '' }));
  });

  it('loads and changes the note about the whole memory', async () => {
    memospaceApi.getMemory.mockResolvedValue(makeMemory({ description: 'Sunrise views' }));
    memospaceApi.updateMemory.mockResolvedValue(makeMemory({ description: 'Sunrise views and chai' }));
    open('/memospace/mem1/edit');
    const note = await screen.findByLabelText(/memory note/i);
    expect(note.value).toBe('Sunrise views');
    expect(screen.getByRole('button', { name: 'Save details' }).disabled).toBe(true);
    await userEvent.type(note, ' and chai');
    await userEvent.click(screen.getByRole('button', { name: 'Save details' }));
    await waitFor(() =>
      expect(memospaceApi.updateMemory).toHaveBeenCalledWith('mem1', expect.objectContaining({ title: 'Mussoorie Trip', description: 'Sunrise views and chai' }))
    );
  });

  it('opens the right item with the edit button of every card', async () => {
    const items = [PHOTO, PLAIN, VIDEO, makeMedia('p3', { note: 'The last one' })];
    memospaceApi.getMedia.mockResolvedValue(page(items));
    memospaceApi.updateNote.mockImplementation(async (_memoryId, id, note) => ({ ...items.find((item) => item.id === id), note }));
    open('/memospace/mem1/edit');
    const buttons = await screen.findAllByRole('button', { name: /^edit note and audio of/i });
    expect(buttons.map((button) => button.getAttribute('aria-label').split(' of ')[1])).toEqual(['photo 1', 'photo 2', 'video 3', 'photo 4']);
    for (const [index, item] of items.entries()) {
      await userEvent.click(screen.getAllByRole('button', { name: /^edit note and audio of/i })[index]);
      const input = within(screen.getByRole('dialog')).getByLabelText(/note/i);
      expect(input.value).toBe(item.note);
      fireEvent.change(input, { target: { value: `Changed ${item.id}` } });
      await userEvent.click(screen.getByRole('button', { name: 'Save' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(memospaceApi.updateNote).toHaveBeenLastCalledWith('mem1', item.id, `Changed ${item.id}`);
      expect(screen.getByRole('button', { name: new RegExp(`${index + 1}: Changed ${item.id}$`) })).toBeDefined();
    }
  });

  it('saves note and audio for one item only, and offers a video no cover option', async () => {
    memospaceApi.updateNote.mockResolvedValue({ ...PLAIN, note: 'First time here' });
    memospaceApi.setAudio.mockResolvedValue({ ...PLAIN, audio: { url: url('a'), originalFileName: 'a.mp3' } });
    open('/memospace/mem1/edit');
    await userEvent.click(await screen.findByRole('button', { name: 'Edit Photo 2' }));
    fireEvent.change(screen.getByTestId('audio-input'), { target: { files: [new File(['x'], 'a.jpg')] } });
    expect(screen.getByText('Use an MP3, M4A or AAC file')).toBeDefined();
    fireEvent.change(screen.getByTestId('audio-input'), { target: { files: [new File(['x'], 'a.mp3')] } });
    expect(await screen.findByRole('button', { name: 'Replace audio' })).toBeDefined();
    expect(memospaceApi.setAudio.mock.calls[0].slice(0, 2)).toEqual(['mem1', 'p2']);

    await userEvent.type(screen.getByLabelText(/^note/i), 'First time here');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(memospaceApi.updateNote).toHaveBeenCalledWith('mem1', 'p2', 'First time here'));
    expect(await screen.findByRole('button', { name: 'Edit Photo 2: First time here' })).toBeDefined();

    await userEvent.click(screen.getByRole('button', { name: 'Edit Video 3' }));
    expect(screen.queryByRole('button', { name: /cover/i })).toBeNull();
  });

  it('reorders with the keyboard and restores the order if saving fails', async () => {
    memospaceApi.reorderMedia.mockRejectedValue(httpError(409, 'This memory changed in the meantime.'));
    open('/memospace/mem1/edit');
    const handle = await screen.findByRole('button', { name: /move item 1 of 3/i });
    fireEvent.keyDown(handle, { key: 'ArrowRight' });
    await waitFor(() => expect(memospaceApi.reorderMedia).toHaveBeenCalledWith('mem1', ['p2', 'p1', 'v1']), { timeout: 2000 });
    expect(await screen.findByText('This memory changed in the meantime.')).toBeDefined();
    const order = [...document.querySelectorAll('.media-tile')].map((tile) => tile.dataset.mediaId);
    expect(order).toEqual(['p1', 'p2', 'v1']);
  });

  it('removes an item after asking', async () => {
    memospaceApi.deleteMedia.mockResolvedValue({});
    open('/memospace/mem1/edit');
    await userEvent.click(await screen.findByRole('button', { name: 'Edit Photo 2' }));
    await userEvent.click(screen.getByRole('button', { name: 'Remove from memory' }));
    expect(memospaceApi.deleteMedia).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(memospaceApi.deleteMedia).toHaveBeenCalledWith('mem1', 'p2'));
  });
});

describe('Curved Gallery', () => {
  let scene;
  beforeEach(() => {
    GalleryScene.mockImplementation(function MockScene(_canvas, options) {
      scene = {
        options, setMedia: vi.fn(), setMemory: vi.fn(), resize: vi.fn(), scrollBy: vi.fn(), release: vi.fn(), goTo: vi.fn(), hover: vi.fn(),
        pick: vi.fn(() => null), retry: vi.fn(() => false), focusPicture: vi.fn(() => Promise.resolve()), releaseFocus: vi.fn(), setZoom: vi.fn(),
        setPaused: vi.fn(), invalidate: vi.fn(), dispose: vi.fn()
      };
      return scene;
    });
  });
  const getStage = () => screen.findByRole('group', { name: /curved gallery/i });
  const pointer = (type, target, props) => {
    const event = new MouseEvent(type, { bubbles: true, button: 0, ...props });
    Object.defineProperties(event, { isPrimary: { value: true }, pointerId: { value: 1 }, pointerType: { value: props.pointerType || 'mouse' } });
    act(() => void target.dispatchEvent(event));
  };

  it('hands over the uploaded media in order', async () => {
    open('/memospace/mem1');
    await getStage();
    expect(scene.setMedia.mock.lastCall[0].map((item) => item.id)).toEqual(['p1', 'p2', 'v1']);
    expect(scene.setMemory).toHaveBeenCalledWith({ title: 'Mussoorie Trip', description: '', date: 'December 20, 2026', count: '3 items' });
  });

  it('walks with the wheel, a drag and a swipe', async () => {
    open('/memospace/mem1');
    const stage = await getStage();
    const wheel = new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true });
    act(() => void stage.dispatchEvent(wheel));
    expect(wheel.defaultPrevented).toBe(true);
    expect(scene.scrollBy).toHaveBeenLastCalledWith(100, 'walk');

    pointer('pointerdown', stage, { clientX: 300, clientY: 300 });
    pointer('pointermove', stage, { clientX: 240, clientY: 305 });
    expect(scene.scrollBy).toHaveBeenLastCalledWith(60, 'drag');
    pointer('pointerup', stage, { clientX: 240, clientY: 305 });

    pointer('pointerdown', stage, { clientX: 180, clientY: 600, pointerType: 'touch' });
    pointer('pointermove', stage, { clientX: 184, clientY: 500, pointerType: 'touch' });
    expect(scene.scrollBy).toHaveBeenLastCalledWith(100, 'drag');
    pointer('pointerup', stage, { clientX: 184, clientY: 500, pointerType: 'touch' });
    expect(scene.release).toHaveBeenCalled();
    expect(scene.focusPicture).not.toHaveBeenCalled();
  });

  it('has nothing on top of the gallery but the way back', async () => {
    memospaceApi.getMemory.mockResolvedValue(makeMemory({ description: 'A beautiful trip' }));
    open('/memospace/mem1');
    await getStage();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(screen.getAllByRole('link').map((link) => link.getAttribute('aria-label'))).toEqual(['Back to MemoSpace']);
    expect(screen.queryByText('December 20, 2026')).toBeNull();
  });

  it('opens a clicked photo on its wall, with the note beside it, and goes back', async () => {
    open('/memospace/mem1');
    const stage = await getStage();
    scene.pick.mockReturnValue('p1');
    pointer('pointerdown', stage, { clientX: 300, clientY: 300 });
    pointer('pointerup', stage, { clientX: 301, clientY: 300 });

    const viewer = await screen.findByRole('dialog', { name: /photo 1/i });
    expect(location.search).toBe('?item=p1');
    const [id, layout, options] = scene.focusPicture.mock.lastCall;
    expect([id, options.instantly]).toEqual(['p1', false]);
    expect(layout.panel.left).toBeGreaterThan(layout.picture.left + layout.picture.width);
    expect(viewer.querySelector('img')).toBeNull(); // the picture itself stays on the wall
    expect(await within(viewer).findByText('Sunset at the viewpoint')).toBeDefined();
    expect(within(viewer).queryByRole('button', { name: /previous|next/i })).toBeNull();

    await userEvent.click(within(viewer).getByRole('button', { name: 'Back to the gallery' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(location.search).toBe('');
    expect(scene.releaseFocus).toHaveBeenCalledTimes(1);
  });

  it('opens a linked item at once, and passes zooming on to the wall', async () => {
    open('/memospace/mem1?item=p2');
    await screen.findByRole('dialog', { name: 'Photo 2' });
    expect(scene.focusPicture).toHaveBeenLastCalledWith('p2', expect.anything(), expect.objectContaining({ instantly: true }));
    fireEvent.keyDown(window, { key: '+' });
    expect(scene.setZoom.mock.lastCall[0].scale).toBeCloseTo(1.6);
  });

  it('asks for new links once when pictures cannot be loaded', async () => {
    open('/memospace/mem1');
    await getStage();
    const fresh = { ...PLAIN, urls: { ...PLAIN.urls, wall: url('p2-new-link') } };
    memospaceApi.getMedia.mockResolvedValue(page([PHOTO, fresh, VIDEO]));
    act(() => {
      scene.options.onLoadFailed();
      scene.options.onLoadFailed();
    });
    await waitFor(() => expect(scene.setMedia.mock.lastCall[0][1].urls.wall).toBe(url('p2-new-link')));
    expect(memospaceApi.getMedia).toHaveBeenCalledTimes(2);
  });

  it('frees the scene when the memory is closed', async () => {
    open('/memospace/mem1');
    await getStage();
    await userEvent.click(screen.getByRole('link', { name: 'Back to MemoSpace' }));
    expect(scene.dispose).toHaveBeenCalled();
  });

  it('falls back to the list when WebGL is not available', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    GalleryScene.mockImplementation(function Unavailable() {
      throw new Error('Error creating WebGL context.');
    });
    open('/memospace/mem1');
    expect(await screen.findByText(/could not start on this device/i)).toBeDefined();
    await userEvent.click(screen.getByRole('button', { name: 'Open Photo 2' }));
    expect(await screen.findByRole('dialog', { name: 'Photo 2' })).toBeDefined();
  });

  it.each([
    [404, 'Memory not found'],
    [401, 'Your session has ended'],
    [403, 'You cannot open this']
  ])('explains a %i answer', async (status, title) => {
    memospaceApi.getMemory.mockRejectedValue(httpError(status));
    open('/memospace/mem1');
    expect(await screen.findByText(title)).toBeDefined();
  });

  it('shows the way to add media to an empty memory', async () => {
    memospaceApi.getMedia.mockResolvedValue(page([]));
    open('/memospace/mem1');
    expect((await screen.findByRole('link', { name: 'Add photos and videos' })).getAttribute('href')).toBe('/memospace/mem1/edit');
  });
});

describe('MediaViewer', () => {
  const show = (media, props = {}) => {
    const handlers = { onClose: vi.fn(), onToggleDescription: vi.fn() };
    render(<MediaViewer media={media} index={0} {...handlers} {...props} />);
    return handlers;
  };

  it('shows note and audio only where they exist, and never starts the audio', () => {
    show(PHOTO);
    expect(screen.getByText('Sunset at the viewpoint')).toBeDefined();
    expect(screen.getByRole('group', { name: 'Audio: sunset-memory.mp3' })).toBeDefined();
    const audio = document.querySelector('audio');
    expect([audio.controls, audio.autoplay, audio.preload]).toEqual([false, false, 'metadata']);
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
  });

  it('shows no panel without note and audio', () => {
    show(PLAIN);
    expect(screen.queryByLabelText('Note and audio')).toBeNull();
    expect(document.querySelector('audio')).toBeNull();
  });

  it('zooms with keys and the wheel, and loads the original only then', () => {
    show(PLAIN);
    const stage = document.querySelector('.media-viewer__stage');
    const hasOriginal = () => Boolean(document.querySelector(`img[src="${PLAIN.urls.original}"]`));
    expect(hasOriginal()).toBe(false);
    fireEvent.keyDown(window, { key: '+' });
    fireEvent.keyDown(window, { key: '+' });
    expect(Number(stage.style.scale)).toBeCloseTo(2.56);
    expect(hasOriginal()).toBe(true);
    fireEvent.keyDown(window, { key: '-' });
    fireEvent.keyDown(window, { key: '-' });
    expect(Number(stage.style.scale)).toBe(1);
    fireEvent.wheel(document.querySelector('.media-viewer__area'), { deltaY: -500 });
    expect(Number(stage.style.scale)).toBeGreaterThan(2);
  });

  it('offers a retry when a photo cannot be loaded', async () => {
    show(PLAIN);
    document.querySelectorAll('.media-viewer__photo').forEach((image) => fireEvent.error(image));
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(document.querySelectorAll('.media-viewer__photo')).toHaveLength(2);
  });

  it('plays a clicked video with sound and controls', () => {
    show(VIDEO, { autoPlay: true });
    const video = document.querySelector('video');
    expect([video.controls, video.muted, video.getAttribute('poster')]).toEqual([true, false, url('v1-poster')]);
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
  });

  it('does not start a video that was only browsed to', () => {
    show(VIDEO);
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
  });

  it('uses the converted copy if the original cannot be played, then says so', () => {
    show(VIDEO);
    expect(document.querySelector('video').src).toBe(url('v1-original'));
    fireEvent.error(document.querySelector('video'));
    expect(document.querySelector('video').src).toBe(url('v1-fallback'));
    fireEvent.error(document.querySelector('video'));
    expect(screen.getByText('This video could not be played.')).toBeDefined();
  });

  it('never plays the video and its audio together', () => {
    show({ ...VIDEO, audio: PHOTO.audio });
    fireEvent.play(document.querySelector('audio'));
    expect(HTMLMediaElement.prototype.pause.mock.contexts.at(-1)).toBe(document.querySelector('video'));
    fireEvent.play(document.querySelector('video'));
    expect(HTMLMediaElement.prototype.pause.mock.contexts.at(-1)).toBe(document.querySelector('audio'));
  });

  it('closes with the keyboard', () => {
    const handlers = show(PLAIN);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(handlers.onClose).toHaveBeenCalledTimes(1);
  });

  it('can only be looked at: there is a way back and a button that hides the description', async () => {
    const handlers = show(PHOTO);
    const names = () => screen.getAllByRole('button').map((button) => button.getAttribute('aria-label'));
    expect(names()).toEqual(['Back to the gallery', 'Hide description', 'Play audio']);
    await userEvent.click(screen.getByRole('button', { name: 'Hide description' }));
    expect(handlers.onToggleDescription).toHaveBeenCalled();
  });

  it('gives the photo the whole screen while the description is hidden, and lets the audio go on', () => {
    show(PHOTO);
    const small = document.querySelector('.media-viewer__stage').style.width;
    const { container } = render(<MediaViewer media={PHOTO} index={0} isDescriptionHidden onClose={vi.fn()} onToggleDescription={vi.fn()} />);
    expect(parseFloat(container.querySelector('.media-viewer__stage').style.width)).toBeGreaterThanOrEqual(parseFloat(small));
    expect(container.querySelector('.media-viewer__stage').style.left).not.toBe(document.querySelector('.media-viewer__stage').style.left);
    expect(container.querySelector('.media-viewer__panel--hidden audio')).not.toBeNull();
    expect(within(container).getByRole('button', { name: 'Show description' })).toBeDefined();
  });

  it('offers nothing to hide where there is no description', () => {
    show(PLAIN);
    expect(screen.queryByRole('button', { name: /description/i })).toBeNull();
  });
});

describe('AudioPlayer', () => {
  const setup = () => {
    const props = { onPlay: vi.fn() };
    render(<AudioPlayer src={url('sunset')} title="sunset-memory.mp3" {...props} />);
    const audio = document.querySelector('audio');
    Object.defineProperty(audio, 'duration', { value: 75, configurable: true });
    return { audio, ...props };
  };

  it('shows the title, plays, pauses, and follows the time', async () => {
    const { audio, onPlay } = setup();
    expect(screen.getByText('sunset-memory.mp3')).toBeDefined();
    expect(screen.getByText('Loading')).toBeDefined();
    fireEvent.loadedMetadata(audio);
    expect(screen.getByText('1:15')).toBeDefined();

    await userEvent.click(screen.getByRole('button', { name: 'Play audio' }));
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
    fireEvent.play(audio);
    fireEvent.playing(audio);
    expect(onPlay).toHaveBeenCalledTimes(1);
    audio.currentTime = 15;
    fireEvent.timeUpdate(audio);
    expect(screen.getByText('0:15')).toBeDefined();
    expect(document.querySelector('.audio-player__fill').style.width).toBe('20%');
    await userEvent.click(screen.getByRole('button', { name: 'Pause audio' }));
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
  });

  it('seeks with the progress bar', () => {
    const { audio } = setup();
    fireEvent.loadedMetadata(audio);
    fireEvent.change(screen.getByRole('slider', { name: 'Position in the audio' }), { target: { value: '30' } });
    expect(audio.currentTime).toBe(30);
    expect(screen.getByText('0:30')).toBeDefined();
  });

  it('says when it cannot be played, and tries again', async () => {
    const { audio } = setup();
    fireEvent.error(audio);
    expect(screen.getByRole('alert').textContent).toMatch(/could not be played/i);
    await userEvent.click(screen.getByRole('button', { name: 'Try the audio again' }));
    expect(HTMLMediaElement.prototype.load).toHaveBeenCalled();
    fireEvent.playing(audio);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
