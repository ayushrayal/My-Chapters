import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../../../context/ToastContext.jsx';
import * as authHook from '../../auth/hooks/useAuth.js';
import { MemoryCreate } from '../pages/MemoryCreate.jsx';
import { MemoryGallery } from '../pages/MemoryGallery.jsx';
import { memospaceApi } from '../services/memospace.api.js';
import { OrbitStage } from '../templates/orbit-gallery/orbit-stage.js';
import { WorldScene } from '../templates/world-gallery/world-scene.js';

vi.mock('../services/memospace.api.js');
vi.mock('../templates/orbit-gallery/orbit-stage.js');
vi.mock('../templates/world-gallery/world-scene.js');

const template = (id, name) => ({ id, type: id, name, defaultName: name, isActive: true });
const TEMPLATES = [template('curved-gallery', 'Curved Gallery'), template('orbit-gallery', 'Orbit Gallery'), template('3d-world-gallery', '3D World Gallery')];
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
const VIDEO = makeMedia('v1', { mediaType: 'video', urls: { thumb: url('v1-poster'), wall: url('v1-poster'), view: url('v1-poster'), preview: url('v1-preview'), original: url('v1-original') } });
const makeMemory = (templateId) => ({ id: 'mem1', title: 'Rishikesh', travelDate: null, description: '', templateId, templateName: templateId, coverMediaId: null, mediaCount: 3 });
const page = (items, changes) => ({ items, page: 1, totalItems: items.length, totalPages: 1, ...changes });

let location;
function LocationProbe() {
  location = useLocation();
  return null;
}
const open = (path) =>
  render(
    <ToastProvider>
      <MemoryRouter initialEntries={[path]}>
        <LocationProbe />
        <Routes>
          <Route path="/memospace" element={<p>Main screen</p>} />
          <Route path="/memospace/new" element={<MemoryCreate />} />
          <Route path="/memospace/:memoryId" element={<MemoryGallery />} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>
  );
const pointer = (type, target, { id = 1, kind = 'mouse', ...props }) => {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, ...props });
  Object.defineProperties(event, { pointerId: { value: id }, pointerType: { value: kind } });
  act(() => void target.dispatchEvent(event));
};

