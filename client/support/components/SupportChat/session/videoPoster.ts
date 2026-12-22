const getVideoCoverSeekTimes = (duration: number): number[] => {
  if (!Number.isFinite(duration) || duration <= 0) return [0];
  const maxTime = Math.max(0, duration - 0.05);
  const candidates = [
    Math.max(0.1, duration * 0.1),
    Math.max(0.2, duration * 0.25),
    Math.max(0.1, duration * 0.5),
    Math.max(0.1, duration * 0.75),
    Math.max(0.1, duration * 0.9),
    1,
    2,
    3,
    0,
  ];
  return Array.from(
    new Set(candidates.map((t) => Number(Math.min(t, maxTime).toFixed(3))))
  );
};

const canvasLooksBlack = (canvas: HTMLCanvasElement): boolean => {
  const ctx = canvas.getContext('2d');
  if (!ctx || canvas.width <= 0 || canvas.height <= 0) return true;

  const sampleWidth = Math.min(48, canvas.width);
  const sampleHeight = Math.min(48, canvas.height);
  const sampleCanvas = document.createElement('canvas');
  sampleCanvas.width = sampleWidth;
  sampleCanvas.height = sampleHeight;
  const sampleCtx = sampleCanvas.getContext('2d');
  if (!sampleCtx) return true;
  sampleCtx.drawImage(canvas, 0, 0, sampleWidth, sampleHeight);

  const { data } = sampleCtx.getImageData(0, 0, sampleWidth, sampleHeight);
  let brightPixels = 0;
  let totalBrightness = 0;
  for (let i = 0; i < data.length; i += 4) {
    const brightness = data[i] + data[i + 1] + data[i + 2];
    const alpha = data[i + 3];
    totalBrightness += brightness;
    if (alpha > 0 && brightness > 45) brightPixels += 1;
  }
  const pixelCount = sampleWidth * sampleHeight;
  const averageBrightness = totalBrightness / pixelCount / 3;
  return averageBrightness < 14 && brightPixels / pixelCount < 0.01;
};

const captureVideoFrameDataUrl = (
  video: HTMLVideoElement,
  maxEdge: number
): { dataUrl: string; isBlack: boolean } => {
  const width = video.videoWidth;
  const height = video.videoHeight;
  if (width <= 0 || height <= 0) return { dataUrl: '', isBlack: true };

  const scale = Math.min(1, maxEdge / Math.max(width, height));
  const targetWidth = Math.max(1, Math.round(width * scale));
  const targetHeight = Math.max(1, Math.round(height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { dataUrl: '', isBlack: true };

  ctx.drawImage(video, 0, 0, targetWidth, targetHeight);
  return {
    dataUrl: canvas.toDataURL('image/jpeg', 0.92),
    isBlack: canvasLooksBlack(canvas),
  };
};

const seekVideoFrame = (
  video: HTMLVideoElement,
  time: number,
  signal?: AbortSignal
): Promise<void> =>
  new Promise((resolve) => {
    if (signal?.aborted) {
      resolve();
      return;
    }
    let done = false;
    const cleanup = () => {
      video.removeEventListener('seeked', onSeeked);
      signal?.removeEventListener('abort', finish);
      window.clearTimeout(timer);
    };
    const finish = () => {
      if (done) return;
      done = true;
      cleanup();
      resolve();
    };
    const onSeeked = () => finish();
    const timer = window.setTimeout(finish, 800);
    video.addEventListener('seeked', onSeeked, { once: true });
    signal?.addEventListener('abort', finish, { once: true });
    try {
      video.currentTime = time;
    } catch {
      finish();
    }
  });

const waitForDecodedVideoFrame = (
  video: HTMLVideoElement,
  signal?: AbortSignal
): Promise<void> =>
  new Promise((resolve) => {
    if (signal?.aborted) {
      resolve();
      return;
    }
    let done = false;
    const videoWithFrameCallback = video as HTMLVideoElement & {
      requestVideoFrameCallback?: (callback: () => void) => number;
      cancelVideoFrameCallback?: (handle: number) => void;
    };
    let frameHandle: number | undefined;
    const cleanup = () => {
      video.removeEventListener('loadeddata', finish);
      video.removeEventListener('canplay', finish);
      signal?.removeEventListener('abort', finish);
      if (frameHandle !== undefined)
        videoWithFrameCallback.cancelVideoFrameCallback?.(frameHandle);
      window.clearTimeout(timer);
    };
    const finish = () => {
      if (done) return;
      done = true;
      cleanup();
      window.setTimeout(resolve, 80);
    };
    const timer = window.setTimeout(finish, 500);
    video.addEventListener('loadeddata', finish, { once: true });
    video.addEventListener('canplay', finish, { once: true });
    signal?.addEventListener('abort', finish, { once: true });
    if (videoWithFrameCallback.requestVideoFrameCallback) {
      frameHandle = videoWithFrameCallback.requestVideoFrameCallback(finish);
    }
  });

/**
 * 从本地视频文件生成客服卡片用的 96 像素封面，仅保留在会话内。
 * 会跳过黑场，依次尝试 10% / 25% / 50% 等时间点。
 */
export const getVideoPoster = (file: File, signal?: AbortSignal): Promise<string> =>
  new Promise((resolve) => {
    if (signal?.aborted) {
      resolve('');
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement('video');
    const controller = new AbortController();
    let resolved = false;
    const finish = (value: string) => {
      if (resolved) return;
      resolved = true;
      window.clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
      controller.abort();
      video.onloadedmetadata = null;
      video.onerror = null;
      video.pause();
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(objectUrl);
      resolve(value);
    };
    const cancel = () => finish('');
    const timer = window.setTimeout(cancel, 15000);
    signal?.addEventListener('abort', cancel, { once: true });
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.onloadedmetadata = () => {
      void (async () => {
        try {
          const seekTimes = getVideoCoverSeekTimes(video.duration);

          for (const time of seekTimes) {
            if (resolved) return;
            await seekVideoFrame(video, time, controller.signal);
            await waitForDecodedVideoFrame(video, controller.signal);
            if (resolved) return;
            const frame = captureVideoFrameDataUrl(video, 96);
            if (!frame.dataUrl) continue;
            if (!frame.isBlack) {
              finish(frame.dataUrl);
              return;
            }
          }
          finish('');
        } catch {
          finish('');
        }
      })();
    };
    video.onerror = cancel;
    video.src = objectUrl;
    video.load();
  });
