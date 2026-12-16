import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const script = readFileSync(new URL('../public/player.js', import.meta.url), 'utf8');
const videoId = 'abcdefghijk';
const states = { PLAYING: 1, BUFFERING: 3, PAUSED: 2, ENDED: 0, CUED: 5 };

function simulate(isLive = true) {
  let events, tick, interval, state = -1, now = 0, time = 30;
  const requests = [];
  const target = {
    getCurrentTime: () => time,
    getPlayerState: () => state,
    getVideoData: () => ({ isLive }),
    loadVideoById: request => requests.push({ ...request }),
  };
  const window = { YT: {
    PlayerState: states,
    Player: class {
      constructor(frame, options) { events = options.events; }
    },
  } };
  const navigator = { onLine: true };
  runInNewContext(script, {
    window, navigator, URL, URLSearchParams,
    location: new URL('http://localhost/player.html?src=https://www.youtube.com/embed/' + videoId),
    document: {
      querySelector: () => ({ replaceChildren() {} }),
      createElement: () => ({}),
      head: { append() {} },
    },
    performance: { now: () => now },
    setInterval(fn, ms) { tick = fn; interval = ms; },
  });
  window.onYouTubeIframeAPIReady();
  events.onReady({ target });
  return {
    requests, events, navigator,
    change(data) {
      state = data;
      events.onStateChange({ data, target });
    },
    wait(seconds, advancing = false) {
      const end = now + seconds * 1000;
      while (now < end) {
        now += interval;
        if (advancing) time += interval / 1000;
        tick();
      }
    },
  };
}

test('stalled live playback retries twice, then resets after sustained progress', () => {
  const p = simulate();
  p.change(states.PLAYING);
  p.wait(4, true);
  p.wait(18);
  assert.equal(p.requests.length, 0);
  p.wait(90);
  assert.deepEqual(p.requests, [{ videoId }, { videoId }]);
  p.wait(64, true);
  p.change(states.BUFFERING);
  p.wait(20);
  assert.equal(p.requests.length, 3);
});

test('temporary error resumes an archive at its last position when online', () => {
  const p = simulate(false);
  p.change(states.PLAYING);
  p.wait(4, true);
  p.navigator.onLine = false;
  p.events.onError({ data: 5 });
  p.wait(30);
  assert.equal(p.requests.length, 0);
  p.navigator.onLine = true;
  p.wait(2);
  assert.deepEqual(p.requests, [{ videoId, startSeconds: 34 }]);
});

test('idle, paused, ended, blocked and unavailable players stay stopped', () => {
  for (const stop of [
    p => p.change(states.PAUSED),
    p => p.change(states.ENDED),
    p => p.events.onAutoplayBlocked(),
    p => p.events.onError({ data: 101 }),
  ]) {
    const p = simulate();
    p.wait(30);
    p.change(states.BUFFERING);
    p.wait(16);
    stop(p);
    p.wait(60);
    assert.deepEqual(p.requests, []);
  }
});

for (const platform of ['youtube', 'twitch']) {
  test(platform + ' starts new windows, respects mute and retries blocked playback once', () => {
    for (const mode of ['restore', 'add', 'muted']) {
      const calls = [];
      const listeners = {};
      const target = {
        play: () => calls.push('play'),
        playVideo: () => calls.push('play'),
        isMuted: () => false,
        getMuted: () => false,
        mute: () => calls.push('mute'),
        setMuted: value => calls.push(value ? 'mute' : 'unmute'),
        addEventListener: (name, fn) => { listeners[name] = fn; },
      };
      class Player {
        static READY = 'ready';
        static PLAYBACK_BLOCKED = 'blocked';
        static PLAYING = 'playing';
        static PLAY = 'play';
        constructor(frame, options) {
          if (options.events) {
            listeners.ready = () => options.events.onReady({ target });
            listeners.blocked = options.events.onAutoplayBlocked;
          }
          return target;
        }
      }
      const window = { YT: { Player, PlayerState: states }, Twitch: { Player } };
      const location = new URL('http://localhost/player.html');
      location.searchParams.set('src', platform === 'youtube'
        ? 'https://www.youtube.com/embed/' + videoId
        : 'https://player.twitch.tv/?channel=example');
      if (mode !== 'restore') location.searchParams.set('autoplay', '1');
      if (mode === 'muted') location.searchParams.set('muted', '1');
      runInNewContext(script, {
        window, location, URL, URLSearchParams, setInterval() {},
        document: {
          querySelector: () => ({ replaceChildren() {} }),
          createElement: () => ({}),
          head: { append(script) { script.onload?.(); } },
        },
      });
      window.onYouTubeIframeAPIReady?.();
      listeners.ready();
      assert.deepEqual(calls, mode === 'restore' ? [] : mode === 'muted' ? ['mute', 'play'] : ['play']);
      listeners.blocked();
      listeners.blocked();
      assert.deepEqual(calls, mode === 'restore' ? [] : mode === 'muted' ? ['mute', 'play'] : ['play', 'mute', 'play']);
    }
  });
}
