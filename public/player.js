const params = new URLSearchParams(location.search);
const source = new URL(params.get('src') || location.href);
const mount = document.querySelector('#player');
let muted = params.get('muted') === '1';
let restoreMuted;
let player;
let unavailable = false;
const autoplay = params.get('autoplay') === '1';
let retryMuted;

function startPlayback(play) {
  if (!autoplay) return;
  if (!muted && !player.getMuted()) {
    retryMuted = () => {
      retryMuted = undefined;
      player.setMuted(true);
      play();
    };
  }
  play();
}

window.streamDeskAudio = {
  getTitle() {
    return player?.getTitle?.();
  },
  getVolume() {
    return player?.getVolume();
  },
  setVolume(value) {
    player?.setVolume(value);
  },
  setMuted(value) {
    muted = value;
    syncMute();
    return !unavailable;
  },
};

function syncMute() {
  if (!player) return;
  if (muted) {
    restoreMuted ??= player.getMuted();
    player.setMuted(true);
  } else if (restoreMuted !== undefined) {
    player.setMuted(restoreMuted);
    restoreMuted = undefined;
  }
}

function showFrame() {
  const frame = document.createElement('iframe');
  frame.src = source.href;
  frame.title = source.hostname;
  frame.allow = 'autoplay; fullscreen; picture-in-picture; encrypted-media';
  frame.allowFullscreen = true;
  mount.replaceChildren(frame);
  return frame;
}

function apiUnavailable() {
  unavailable = true;
  window.streamDeskAudio.onChange?.();
}

function loadScript(url, onLoad, onError) {
  const script = document.createElement('script');
  script.src = url;
  script.onload = onLoad;
  script.onerror = onError;
  document.head.append(script);
}

if (source.origin === 'https://www.youtube.com' && source.pathname.startsWith('/embed/')) {
  source.searchParams.set('enablejsapi', '1');
  source.searchParams.set('origin', location.origin);
  const frame = showFrame();
  window.onYouTubeIframeAPIReady = () => {
    const { PLAYING, BUFFERING, PAUSED, ENDED, CUED } = window.YT.PlayerState;
    const videoId = source.pathname.split('/').pop();
    let watching = false;
    let attempts = 0;
    let isLive = false;
    let position = Number(source.searchParams.get('start')) || 0;
    let lastProgress = 0;
    let stableSince;
    let errorAt;

    function checkPlayback(target) {
      if (!watching) return;
      const now = performance.now();
      const time = target.getCurrentTime();
      if (target.getPlayerState() === PLAYING && Number.isFinite(time) && time !== position) {
        isLive = target.getVideoData?.()?.isLive ?? isLive;
        position = time;
        lastProgress = now;
        errorAt = undefined;
        stableSince ??= now;
        if (now - stableSince >= 60000) attempts = 0;
        return;
      }
      stableSince = undefined;
      const stalled = now - lastProgress >= 20000;
      const failed = errorAt !== undefined && now - errorAt >= 5000;
      if ((!stalled && !failed) || attempts >= 2 || navigator.onLine === false) return;

      attempts++;
      lastProgress = now;
      errorAt = undefined;
      // Reuse the player to retain audio settings. Let live streams pick the live edge.
      const request = { videoId };
      if (!isLive && position > 0) request.startSeconds = position;
      target.loadVideoById(request);
    }

    new window.YT.Player(frame, {
      events: {
        onReady({ target }) {
          player = {
            getTitle: () => target.getVideoData?.()?.title || target.videoTitle,
            getMuted: () => target.isMuted(),
            getVolume: () => target.getVolume(),
            setVolume: value => target.setVolume(value),
            setMuted: value => value ? target.mute() : target.unMute(),
          };
          syncMute();
          window.streamDeskAudio.onChange?.();
          isLive = Boolean(target.getVideoData?.()?.isLive);
          setInterval(() => checkPlayback(target), 2000);
          startPlayback(() => target.playVideo());
        },
        onStateChange({ data }) {
          window.streamDeskAudio.onTitleChange?.();
          if (data === PLAYING) retryMuted = undefined;
          if (muted && data === PLAYING) syncMute();
          if (data === PLAYING || data === BUFFERING) {
            if (!watching) lastProgress = performance.now();
            watching = true;
          } else if ([PAUSED, ENDED, CUED].includes(data)) {
            watching = false;
            stableSince = errorAt = undefined;
          }
        },
        onError({ data }) {
          // Invalid ID, unavailable video, embedding restrictions or missing referrer.
          if ([2, 100, 101, 150, 153].includes(data)) {
            watching = false;
            return;
          }
          if (watching) errorAt ??= performance.now();
        },
        onAutoplayBlocked() {
          watching = false;
          retryMuted?.();
        },
      },
    });
  };
  loadScript('https://www.youtube.com/iframe_api', null, apiUnavailable);
} else if (source.origin === 'https://player.twitch.tv' && source.pathname === '/') {
  const fallback = () => {
    source.searchParams.set('muted', String(muted));
    source.searchParams.set('autoplay', String(autoplay));
    showFrame();
    apiUnavailable();
  };
  loadScript('https://player.twitch.tv/js/embed/v1.js', () => {
    const Player = window.Twitch?.Player;
    if (!Player) {
      fallback();
      return;
    }
    const { channel, video } = Object.fromEntries(source.searchParams);
    const target = new Player(mount.id, {
      width: '100%', height: '100%', autoplay: false,
      parent: source.searchParams.getAll('parent'),
      ...(video ? { video } : { channel }),
    });
    target.addEventListener(Player.READY, () => {
      player = {
        getMuted: () => target.getMuted(),
        setMuted: value => target.setMuted(value),
        getVolume: () => Math.round(target.getVolume() * 100),
        setVolume: value => target.setVolume(value / 100),
      };
      syncMute();
      window.streamDeskAudio.onChange?.();
      startPlayback(() => target.play());
    });
    target.addEventListener(Player.PLAYBACK_BLOCKED, () => retryMuted?.());
    target.addEventListener(Player.PLAYING, () => { retryMuted = undefined; });
    target.addEventListener(Player.PLAY, () => {
      if (muted) syncMute();
    });
  }, fallback);
}
