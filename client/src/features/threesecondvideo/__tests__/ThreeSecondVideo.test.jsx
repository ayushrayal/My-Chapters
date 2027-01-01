import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { ToastProvider } from '../../../context/ToastContext.jsx';
import api from '../../../lib/axios.js';
import { AppRoutes } from '../../../routes/AppRoutes.jsx';
import * as authHook from '../../auth/hooks/useAuth.js';
import { threeSecondVideoApi } from '../services/threeSecondVideo.api.js';
import * as media from '../utils/media.js';

const clip = (date, change = {}) => ({
  date,
  duration: 3,
  uploadedAt: `${date}T12:00:00.000Z`,
  canReplace: false,
  replaceableUntil: null,
  urls: { video: `https://ik.test/${date}.mp4`, thumb: `https://ik.test/${date}.jpg` },
  ...change
});
const fresh = (date) => clip(date, { canReplace: true, replaceableUntil: '2027-01-08T20:00:00.000Z' });
const yearOf = (change = {}) => ({
  year: 2027,
  currentYear: 2027,
  firstYear: 2026,
  hasEnded: false,
  canAdd: true,
  frame: 'LANDSCAPE',
  isStorageReady: true,
  maxUploadBytes: 200 * 1024 * 1024,
  clips: [],
  missingDates: [],
  film: null,
  ...change
});
const ended = (change) => yearOf({ year: 2026, hasEnded: true, ...change });
const film = (change) => ({ status: 'READY', progress: 100, error: '', size: 200 * 1024 * 1024, duration: 1095, clipCount: 365, generatedAt: '2027-01-01T10:00:00Z', ...change });

const open = async (path = '/three-second-video') => {
  render(
    <ToastProvider>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
      </MemoryRouter>
    </ToastProvider>
  );
  await screen.findByRole('heading', { name: 'Three Second Video' }, { timeout: 5000 });
  await waitFor(() => expect(screen.queryByLabelText('Loading')).toBeNull());
};
const day = (name) => screen.getByRole('button', { name: new RegExp(`${name}:`) });
const button = (name) => screen.getByRole('button', { name });
const dialog = () => within(screen.getByRole('dialog'));
const file = new File(['video'], 'holiday.mp4', { type: 'video/mp4' });
const choose = (chosen = file) => fireEvent.change(screen.getByLabelText('Choose a video'), { target: { files: [chosen] } });