let scene;
beforeEach(() => {
  vi.spyOn(authHook, 'useAuth').mockReturnValue({ space: { id: 'space1' }, user: { id: 'user1' } });
  memospaceApi.getTemplates.mockResolvedValue({ templates: TEMPLATES, isStorageReady: true, maxFileSizes: { image: 1e8, video: 1e8, audio: 1e8 } });
  memospaceApi.getMedia.mockResolvedValue(page([PHOTO, makeMedia('p2'), VIDEO]));
  globalThis.ResizeObserver = class {
    observe() {}
    disconnect() {}
  };
  Element.prototype.setPointerCapture = vi.fn();
  HTMLMediaElement.prototype.play = vi.fn(() => Promise.resolve());
  HTMLMediaElement.prototype.pause = vi.fn();
  HTMLMediaElement.prototype.load = vi.fn();
  URL.createObjectURL = vi.fn(() => 'blob:preview');
  URL.revokeObjectURL = vi.fn();
  const names = ['setMedia', 'resize', 'panBy', 'dragBy', 'fling', 'zoomBy', 'goTo', 'goHome', 'hover', 'releaseFocus', 'setZoom', 'setAspect', 'setPaused', 'restore', 'dispose'];
  const build = (options) => {
    scene = { options, pick: vi.fn(() => null), retry: vi.fn(() => false), focus: vi.fn(() => Promise.resolve()) };
    names.forEach((name) => (scene[name] = vi.fn()));
    return scene;
  };
  OrbitStage.mockImplementation(function MockStage(options) {
    return build(options);
  });
  WorldScene.mockImplementation(function MockScene(_canvas, options) {
    return build(options);
  });
});
afterEach(() => {
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

describe.each([
  ['orbit-gallery', /orbit gallery/i],
  ['3d-world-gallery', /3d world gallery/i]
])('%s', (templateId, label) => {
  beforeEach(() => memospaceApi.getMemory.mockResolvedValue(makeMemory(templateId)));
  const getStage = () => screen.findByRole('group', { name: label });

  it('can be chosen for a new memory', async () => {
    memospaceApi.createMemory.mockResolvedValue(makeMemory(templateId));
    memospaceApi.uploadMedia.mockResolvedValue(PHOTO);
    open('/memospace/new');
    await userEvent.click(await screen.findByRole('radio', { name: label }));
    await userEvent.type(screen.getByLabelText(/memory title/i), 'Rishikesh');
    fireEvent.change(screen.getByTestId('media-input'), { target: { files: [new File(['x'], 'a.jpg', { type: 'image/jpeg' })] } });
    await userEvent.click(screen.getByRole('button', { name: 'Save memory' }));
    await waitFor(() => expect(location.pathname).toBe('/memospace/mem1'));
    expect(memospaceApi.createMemory).toHaveBeenCalledWith(expect.objectContaining({ templateId, title: 'Rishikesh' }));
  });

  it('gets the real media in order, and asks for the remaining pages by itself', async () => {
    memospaceApi.getMedia.mockImplementation(async (_id, number) =>
      number === 1 ? page([PHOTO, makeMedia('p2')], { totalItems: 3, totalPages: 2 }) : page([VIDEO], { page: 2, totalItems: 3, totalPages: 2 })
    );
    open('/memospace/mem1');
    await getStage();
    await waitFor(() => expect(scene.setMedia.mock.lastCall[0].map(({ id }) => id)).toEqual(['p1', 'p2', 'v1']));
  });

  it('opens a clicked photo with its own note and audio, zooms it, and goes back', async () => {
    open('/memospace/mem1');
    const stage = await getStage();
    scene.pick.mockReturnValue('p1');
    pointer('pointerdown', stage, { clientX: 300, clientY: 300 });
    pointer('pointerup', stage, { clientX: 302, clientY: 300 });
    const viewer = await screen.findByRole('dialog', { name: /photo 1/i });
    expect(location.search).toBe('?item=p1');
    expect(scene.focus.mock.lastCall[0]).toBe('p1');
    expect(await within(viewer).findByText('Sunset at the viewpoint')).toBeDefined();
    expect(within(viewer).getByRole('group', { name: 'Audio: sunset.mp3' })).toBeDefined();
    await userEvent.click(within(viewer).getByRole('button', { name: 'Zoom in' }));
    expect(scene.setZoom.mock.lastCall[0].scale).toBeCloseTo(1.6);

    await userEvent.click(within(viewer).getByRole('button', { name: 'Gallery' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(scene.releaseFocus).toHaveBeenCalledTimes(1);
  });

  it('opens a video with normal controls', async () => {
    open('/memospace/mem1?item=v1');
    const viewer = await screen.findByRole('dialog', { name: 'Video 3' });
    await waitFor(() => expect(viewer.querySelector('video')?.controls).toBe(true));
  });

  it('does not open a photo at the end of a drag or a pinch', async () => {
    open('/memospace/mem1');
    const stage = await getStage();
    scene.pick.mockReturnValue('p1');
    const move = templateId === 'orbit-gallery' ? scene.panBy : scene.dragBy;
    pointer('pointerdown', stage, { clientX: 300, clientY: 300 });
    pointer('pointermove', stage, { clientX: 340, clientY: 310 });
    expect(move.mock.lastCall.slice(0, 2)).toEqual([40, 10]);
    pointer('pointerup', stage, { clientX: 340, clientY: 310 });

    pointer('pointerdown', stage, { id: 1, kind: 'touch', clientX: 100, clientY: 300 });
    pointer('pointerdown', stage, { id: 2, kind: 'touch', clientX: 200, clientY: 300 });
    pointer('pointermove', stage, { id: 2, kind: 'touch', clientX: 300, clientY: 300 });
    expect(scene.zoomBy.mock.lastCall[0]).toBeCloseTo(2);
    pointer('pointerup', stage, { id: 2, kind: 'touch', clientX: 300, clientY: 300 });
    pointer('pointerup', stage, { id: 1, kind: 'touch', clientX: 100, clientY: 300 });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('works with the wheel, the keyboard and the buttons', async () => {
    open('/memospace/mem1');
    const stage = await getStage();
    const wheel = new WheelEvent('wheel', { deltaY: -100, bubbles: true, cancelable: true });
    act(() => void stage.dispatchEvent(wheel));
    expect(wheel.defaultPrevented).toBe(true);
    expect(scene.zoomBy.mock.lastCall[0]).toBeGreaterThan(1);
    fireEvent.keyDown(stage, { key: 'ArrowRight' });
    expect(scene.goTo).toHaveBeenLastCalledWith(0);
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(scene.goTo).toHaveBeenLastCalledWith(1);
    expect(screen.getByRole('button', { name: 'Open Photo 2' }).textContent).toBe('2 / 3');
    await userEvent.click(screen.getByRole('button', { name: /^show/i }));
    expect(scene.goHome).toHaveBeenCalled();
    fireEvent.keyDown(stage, { key: 'End' });
    fireEvent.keyDown(stage, { key: 'Enter' });
    expect(await screen.findByRole('dialog', { name: 'Video 3' })).toBeDefined();
  });

  it('frees everything when the memory is closed', async () => {
    open('/memospace/mem1');
    await getStage();
    await userEvent.click(screen.getByRole('link', { name: 'Back to MemoSpace' }));
    expect(scene.dispose).toHaveBeenCalled();
  });
});

describe('Orbit Gallery pictures', () => {
  beforeEach(() => memospaceApi.getMemory.mockResolvedValue(makeMemory('orbit-gallery')));
  const node = (name) => screen.findByRole('button', { name });

  it('has one node per item, and plays one silent video at a time', async () => {
    open('/memospace/mem1');
    await node('Video 3');
    expect(document.querySelectorAll('.orbit-node')).toHaveLength(3);
    expect(document.querySelector('.orbit-node video')).toBeNull();
    act(() => scene.options.onSettle({ sharpIds: ['p2'], videoId: 'v1' }));
    const videos = document.querySelectorAll('.orbit-node video');
    expect([videos.length, videos[0].muted, videos[0].getAttribute('src')]).toEqual([1, true, url('v1-preview')]);
    expect([...(await node('Photo 2')).querySelectorAll('img')].map((image) => image.getAttribute('src'))).toEqual([url('p2-thumb'), url('p2-wall')]);
  });

  it('asks for new links when a picture fails, and tries again when it is tapped', async () => {
    open('/memospace/mem1');
    fireEvent.error((await node('Photo 2')).querySelector('img'));
    expect(await node('Photo 2, could not be loaded')).toBeDefined();
    await waitFor(() => expect(memospaceApi.getMedia).toHaveBeenCalledTimes(2));
    const stage = screen.getByRole('group', { name: /orbit gallery/i });
    scene.pick.mockReturnValue('p2');
    pointer('pointerdown', stage, { clientX: 10, clientY: 10 });
    pointer('pointerup', stage, { clientX: 10, clientY: 10 });
    expect((await node('Photo 2')).querySelector('img')).not.toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('3D World Gallery without WebGL', () => {
  it('shows the memory as a list, with everything in it', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    memospaceApi.getMemory.mockResolvedValue(makeMemory('3d-world-gallery'));
    WorldScene.mockImplementation(function Unavailable() {
      throw new Error('Error creating WebGL context.');
    });
    open('/memospace/mem1');
    expect(await screen.findByText(/could not start on this device/i)).toBeDefined();
    await userEvent.click(screen.getByRole('button', { name: /open photo 1/i }));
    expect(await within(await screen.findByRole('dialog')).findByText('Sunset at the viewpoint')).toBeDefined();
  });
});
