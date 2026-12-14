import { app, desktopCapturer, globalShortcut, Session, WebContents } from 'electron';

export function configureMediaAndGpuFlags(): void {
  // GPU & media acceleration
  app.commandLine.appendSwitch('enable-gpu-rasterization');
  app.commandLine.appendSwitch('enable-zero-copy');
  app.commandLine.appendSwitch('ignore-gpu-blocklist');
  app.commandLine.appendSwitch('enable-accelerated-video-decode');
  app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

  // Fast internet (HTTP/3 QUIC, async DNS, instant Back/Forward cache, parallel downloads) & 256MB disk cache
  app.commandLine.appendSwitch('enable-quic');
  app.commandLine.appendSwitch('disk-cache-size', String(256 * 1024 * 1024));
  // Prevent WebRTC local IP leaks behind VPNs/proxies
  app.commandLine.appendSwitch('force-webrtc-ip-handling-policy', 'disable_non_proxied_udp');
  const features = [
    'CanvasOopRasterization',
    'PlatformHEVCDecoderSupport',
    'BackForwardCache',
    'AsyncDns',
    'UseDnsHttpsSvcb',
    'ParallelDownloading',
  ];
  if (process.platform === 'linux') features.push('VaapiVideoDecoder', 'VaapiVideoEncoder');
  app.commandLine.appendSwitch('enable-features', features.join(','));
}

export function attachMediaHandlers(ses: Session): void {
  ses.setDisplayMediaRequestHandler(async (_request, callback) => {
    try {
      const sources = await desktopCapturer.getSources({ types: ['screen', 'window'] });
      callback(sources.length > 0 ? { video: sources[0], audio: 'loopback' } : {});
    } catch {
      callback({});
    }
  });
}

export function registerMediaKeys(getActiveWc: () => WebContents | undefined): void {
  const sendMedia = (action: 'playpause' | 'next' | 'prev' | 'stop') => {
    const wc = getActiveWc();
    if (!wc || wc.isDestroyed()) return;
    const js =
      action === 'playpause'
        ? `document.querySelectorAll('video,audio').forEach(m => m.paused ? m.play().catch(()=>{}) : m.pause())`
        : action === 'stop'
          ? `document.querySelectorAll('video,audio').forEach(m => { m.pause(); m.currentTime = 0; })`
          : `document.dispatchEvent(new KeyboardEvent('keydown', { key: '${action === 'next' ? 'MediaTrackNext' : 'MediaTrackPrevious'}' }))`;
    void wc.executeJavaScript(js).catch(() => {});
  };

  globalShortcut.register('MediaPlayPause', () => sendMedia('playpause'));
  globalShortcut.register('MediaNextTrack', () => sendMedia('next'));
  globalShortcut.register('MediaPreviousTrack', () => sendMedia('prev'));
  globalShortcut.register('MediaStop', () => sendMedia('stop'));
}

export function togglePictureInPicture(wc: WebContents | undefined): void {
  if (!wc || wc.isDestroyed()) return;
  void wc
    .executeJavaScript(
      `(() => {
        if (document.pictureInPictureElement) return document.exitPictureInPicture();
        const v = [...document.querySelectorAll('video')].find(x => !x.paused) || document.querySelector('video');
        if (v && v.requestPictureInPicture) return v.requestPictureInPicture();
      })()`
    )
    .catch(() => {});
}
