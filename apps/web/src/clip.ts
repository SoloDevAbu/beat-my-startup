import type { GameKind } from '@bms/shared';

/**
 * MP4 with H.264 first, because every phone and chat app can play it. Plain `video/mp4` is left out,
 * because it can hold other formats. Firefox makes only WebM.
 */
const TYPES = [
  { video: 'video/mp4;codecs=avc1.42E01E', sound: 'mp4a.40.2' },
  { video: 'video/webm;codecs=vp8', sound: 'opus' },
];
/**
 * WhatsApp and others refuse files above 16 MB. A fight of 45 seconds then has about 11 MB. A puzzle
 * can last four minutes, but most of its picture stands still, so it needs much less.
 */
const QUALITY: Readonly<Record<GameKind, MediaRecorderOptions>> = {
  boss: { videoBitsPerSecond: 2_000_000 },
  merge: { videoBitsPerSecond: 450_000, audioBitsPerSecond: 48_000 },
};
/** Browsers do not always say that a recording stopped. */
const STOP_TIMEOUT_MS = 3_000;

export interface ClipRecording {
  pause(): void;
  resume(): void;
  /** Ends the recording. Null when the browser could not make a video. */
  finish(): Promise<Blob | null>;
  /** Throws the recording away. */
  cancel(): void;
}

/**
 * Records one game. A clip is an extra, so every problem ends in null and never in an error: the
 * page then does not offer a clip.
 */
export function recordClip(
  kind: GameKind,
  capture: () => MediaStream | null,
): ClipRecording | null {
  const parts: Blob[] = [];
  let failed = false;
  let stream: MediaStream | null = null;
  let recorder: MediaRecorder;
  let type: string | undefined;
  const stopTracks = () => {
    for (const track of stream?.getTracks() ?? []) track.stop();
  };
  try {
    // Asked first, because a page without `MediaRecorder` must not start a capture.
    const supports = (name: string) => MediaRecorder.isTypeSupported(name);
    if (!TYPES.some(({ video }) => supports(video))) return null;
    stream = capture();
    if (!stream) return null;
    // Firefox records nothing at all when the type names a sound format and there is no sound.
    const hasSound = stream.getAudioTracks().length > 0;
    type = TYPES.map(({ video, sound }) => (hasSound ? `${video},${sound}` : video)).find(supports);
    if (!type) throw new Error('No video type is supported');
    recorder = new MediaRecorder(stream, { mimeType: type, ...QUALITY[kind] });
    recorder.ondataavailable = ({ data }) => data.size > 0 && parts.push(data);
    recorder.onerror = () => {
      failed = true;
    };
    recorder.start(1_000);
  } catch {
    stopTracks();
    return null;
  }

  const stop = () => {
    if (recorder.state !== 'inactive') recorder.stop();
    stopTracks();
  };
  return {
    pause: () => recorder.state === 'recording' && recorder.pause(),
    resume: () => recorder.state === 'paused' && recorder.resume(),
    async finish() {
      // A recorder that stopped by itself has lost the end of the fight.
      if (failed || recorder.state === 'inactive') {
        stop();
        return null;
      }
      const stopped = new Promise<boolean>((resolve) => {
        recorder.onstop = () => resolve(true);
        setTimeout(() => resolve(false), STOP_TIMEOUT_MS);
      });
      stop();
      if (!(await stopped) || failed || parts.length === 0) return null;
      // Without the codecs, because share menus compare the plain type.
      return new Blob(parts, { type: type?.split(';')[0] ?? '' });
    },
    cancel: stop,
  };
}