describe('Three Second Video', () => {
  let getYear;
  let saveClip;

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 0, 8, 10) }); // January 8
    vi.spyOn(authHook, 'useAuth').mockReturnValue({
      user: { id: 'u1', username: 'ayush' },
      space: { id: 's1', name: 'My Space' },
      isAuthenticated: true,
      isLoading: false
    });
    getYear = vi.spyOn(threeSecondVideoApi, 'getYear').mockResolvedValue(yearOf());
    saveClip = vi.spyOn(threeSecondVideoApi, 'saveClip').mockImplementation(async (date) => ({ clip: fresh(date), frame: 'LANDSCAPE' }));
    vi.spyOn(media, 'readDuration').mockResolvedValue(3);
    vi.spyOn(media, 'drawFrames').mockReturnValue(() => {});
    URL.createObjectURL = vi.fn(() => 'blob:video');
    URL.revokeObjectURL = vi.fn();
    window.HTMLMediaElement.prototype.pause = vi.fn();
    window.HTMLMediaElement.prototype.play = vi.fn(async () => {});
    window.HTMLMediaElement.prototype.load = vi.fn();
    return () => vi.useRealTimers();
  });

  it('shows every day with its state, and never calls a missed day failed', async () => {
    getYear.mockResolvedValue(yearOf({ clips: [clip('2027-01-01'), fresh('2027-01-07')] }));
    await open();
    expect(screen.getAllByRole('region', { name: /^(January|December)$/ })).toHaveLength(2);
    expect(day('Friday, January 1').getAttribute('aria-label')).toMatch(/locked/);
    expect(day('Thursday, January 7').getAttribute('aria-label')).toMatch(/can be replaced/);
    expect(day('Saturday, January 2').getAttribute('aria-label')).toMatch(/add a video/);
    expect(day('Saturday, January 2').disabled).toBe(false);
    expect(day('Friday, January 8').getAttribute('aria-current')).toBe('date');
    expect(day('Saturday, January 9').disabled).toBe(true);
    expect(document.body.textContent).not.toMatch(/failed|skipped|missed/i);
  });

  it('offers no film during the year', async () => {
    await open();
    expect(screen.queryByRole('button', { name: /generate/i })).toBeNull();
    expect(screen.getByText(/can be made from January 1, 2028/)).toBeDefined();
  });

  it('saves a short video of a missed day without trimming', async () => {
    media.readDuration.mockResolvedValue(1.4);
    await open();
    await userEvent.click(day('Saturday, January 2'));
    choose();
    await screen.findByRole('button', { name: 'Save video' });
    expect(screen.queryByRole('slider')).toBeNull();
    await userEvent.click(button('Save video'));
    expect(saveClip).toHaveBeenCalledWith('2027-01-02', expect.objectContaining({ file, start: 0, duration: 1.4, isReplacing: false }), expect.anything());
    await waitFor(() => expect(day('Saturday, January 2').getAttribute('aria-label')).toMatch(/can be replaced/));
    expect(dialog().getByLabelText(/Video of Saturday, January 2/)).toBeDefined();
  });

  it('trims a longer video with the handles, to any part of at most three seconds', async () => {
    media.readDuration.mockResolvedValue(40);
    await open();
    await userEvent.click(button(/Add today/));
    choose();
    const end = await screen.findByRole('slider', { name: 'End of the clip' });
    const start = screen.getByRole('slider', { name: 'Start of the clip' });
    for (let count = 0; count < 5; count += 1) fireEvent.keyDown(end, { key: 'PageUp' });
    expect([start, end].map((handle) => handle.getAttribute('aria-valuenow'))).toEqual(['5', '8']);
    fireEvent.keyDown(start, { key: 'PageUp' });
    expect(screen.getByRole('status').textContent).toBe('2 s chosen');
    fireEvent.change(screen.getByRole('slider', { name: /Find the moment/ }), { target: { value: '30' } });
    expect([start, end].map((handle) => handle.getAttribute('aria-valuenow'))).toEqual(['30', '32']);
    await userEvent.click(button('Save video'));
    expect(saveClip).toHaveBeenCalledWith('2027-01-08', expect.objectContaining({ start: 30, duration: 2 }), expect.anything());
  });

  it('asks for the shape of the year only with its first video', async () => {
    getYear.mockResolvedValue(yearOf({ frame: null }));
    await open();
    await userEvent.click(button(/Add today/));
    await userEvent.click(screen.getByText('Portrait 9:16'));
    choose();
    await userEvent.click(await screen.findByRole('button', { name: 'Save video' }));
    expect(saveClip.mock.calls[0][1].frame).toBe('PORTRAIT');
    await userEvent.click(await screen.findByRole('button', { name: 'Close modal' }));
    await userEvent.click(day('Saturday, January 2'));
    expect(screen.queryByText('Portrait 9:16')).toBeNull();
  });

  it('records with the camera and shows the result before it is saved', async () => {
    const recorded = new File(['clip'], 'recording.webm', { type: 'video/webm' });
    const stream = { getTracks: () => [] };
    vi.spyOn(media, 'canRecord').mockReturnValue(true);
    vi.spyOn(media, 'openCamera').mockResolvedValue(stream);
    let finish;
    const record = vi.spyOn(media, 'recordStream').mockReturnValue({ stop: vi.fn(), done: new Promise((resolve) => (finish = resolve)) });
    await open();
    await userEvent.click(button(/Add today/));
    await userEvent.click(button(/Record video/));
    await waitFor(() => expect(button('Record').disabled).toBe(false));
    await userEvent.click(button('Record'));
    expect(record).toHaveBeenCalledWith(stream, expect.closeTo(3, 0));
    await act(async () => finish(recorded));
    await userEvent.click(await screen.findByRole('button', { name: 'Save video' }));
    expect(saveClip.mock.calls[0][1].file).toBe(recorded);
  });

  it('explains a blocked camera and leaves the way to the gallery open', async () => {
    vi.spyOn(media, 'canRecord').mockReturnValue(true);
    vi.spyOn(media, 'openCamera').mockRejectedValue(new Error('The camera or microphone is blocked.'));
    await open();
    await userEvent.click(button(/Add today/));
    await userEvent.click(button(/Record video/));
    expect((await screen.findByRole('alert')).textContent).toMatch(/blocked/);
    await userEvent.click(button('Back'));
    expect(button(/Upload from gallery/)).toBeDefined();
  });

  it('replaces a recent video, and offers nothing but playing for a locked one', async () => {
    getYear.mockResolvedValue(yearOf({ clips: [clip('2027-01-01'), fresh('2027-01-07')] }));
    await open();
    await userEvent.click(day('Friday, January 1'));
    expect(dialog().getByText(/Locked/)).toBeDefined();
    expect(dialog().queryByRole('button', { name: /replace/i })).toBeNull();
    expect(dialog().getByLabelText(/Video of/).getAttribute('src')).toContain('2027-01-01');
    await userEvent.click(button('Close modal'));

    await userEvent.click(day('Thursday, January 7'));
    await userEvent.click(button('Replace Video'));
    choose();
    await userEvent.click(await screen.findByRole('button', { name: 'Replace video' }));
    expect(saveClip).toHaveBeenCalledWith('2027-01-07', expect.objectContaining({ isReplacing: true }), expect.anything());
  });

  it('keeps the chosen video after an error, so it can be sent again', async () => {
    saveClip.mockRejectedValueOnce({ response: { status: 503, data: { message: 'Media storage is not available right now.' } } });
    await open();
    await userEvent.click(button(/Add today/));
    choose();
    await userEvent.click(await screen.findByRole('button', { name: 'Save video' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/not available/);
    await userEvent.click(button('Save video'));
    expect(saveClip).toHaveBeenCalledTimes(2);
  });

  it('refuses a video that is too large before sending it', async () => {
    getYear.mockResolvedValue(yearOf({ maxUploadBytes: 2 }));
    await open();
    await userEvent.click(button(/Add today/));
    choose();
    expect((await screen.findByRole('alert')).textContent).toMatch(/shorten it/);
  });

  // --- A year that is over -------------------------------------------------------------------------

  it('lists the days that still need a video instead of the film', async () => {
    getYear.mockResolvedValue(ended({ clips: [clip('2026-01-01')], missingDates: ['2026-01-02', '2026-06-15'] }));
    await open('/three-second-video/2026');
    expect(screen.getByRole('heading', { name: '2 days still need a video' })).toBeDefined();
    expect(screen.queryByRole('button', { name: /generate/i })).toBeNull();
    await userEvent.click(button('Jun 15'));
    expect(screen.getByRole('dialog', { name: 'Monday, June 15' })).toBeDefined();
  });

  it('makes the film after a question, and sends a body the server accepts', async () => {
    const post = vi.spyOn(api, 'post').mockResolvedValue({ data: { data: ended({ canAdd: false, film: film({ status: 'GENERATING', progress: 30 }) }) } });
    getYear.mockResolvedValue(ended());
    await open('/three-second-video/2026');
    await userEvent.click(button('Generate Final Video'));
    expect(post).not.toHaveBeenCalled();
    await userEvent.click(button('Generate'));
    expect(post).toHaveBeenCalledWith('/three-second-video/years/2026/film', {}, expect.anything()); // "null" is not accepted
    expect((await screen.findByRole('progressbar')).getAttribute('aria-valuenow')).toBe('30');
  });

  it('says why a film failed and can try again', async () => {
    const request = vi.spyOn(threeSecondVideoApi, 'requestFilm').mockResolvedValue(ended({ film: film({ status: 'GENERATING', progress: 0 }) }));
    getYear.mockResolvedValue(ended({ film: film({ status: 'FAILED', error: 'Media storage is not available right now.' }) }));
    await open('/three-second-video/2026');
    expect(screen.getByText(/not available right now/)).toBeDefined();
    await userEvent.click(button('Try again'));
    expect(request).toHaveBeenCalledWith(2026);
  });

  it('plays and downloads a finished film', async () => {
    getYear.mockResolvedValue(ended({ canAdd: false, film: film() }));
    await open('/three-second-video/2026');
    expect(screen.getByText('365 days, 18:15 long, 200 MB')).toBeDefined();
    const link = screen.getByRole('link', { name: 'Download Yearly Video' });
    expect(link.getAttribute('href')).toMatch(/\/three-second-video\/years\/2026\/film\?download=1$/);
    await userEvent.click(button('Play Yearly Video'));
    expect(screen.getByLabelText('The film of 2026').getAttribute('src')).toMatch(/\/years\/2026\/film$/);
  });
});
