import type { ConversionVideoOptions, Input } from 'mediabunny';

/** The long side of Full HD. Larger videos are scaled down to it. */
const MAX_SIDE = 1920;
const MAX_FRAME_RATE = 30;
/**
 * The picture quality to keep, as in FFmpeg's CRF: lower is better and bigger. Measured on 1080p clips: 26 looks like
 * the original at a quarter to a half of its size, and gives still scenes less space than moving ones.
 */
const QUANTIZER = 26;
/** Longer videos get a little less quality to stay under this: the free storage plan refuses files over 50 MB. */
const TARGET_BYTES = 45 * 1000 * 1000;
const MAX_BITRATE = 5_000_000;
const MIN_BITRATE = 1_500_000;
/** Below this, 720p looks better than Full HD. */
const FULL_HD_BITRATE = 2_500_000;
const AUDIO_BITRATE = 128_000;
/** These play in every current browser, so they may stay as they are. An iPhone's HEVC does not. */
const PLAYS_EVERYWHERE = ['avc', 'vp8', 'vp9'];

/** What may be uploaded. Other videos have to be converted first. */
const UPLOADABLE = ['video/mp4', 'video/quicktime', 'video/webm'];

/** A video made smaller and ready to upload, or an error that says why it cannot be. */
export async function prepareVideo(file: File, onProgress: (percent: number) => void, signal: AbortSignal): Promise<File> {
  const video = await shrinkVideo(file, onProgress, signal);
  signal.throwIfAborted();
  if (!UPLOADABLE.includes(video.type)) throw new Error('This browser cannot read the video. Use an MP4 file, or try Google Chrome.');
  return video;
}

/**
 * Re-encodes a video in the browser as an MP4 (H.264 and AAC) that plays everywhere, much smaller at nearly the same
 * look. The recording place and other details a phone adds are left out. Gives the file back as it is when that is
 * smaller already, or when this browser cannot convert it.
 */
async function shrinkVideo(file: File, onProgress: (percent: number) => void, signal: AbortSignal): Promise<File> {
  // Loaded only when a video is chosen.
  const media = await import('mediabunny');
  const input = new media.Input({ source: new media.BlobSource(file), formats: media.ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track || !(await track.canDecode())) return file;
    const audio = await input.getPrimaryAudioTrack();
    if (audio && !(await media.canEncodeAudio('aac'))) (await import('@mediabunny/aac-encoder')).registerAacEncoder();

    const duration = await input.computeDuration();
    // What the bitrate may be for the whole video to fit the target.
    const fitting = Math.round(Math.max(MIN_BITRATE, Math.min(MAX_BITRATE, (TARGET_BYTES * 8) / Math.max(1, duration) - AUDIO_BITRATE)));
    const bytesAtMax = ((MAX_BITRATE + AUDIO_BITRATE) / 8) * duration;

    const encode = async (constantQuality: boolean): Promise<ArrayBuffer | null> => {
      const quality = new media.Quality(constantQuality ? { quantizer: QUANTIZER, bitrate: fitting } : { bitrate: fitting });
      const video = await videoOptions(track, !constantQuality && fitting < FULL_HD_BITRATE ? 1280 : MAX_SIDE);
      const target = new media.BufferTarget();
      const output = new media.Output({ format: new media.Mp4OutputFormat({ fastStart: 'in-memory' }), target });
      const conversion = await media.Conversion.init({
        input,
        output,
        tracks: 'primary',
        video: { ...video, quality },
        audio: { codec: 'aac', quality: new media.Quality({ bitrate: AUDIO_BITRATE }) },
        tags: {},
      });
      // Never drop the picture or the sound.
      if (!conversion.isValid || conversion.discardedTracks.length > 0) return null;
      conversion.onProgress = (progress) => onProgress(Math.min(99, Math.floor(progress * 100)));
      const cancel = () => void conversion.cancel();
      signal.throwIfAborted();
      signal.addEventListener('abort', cancel);
      try {
        await conversion.execute();
      } finally {
        signal.removeEventListener('abort', cancel);
      }
      return target.buffer;
    };

    // Best quality first; once more within the target if that came out too big. A long video goes straight to it.
    let result = await encode(bytesAtMax <= 2 * TARGET_BYTES);
    if (result && result.byteLength > TARGET_BYTES && bytesAtMax <= 2 * TARGET_BYTES) result = (await encode(false)) ?? result;
    if (!result) return file;
    const codec = await track.getCodec();
    if (result.byteLength >= file.size * 0.95 && codec && PLAYS_EVERYWHERE.includes(codec)) return file;
    return new File([result], `${file.name.replace(/\.[^.]+$/, '')}.mp4`, { type: 'video/mp4' });
  } catch (err) {
    signal.throwIfAborted();
    console.warn('The video could not be made smaller', err);
    return file;
  } finally {
    input.dispose();
  }
}

type VideoTrack = NonNullable<Awaited<ReturnType<Input['getPrimaryVideoTrack']>>>;

async function videoOptions(track: VideoTrack, maxSide: number): Promise<ConversionVideoOptions> {
  const [width, height, { averagePacketRate }, hdr] = await Promise.all([track.getDisplayWidth(), track.getDisplayHeight(), track.computePacketStats(100), track.hasHighDynamicRange()]);
  const scale = Math.min(1, maxSide / Math.max(width, height));
  const size = { width: 2 * Math.round((width * scale) / 2), height: 2 * Math.round((height * scale) / 2) };
  const options: ConversionVideoOptions = {
    codec: 'avc',
    forceTranscode: true,
    ...size,
    fit: 'fill', // the same shape, give or take a pixel
    ...(averagePacketRate > MAX_FRAME_RATE * 1.05 && { frameRate: MAX_FRAME_RATE }),
  };
  if (!hdr) return options;
  // H.264 has no HDR: a canvas turns the colours into ordinary ones.
  const canvas = new OffscreenCanvas(size.width, size.height);
  const context = canvas.getContext('2d')!;
  return {
    ...options,
    allowTransformationMetadata: false,
    process: (sample) => {
      sample.draw(context, 0, 0, size.width, size.height);
      return canvas;
    },
  };
}
