import { useEffect, useState, useSyncExternalStore } from 'react';
import { MusicPlayer } from '../utils/music-player.js';

const SILENT = { hasStarted: false, isOn: false, hasFailed: false, volume: 0 };
const subscribeToNothing = () => () => {};
const getSilent = () => SILENT;

/**
 * One music player that lives as long as `ownerId` and the song stay the same, whatever else is
 * rendered again. Returns `player: null` while there is no music.
 *
 * @param {{ song: { id: string, url: string }, startTime: number, endTime: number, volume: number } | null} music
 * @param {string} ownerId - The memory it belongs to
 * @param {() => void} [onLinkFailed] - The song could not be loaded, and needs a new link
 */
export function useMusicPlayer(music, ownerId, onLinkFailed) {
  const { song, startTime, endTime, volume } = music || {};
  const url = song?.url;
  const key = song && `${ownerId} ${song.id}`;
  const [player, setPlayer] = useState(null);

  useEffect(() => {
    if (!key) return undefined;
    const created = new MusicPlayer({ url, startTime, endTime, volume });
    setPlayer(created);
    return () => {
      created.dispose();
      setPlayer(null);
    };
    // Everything else is passed on to the player below, without starting over
  }, [key]);

  useEffect(() => {
    if (player) player.onLinkFailed = onLinkFailed;
  }, [player, onLinkFailed]);
  useEffect(() => player?.setUrl(url), [player, url]);
  useEffect(() => player?.setPart({ startTime, endTime }), [player, startTime, endTime]);
  useEffect(() => player?.setVolume(volume), [player, volume]);

  const state = useSyncExternalStore(player?.subscribe ?? subscribeToNothing, player?.getSnapshot ?? getSilent);
  return { player, ...state };
}
