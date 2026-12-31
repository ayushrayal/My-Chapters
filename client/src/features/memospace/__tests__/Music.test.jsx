import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../../../context/ToastContext.jsx';
import * as authHook from '../../auth/hooks/useAuth.js';
import { MemoryCreate } from '../pages/MemoryCreate.jsx';
import { MemoryEdit } from '../pages/MemoryEdit.jsx';
import { MemoryGallery } from '../pages/MemoryGallery.jsx';
import { memospaceApi } from '../services/memospace.api.js';
import { GalleryScene } from '../templates/curved-gallery/gallery-scene.js';
import { BookStage } from '../templates/memory-book/book-stage.js';
import { OrbitStage } from '../templates/orbit-gallery/orbit-stage.js';
import { WorldScene } from '../templates/world-gallery/world-scene.js';
import * as musicUtils from '../utils/music.js';
import { installFakeAudio, removeFakeAudio } from './fake-audio.js';

vi.mock('../services/memospace.api.js');
vi.mock('../templates/curved-gallery/gallery-scene.js');
vi.mock('../templates/orbit-gallery/orbit-stage.js');
vi.mock('../templates/world-gallery/world-scene.js');
vi.mock('../templates/memory-book/book-stage.js');

const TEMPLATE_IDS = ['curved-gallery', 'orbit-gallery', '3d-world-gallery', 'memory-book'];
const url = (name) => `https://media.test/${name}`;
const makeSong = (id, changes) => ({ id, name: `${id}.mp3`, url: url(id), duration: 200, waveform: [10, 80, 40], ...changes });
const RIVER = makeSong('river');
const RAIN = makeSong('rain', { duration: 45.3 });
const makeMedia = (id, changes) => ({
  id,
  mediaType: 'image',
  urls: { thumb: url(`${id}-t`), wall: url(`${id}-w`), view: url(`${id}-v`), original: url(`${id}-o`) },
  width: 1600,
  height: 1200,
  note: '',
  audio: null,
  ...changes
});
const MEDIA = [
  makeMedia('p1', { audio: { url: url('voice'), originalFileName: 'voice.mp3' } }),
  makeMedia('p2', { note: 'By the river' }),
  makeMedia('v1', { mediaType: 'video' })
];
const makeMemory = (changes) => ({
  id: 'mem1',
  title: 'Rishikesh',
  travelDate: null,
  description: '',
  templateId: 'curved-gallery',
  templateName: 'Curved Gallery',
  coverMediaId: null,
  cover: null,
  mediaCount: 3,
  nextSortOrder: 3,
  music: { song: RIVER, startTime: 20, endTime: 50, volume: 0.8 },
  ...changes
});

let sound;
let onView;
let navigate;
function Probe() {
  navigate = useNavigate();
  return null;
}
const open = (path = '/memospace/mem1') =>
  render(
    <ToastProvider>
      <MemoryRouter initialEntries={[path]}>
        <Probe />
        <Routes>
          <Route path="/memospace" element={<p>Main screen</p>} />
          <Route path="/memospace/new" element={<MemoryCreate />} />
          <Route path="/memospace/:memoryId" element={<MemoryGallery />} />
          <Route path="/memospace/:memoryId/edit" element={<MemoryEdit />} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>
  );
const click = (name) => fireEvent.click(screen.getByRole('button', { name }));
const enter = async () => fireEvent.click(await screen.findByRole('button', { name: 'Start Exploring' }));

