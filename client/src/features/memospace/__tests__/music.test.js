import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MusicPlayer } from '../utils/music-player.js';
import { fadeLevel, firstPart, isSameMusic, moveEnd, movePart, moveStart, toMusicBody } from '../utils/music.js';
import { installFakeAudio, removeFakeAudio } from './fake-audio.js';

describe('The part of a song', () => {
  it('fades in over 3 seconds, stays, and fades out over the last 3', () => {
    const part = { startTime: 20, endTime: 50 };
    const at = (time) => Number(fadeLevel(time, part).toFixed(2));
    expect([20, 21.5, 23, 35, 47, 48.5, 50].map(at)).toEqual([0, 0.5, 1, 1, 1, 0.5, 0]);
    expect([at(10), at(60)]).toEqual([0, 0]);
  });

  it('shares its time between the fades when it is short', () => {
    const part = { startTime: 10, endTime: 12 };
    expect([10, 10.5, 11, 11.5, 12].map((time) => fadeLevel(time, part))).toEqual([0, 0.5, 1, 0.5, 0]);
  });

  it('is the first minute at first, or the whole of a shorter song', () => {
    expect(firstPart(200)).toEqual({ startTime: 0, endTime: 60 });
    expect(firstPart(42.37)).toEqual({ startTime: 0, endTime: 42.3 });
  });

  it('never gets longer than 60 seconds: the other end comes along', () => {
    expect(moveEnd({ startTime: 10, endTime: 40 }, 95, 200)).toEqual({ startTime: 35, endTime: 95 });
    expect(moveStart({ startTime: 100, endTime: 150 }, 20, 200)).toEqual({ startTime: 20, endTime: 80 });
    expect(moveStart({ startTime: 10, endTime: 70 }, 30, 200)).toEqual({ startTime: 30, endTime: 70 });
  });

  it('can be as short as a second, and stays in the song', () => {
    expect(moveEnd({ startTime: 10, endTime: 40 }, 5, 200)).toEqual({ startTime: 4, endTime: 5 });
    expect(moveStart({ startTime: 10, endTime: 40 }, 500, 200)).toEqual({ startTime: 199, endTime: 200 });
    expect(moveEnd({ startTime: 10, endTime: 40 }, -50, 200)).toEqual({ startTime: 0, endTime: 1 });
  });

  it('keeps its length when it is moved as a whole', () => {
    expect(movePart({ startTime: 10, endTime: 40 }, 62.34, 200)).toEqual({ startTime: 62.3, endTime: 92.3 });
    expect(movePart({ startTime: 10, endTime: 40 }, 190, 200)).toEqual({ startTime: 170, endTime: 200 });
    expect(movePart({ startTime: 10, endTime: 40 }, -5, 200)).toEqual({ startTime: 0, endTime: 30 });
  });

  it('is sent with the ID of its song only', () => {
    const music = { song: { id: 's1', name: 'a.mp3', url: 'x' }, startTime: 1, endTime: 9, volume: 0.5 };
    expect(toMusicBody(music)).toEqual({ songId: 's1', startTime: 1, endTime: 9, volume: 0.5 });
    expect(toMusicBody(null)).toBeNull();
    expect(isSameMusic(music, { ...music, song: { ...music.song, url: 'new-link' } })).toBe(true);
    expect([isSameMusic(music, null), isSameMusic(null, null), isSameMusic(music, { ...music, volume: 1 })]).toEqual([false, true, false]);
  });
});