beforeEach(() => {
  sound = installFakeAudio();
  vi.spyOn(authHook, 'useAuth').mockReturnValue({ space: { id: 'space1' }, user: { id: 'user1' } });
  memospaceApi.getTemplates.mockResolvedValue({
    templates: TEMPLATE_IDS.map((id) => ({ id, type: id, name: id, defaultName: id, isActive: true })),
    isStorageReady: true,
    maxFileSizes: { image: 1e8, video: 1e8, audio: 1e6 }
  });
  memospaceApi.getMemory.mockResolvedValue(makeMemory());
  memospaceApi.getMedia.mockResolvedValue({ items: MEDIA, page: 1, totalItems: 3, totalPages: 1 });
  memospaceApi.getSongs.mockResolvedValue([RIVER, RAIN]);
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    disconnect() {}
  });
  vi.stubGlobal('CSS', { escape: (value) => value });
  HTMLMediaElement.prototype.play = vi.fn(() => Promise.resolve());
  HTMLMediaElement.prototype.pause = vi.fn();
  HTMLMediaElement.prototype.load = vi.fn();
  URL.createObjectURL = vi.fn(() => 'blob:preview');
  URL.revokeObjectURL = vi.fn();
  Element.prototype.setPointerCapture = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn(() => true);
  // Every method a template calls on its scene does nothing, or resolves at once
  for (const Scene of [GalleryScene, OrbitStage, WorldScene, BookStage]) {
    Scene.mockImplementation(function MockScene(options) {
      const known = { view: 0, focus: () => Promise.resolve(), focusPicture: () => Promise.resolve(), releaseFocus: () => Promise.resolve(), retry: () => false };
      if (Scene === BookStage) {
        known.turn = (step) => {
          known.view = Math.max(0, known.view + step);
          options.onView(known.view);
        };
        onView = options.onView;
      }
      return new Proxy(known, { get: (target, name) => target[name] ?? (() => undefined), set: () => true });
    });
  }
});
afterEach(() => {
  removeFakeAudio();
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

describe('Background music of an open memory', () => {
  it.each(TEMPLATE_IDS.slice(0, 3))('waits for "Start Exploring" in %s', async (templateId) => {
    memospaceApi.getMemory.mockResolvedValue(makeMemory({ templateId }));
    open();
    await screen.findByRole('button', { name: 'Start Exploring' });
    await sound.pass(2);
    expect(sound.audio).toBeUndefined();
    expect(screen.queryByRole('button', { name: /turn music/i })).toBeNull();
    await enter();
    await sound.pass(5);
    expect([sound.playing, sound.audio.src]).toEqual([1, url('river')]);
    expect(sound.level).toBeCloseTo(0.8);
    expect(screen.queryByRole('button', { name: 'Start Exploring' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Turn music off' })).toBeDefined();
  });

  it('starts when the Memory Book is opened, and goes on while pages are turned', async () => {
    memospaceApi.getMemory.mockResolvedValue(makeMemory({ templateId: 'memory-book' }));
    open();
    await screen.findByRole('group', { name: /memory book/i });
    expect(screen.queryByRole('button', { name: 'Start Exploring' })).toBeNull();
    fireEvent.keyDown(window, { key: 'ArrowLeft' }); // a closed book does not open to the left
    await sound.pass(1);
    expect(sound.audio).toBeUndefined();
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    await sound.pass(4);
    act(() => onView(0));
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    await sound.pass(4);
    expect([sound.FakeAudio.all.length, sound.playing]).toEqual([1, 1]);
    expect(sound.audio.currentTime).toBeCloseTo(28, 0);
  });

  it('shows nothing about music in a memory without it', async () => {
    memospaceApi.getMemory.mockResolvedValue(makeMemory({ music: null }));
    open();
    await screen.findByRole('group', { name: /curved gallery/i });
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('pauses and resumes at the same position with its button', async () => {
    open();
    await enter();
    await sound.pass(10);
    click('Turn music off');
    await sound.pass(3);
    const position = sound.audio.currentTime;
    await sound.pass(20);
    click('Turn music on');
    await sound.pass(1);
    expect(sound.audio.currentTime).toBeCloseTo(position + 1);
    expect(sound.FakeAudio.all).toHaveLength(1);
  });

  it('changes the volume with a slider whose keys do not move the gallery', async () => {
    memospaceApi.getMemory.mockResolvedValue(makeMemory({ templateId: 'memory-book' }));
    open();
    await screen.findByRole('group', { name: /memory book/i });
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    await sound.pass(5);
    const slider = screen.getByRole('slider', { name: 'Music volume' });
    fireEvent.change(slider, { target: { value: '0.35' } });
    expect(sound.level).toBeCloseTo(0.35);
    const onWindow = vi.fn();
    window.addEventListener('keydown', onWindow);
    fireEvent.keyDown(slider, { key: 'ArrowRight' });
    expect(onWindow).not.toHaveBeenCalled();
    fireEvent.keyDown(slider, { key: 'Escape' });
    expect(onWindow).toHaveBeenCalledTimes(1);
    window.removeEventListener('keydown', onWindow);
  });

  it('goes on while photos are opened and closed', async () => {
    open();
    await enter();
    await sound.pass(4);
    act(() => navigate('/memospace/mem1?item=p2'));
    await screen.findByRole('dialog', { name: /photo 2/i });
    await sound.pass(2);
    expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Turn music off' })).toBeDefined();
    act(() => navigate('/memospace/mem1'));
    await sound.pass(2);
    expect([sound.FakeAudio.all.length, sound.playing]).toEqual([1, 1]);
    expect(sound.audio.currentTime).toBeCloseTo(28, 0);
  });

  it.each([
    ['is paused', (voice) => fireEvent.pause(voice)],
    ['finishes', (voice) => fireEvent.ended(voice)],
    ['fails', (voice) => fireEvent.error(voice)],
    ['is closed with its photo', () => act(() => navigate('/memospace/mem1'))]
  ])('gives way to the audio of a photo, and goes on at the same position when that %s', async (_name, stop) => {
    open();
    await enter();
    await sound.pass(6);
    act(() => navigate('/memospace/mem1?item=p1'));
    const voice = await waitFor(() => screen.getByRole('dialog').querySelector('audio') || expect.fail());
    expect(sound.playing).toBe(1); // opening the photo alone changes nothing
    fireEvent.play(voice);
    await sound.pass(4);
    expect(sound.playing).toBe(0);
    const position = sound.audio.currentTime;
    stop(voice);
    await sound.pass(1);
    expect(sound.playing).toBe(1);
    expect(sound.audio.currentTime).toBeCloseTo(position + 1);
  });

  it('gives way to a video with sound', async () => {
    open();
    await enter();
    await sound.pass(4);
    act(() => navigate('/memospace/mem1?item=v1'));
    const video = await waitFor(() => screen.getByRole('dialog').querySelector('video') || expect.fail());
    fireEvent.play(video);
    await sound.pass(1);
    expect(sound.playing).toBe(0);
    fireEvent.pause(video);
    await sound.pass(1);
    expect(sound.playing).toBe(1);
  });

  it('ends when the memory is closed, and frees the sound', async () => {
    open();
    await enter();
    await sound.pass(4);
    fireEvent.click(screen.getByRole('link', { name: 'Back to MemoSpace' }));
    await screen.findByText('Main screen');
    await sound.pass(1);
    expect([sound.playing, sound.context.state, sound.audio.src]).toEqual([0, 'closed', '']);
  });

  it('plays the music of the other memory after going to one', async () => {
    memospaceApi.getMemory.mockImplementation(async (id) =>
      id === 'mem1' ? makeMemory() : makeMemory({ id, title: 'Goa', music: { song: RAIN, startTime: 5, endTime: 15, volume: 0.5 } })
    );
    open();
    await enter();
    await sound.pass(4);
    act(() => navigate('/memospace/mem2'));
    await screen.findByText('Goa', { selector: 'p' });
    await sound.pass(1);
    expect(sound.playing).toBe(0);
    await enter();
    await sound.pass(4);
    expect([sound.playing, sound.audio.src, Math.round(sound.audio.currentTime)]).toEqual([1, url('rain'), 9]);
  });

  it('asks for a new link when the song cannot be loaded, and goes on with it', async () => {
    open();
    await enter();
    await sound.pass(6);
    memospaceApi.getMemory.mockResolvedValue(makeMemory({ music: { ...makeMemory().music, song: { ...RIVER, url: url('river-new') } } }));
    act(() => void sound.audio.dispatchEvent(new Event('error')));
    await waitFor(() => expect(sound.audio.src).toBe(url('river-new')));
    await sound.pass(1);
    expect(sound.audio.currentTime).toBeCloseTo(27, 0);
  });
});

describe('Choosing background music', () => {
  const picker = () => screen.getByRole('dialog', { name: 'Background music' });
  const handle = (name) => within(picker()).getByRole('slider', { name });

  it('saves a chosen part of an uploaded song with a new memory', async () => {
    memospaceApi.createMemory.mockResolvedValue(makeMemory());
    memospaceApi.uploadMedia.mockResolvedValue(MEDIA[1]);
    open('/memospace/new');
    fireEvent.change(await screen.findByLabelText(/memory title/i), { target: { value: 'Trip' } });
    fireEvent.change(screen.getByTestId('media-input'), { target: { files: [new File(['x'], 'a.jpg', { type: 'image/jpeg' })] } });
    click('Add music');
    fireEvent.click(await within(picker()).findByRole('radio', { name: /river/ }));
    expect(within(picker()).getByRole('status').textContent).toBe('60 s chosen, up to 60 s');
    fireEvent.keyDown(handle('Start of the music'), { key: 'PageUp' });
    fireEvent.keyDown(handle('End of the music'), { key: 'ArrowLeft' });
    fireEvent.change(within(picker()).getByLabelText('Volume'), { target: { value: '0.4' } });
    click('Use this music');
    expect(screen.getByText('0:10 to 0:59, repeats')).toBeDefined();
    click('Save memory');
    await waitFor(() =>
      expect(memospaceApi.createMemory).toHaveBeenCalledWith(expect.objectContaining({ music: { songId: 'river', startTime: 10, endTime: 59, volume: 0.4 } }))
    );
  });

  it('never lets the part get longer than a minute with the handles', async () => {
    open('/memospace/mem1/edit');
    fireEvent.click(await screen.findByRole('button', { name: 'Change music' }));
    document.querySelector('.song-trimmer__track').getBoundingClientRect = () => ({ left: 0, width: 400 }); // 2 pixels a second
    const drag = (element, from, to) => {
      const at = (type, clientX) => fireEvent(element, Object.assign(new MouseEvent(type, { bubbles: true, clientX, button: 0 }), { pointerId: 1 }));
      at('pointerdown', from);
      at('pointermove', to);
    };
    drag(handle('End of the music'), 100, 300);
    expect(within(picker()).getByText('1:30 to 2:30')).toBeDefined();
    drag(document.querySelector('.song-trimmer__part'), 200, 100);
    expect(within(picker()).getByText('0:40 to 1:40')).toBeDefined();
    drag(handle('Start of the music'), 80, 160);
    expect(within(picker()).getByText('1:20 to 1:40')).toBeDefined();
    expect(within(picker()).getByText('20 s chosen, up to 60 s')).toBeDefined();
  });

  it('uploads a song with its length, chooses it, and refuses other files', async () => {
    vi.spyOn(musicUtils, 'readSong').mockResolvedValue({ duration: 30.2, waveform: [1, 2] });
    memospaceApi.uploadSong.mockResolvedValue(makeSong('new', { duration: 30.2 }));
    open('/memospace/new');
    fireEvent.click(await screen.findByRole('button', { name: 'Add music' }));
    const choose = (file) => fireEvent.change(screen.getByTestId('song-input'), { target: { files: [file] } });
    choose(new File(['x'], 'photo.jpg'));
    expect(screen.getByText('Use an MP3, M4A or AAC file')).toBeDefined();
    choose(new File([new Uint8Array(2e6)], 'long.mp3'));
    expect(screen.getByText(/can be up to/)).toBeDefined();
    expect(memospaceApi.uploadSong).not.toHaveBeenCalled();
    choose(new File(['x'], 'new.mp3'));
    expect((await within(picker()).findByRole('radio', { name: /new\.mp3/ })).checked).toBe(true);
    expect(memospaceApi.uploadSong.mock.calls[0][1]).toEqual({ duration: 30.2, waveform: [1, 2] });
    expect(within(picker()).getByText('0:00 to 0:30')).toBeDefined();
  });

  it('plays the part as it will sound, and is silent once the dialog is closed', async () => {
    open('/memospace/mem1/edit');
    fireEvent.click(await screen.findByRole('button', { name: 'Change music' }));
    click('Listen');
    await sound.pass(5);
    expect([sound.playing, Math.round(sound.audio.currentTime)]).toEqual([1, 25]);
    fireEvent.click(await within(picker()).findByRole('radio', { name: /rain/ }));
    await sound.pass(1);
    expect(sound.playing).toBe(0);
    click('Listen');
    await sound.pass(1);
    click('Cancel');
    await sound.pass(1);
    expect(sound.playing).toBe(0);
  });

  it('is removed from a memory, and is only sent when it was changed', async () => {
    memospaceApi.updateMemory.mockImplementation(async (_id, body) => makeMemory(body));
    open('/memospace/mem1/edit');
    expect(await screen.findByText('river.mp3')).toBeDefined();
    fireEvent.change(screen.getByLabelText(/memory title/i), { target: { value: 'Goa' } });
    click('Save details');
    await waitFor(() => expect(memospaceApi.updateMemory).toHaveBeenLastCalledWith('mem1', { title: 'Goa', travelDate: null, description: '' }));
    click('Remove music');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save details' }).disabled).toBe(false));
    click('Save details');
    await waitFor(() => expect(memospaceApi.updateMemory).toHaveBeenLastCalledWith('mem1', expect.objectContaining({ music: null })));
  });
});