describe('MusicPlayer', () => {
  let sound;
  let player;
  const create = (options = {}) => new MusicPlayer({ url: 'song-1', startTime: 20, endTime: 50, volume: 0.8, ...options });
  beforeEach(() => {
    sound = installFakeAudio();
    player = create();
  });
  afterEach(() => {
    player.dispose();
    removeFakeAudio();
  });

  it('does nothing before it is started', () => {
    expect(sound.audio).toBeUndefined();
    expect(player.getSnapshot()).toMatchObject({ hasStarted: false, isOn: false });
  });

  it('starts at the chosen part, fades in, and holds the volume', async () => {
    player.start();
    const levels = await sound.pass(5);
    expect(sound.audio.currentTime).toBeCloseTo(25, 1);
    expect(levels[0]).toBeLessThan(0.05);
    expect(levels[29]).toBeCloseTo(0.4, 1); // after 1.5 seconds
    expect(levels.at(-1)).toBeCloseTo(0.8);
    levels.reduce((before, level) => (expect(level - before).toBeLessThan(0.05), level)); // no jumps
  });

  it('fades out, starts over, and fades in again, on every round', async () => {
    player.start();
    await sound.pass(26);
    for (let round = 0; round < 3; round += 1) {
      const levels = await sound.pass(30);
      expect(Math.max(...levels)).toBeCloseTo(0.8);
      expect(Math.min(...levels)).toBeLessThan(0.02);
      levels.reduce((before, level) => (expect(Math.abs(level - before)).toBeLessThan(0.05), level));
      expect(sound.audio.currentTime).toBeGreaterThanOrEqual(20);
      expect(sound.audio.currentTime).toBeLessThan(50.1);
    }
    expect(sound.FakeAudio.all).toHaveLength(1);
  });

  it('repeats a part that ends with the song', async () => {
    player.dispose();
    player = create({ startTime: 190, endTime: 200 });
    player.start();
    await sound.pass(14);
    expect(sound.audio.paused).toBe(false);
    expect(sound.audio.currentTime).toBeGreaterThan(190);
    expect(sound.audio.currentTime).toBeLessThan(200);
    expect(player.getSnapshot().isOn).toBe(true);
  });

  it('pauses at the exact position and goes on from there', async () => {
    player.start();
    await sound.pass(12);
    player.toggle();
    expect(player.getSnapshot().isOn).toBe(false);
    await sound.pass(0.5);
    expect(sound.audio.paused).toBe(true);
    const position = sound.audio.currentTime;
    expect(position).toBeGreaterThan(31.9);
    await sound.pass(30);
    expect(sound.audio.currentTime).toBe(position);
    player.toggle();
    await sound.pass(0.05);
    expect(sound.audio.currentTime - position).toBeLessThanOrEqual(0.06);
    expect(sound.level).toBeCloseTo(0.8); // in the middle of the part, so no long fade
    expect(sound.FakeAudio.all).toHaveLength(1);
  });

  it('follows the volume at once, also in a fade', async () => {
    player.start();
    await sound.pass(10);
    player.setVolume(0.3);
    expect(sound.level).toBeCloseTo(0.3);
    player.setVolume(1);
    await sound.pass(18.5); // 1.5 seconds before the end
    expect(sound.level).toBeCloseTo(0.5, 1);
    player.toggle();
    await sound.pass(1);
    player.setVolume(0.5);
    expect(sound.level).toBe(0); // stays off
  });

  it('gives way to other sound and comes back at the same position', async () => {
    player.start();
    await sound.pass(8);
    player.setHeld(true);
    await sound.pass(5);
    const position = sound.audio.currentTime;
    expect([sound.audio.paused, player.getSnapshot().isOn]).toEqual([true, true]);
    player.setHeld(false);
    await sound.pass(1);
    expect(sound.audio.currentTime).toBeCloseTo(position + 1);
  });

  it('stays off after other sound if it was turned off, and waits if it was turned on meanwhile', async () => {
    player.start();
    await sound.pass(5);
    player.setHeld(true);
    player.toggle();
    player.setHeld(false);
    await sound.pass(1);
    expect(sound.audio.paused).toBe(true);
    player.setHeld(true);
    player.toggle();
    await sound.pass(1);
    expect(sound.audio.paused).toBe(true);
    player.setHeld(false);
    await sound.pass(1);
    expect(sound.audio.paused).toBe(false);
  });

  it('survives fast clicks without a second sound or a lost pause', async () => {
    player.start();
    await sound.pass(5);
    for (let i = 0; i < 6; i += 1) player.toggle();
    await sound.pass(1);
    expect([sound.playing, player.getSnapshot().isOn]).toEqual([1, true]);
    for (let i = 0; i < 5; i += 1) player.toggle();
    await sound.pass(1);
    expect(sound.playing).toBe(0);
  });

  it('waits for the next click when the browser refuses to play', async () => {
    sound.FakeAudio.rejectPlay = 'NotAllowedError';
    player.start();
    await sound.pass(1);
    expect(sound.playing).toBe(0);
    sound.FakeAudio.rejectPlay = null;
    window.dispatchEvent(new Event('pointerup'));
    await sound.pass(1);
    expect(sound.playing).toBe(1);
  });

  it('shows that it is off when it is paused from outside, for example by a headset', async () => {
    player.start();
    await sound.pass(5);
    sound.audio.pause();
    sound.audio.dispatchEvent(new Event('pause'));
    expect(player.getSnapshot().isOn).toBe(false);
    player.toggle();
    await sound.pass(1);
    expect(sound.audio.currentTime).toBeCloseTo(26, 0);
  });

  it('keeps playing when a new link arrives, and uses it at the same position once the old one fails', async () => {
    player.onLinkFailed = vi.fn();
    player.start();
    await sound.pass(10);
    player.setUrl('song-2');
    await sound.pass(1);
    expect([sound.audio.src, Math.round(sound.audio.currentTime)]).toEqual(['song-1', 31]);
    sound.audio.dispatchEvent(new Event('error'));
    expect(player.getSnapshot().hasFailed).toBe(true);
    expect(player.onLinkFailed).toHaveBeenCalledTimes(1);
    player.setUrl('song-3');
    await sound.pass(1);
    expect([sound.audio.src, Math.round(sound.audio.currentTime), sound.playing]).toEqual(['song-3', 32, 1]);
  });

  it('frees the sound when it is disposed', async () => {
    player.start();
    await sound.pass(5);
    player.dispose();
    await sound.pass(0.5);
    expect([sound.audio.paused, sound.audio.src, sound.context.state]).toEqual([true, '', 'closed']);
    player.toggle();
    player.start();
    await sound.pass(1);
    expect(sound.playing).toBe(0);
  });

  it('works without the Web Audio API', async () => {
    vi.stubGlobal('AudioContext', undefined);
    player.start();
    await sound.pass(5);
    expect(sound.audio.volume).toBeCloseTo(0.8);
  });
});
