import { api } from '../services/api.js';
import { h, icon, itemIcon } from '../core/dom.js';
import { assetUrl, steveHeadImage } from '../core/assets.js';
import { store } from '../state/appStore.js';
import { attachTooltip } from '../components/tooltip.js';

/** Sidebar entries: route name, icon, label. */
const NAV_ITEMS = [
  { route: 'home', icon: 'grass-block', label: 'Главная' },
  { route: 'builds', icon: 'crafting-table', label: 'Сборки' },
  { route: 'mods', icon: 'chest', label: 'Моды и ресурсы' },
  { route: 'friends', icon: 'friends', label: 'Друзья' },
  { route: 'skin', icon: 'player-head', label: 'Скин' },
  { route: 'java', icon: 'lava-bucket', label: 'Java' },
  { route: 'settings', icon: 'compass', label: 'Настройки' },
];

export const ROUTE_TITLES = Object.fromEntries(NAV_ITEMS.map((item) => [item.route, item.label]));

/**
 * Builds the app frame (sidebar, top bar) inside the existing #app-shell element.
 * Returns { setRoute(name) } which the router calls on every navigation.
 */
export function createShell({ onNavigate, onOpenAccounts }) {
  const sidebarNav = document.getElementById('sidebar-nav');
  const indicator = h('span', { class: 'sidebar__indicator', 'aria-hidden': 'true' });
  const buttons = NAV_ITEMS.map((item) =>
    h(
      'button',
      {
        class: 'nav-button',
        type: 'button',
        'data-tooltip': item.label,
        'aria-label': item.label,
        'data-route': item.route,
        onclick: () => onNavigate(item.route),
      },
      itemIcon(item.icon),
    ),
  );
  sidebarNav.replaceChildren(indicator, ...buttons);
  buttons.forEach(attachTooltip);

  const titleElement = document.getElementById('topbar-title');
  const accountName = document.getElementById('account-name');
  const accountAvatar = document.getElementById('account-avatar');
  document.getElementById('account-button').addEventListener('click', onOpenAccounts);
  document.getElementById('window-minimize').addEventListener('click', () => api.app.minimizeWindow());
  document.getElementById('window-close').addEventListener('click', () => api.app.closeWindow());

  function setRoute(name) {
    const index = NAV_ITEMS.findIndex((item) => item.route === name);
    buttons.forEach((button, position) => {
      button.setAttribute('aria-current', position === index ? 'page' : 'false');
    });
    indicator.style.transform = `translateY(${index * 64}px)`;
    titleElement.textContent = ROUTE_TITLES[name] ?? '';
  }

  function renderAccount() {
    const { accounts, selectedAccountId } = store.get();
    const selected = accounts.find((account) => account.id === selectedAccountId);
    accountName.textContent = selected ? selected.username : 'Войти';
    const offline = selected?.type === 'offline';
    accountAvatar.classList.toggle('account-chip__avatar--empty', !selected);
    accountAvatar.classList.toggle('account-chip__avatar--head', offline);
    if (!selected) {
      accountAvatar.replaceChildren(icon('user'));
    } else if (offline) {
      accountAvatar.replaceChildren(steveHeadImage('account-chip__head'));
    } else {
      accountAvatar.textContent = selected.username.charAt(0).toUpperCase();
    }
  }

  store.subscribe(['accounts', 'selectedAccountId'], renderAccount);
  renderAccount();

  const logo = document.getElementById('brand-logo');
  logo.src = assetUrl('branding/richlauncher-mark.png');
  document.getElementById('brand-wordmark').src = assetUrl('branding/wordmark-transparent.png');

    // Offline mini audio player (Web Audio API — bypasses media-src CSP completely)
  const accountBtn = document.getElementById('account-button');
  if (accountBtn && accountBtn.parentElement && !document.getElementById('rl-mini-player')) {
    let audioCtx = null;
    let gainNode = null;
    let sourceNode = null;
    let currentBuffer = null;
    let playlist = [];
    let trackIndex = 0;
    let isPlaying = false;
    let startedAt = 0;
    let pausedOffset = 0;
    let pausedByGame = false;
    let volume = Number(localStorage.getItem('rl_player_vol') ?? 0.45);

    function ensureAudioContext() {
      if (!audioCtx) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        audioCtx = new Ctx();
        gainNode = audioCtx.createGain();
        gainNode.gain.value = volume;
        gainNode.connect(audioCtx.destination);
      }
      if (audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
      }
    }

    function stopSource() {
      if (sourceNode) {
        sourceNode.onended = null;
        try { sourceNode.stop(); } catch {}
        try { sourceNode.disconnect(); } catch {}
        sourceNode = null;
      }
    }

    function startFromOffset(offsetSec) {
      if (!currentBuffer) return;
      ensureAudioContext();
      stopSource();

      const srcNode = audioCtx.createBufferSource();
      srcNode.buffer = currentBuffer;
      srcNode.connect(gainNode);

      const safeOffset = Math.max(0, Math.min(offsetSec, Math.max(0, currentBuffer.duration - 0.05)));
      startedAt = audioCtx.currentTime - safeOffset;
      isPlaying = true;
      playBtn.textContent = '⏸';

      srcNode.onended = () => {
        if (isPlaying && sourceNode === srcNode) {
          isPlaying = false;
          pausedOffset = 0;
          playTrack(trackIndex + 1);
        }
      };

      sourceNode = srcNode;
      srcNode.start(0, safeOffset);
    }

    function pausePlayback() {
      if (!isPlaying) return;
      isPlaying = false;
      if (audioCtx && currentBuffer) {
        pausedOffset = Math.max(0, audioCtx.currentTime - startedAt);
      }
      stopSource();
      playBtn.textContent = '▶';
    }

    const fileInput = h('input', {
      type: 'file',
      accept: 'audio/*,.mp3,.ogg,.wav,.flac,.m4a',
      multiple: true,
      style: { display: 'none' },
      onchange: async (e) => {
        const files = Array.from(e.target.files || []);
        if (!files.length) return;
        playlist = files.map((f) => ({
          name: f.name.replace(/\.[^/.]+$/, ''),
          file: f,
          buffer: null,
        }));
        trackIndex = 0;
        await playTrack(0);
      },
    });

    const trackLabel = h('span', {
      style: { maxWidth: '140px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: '12px', opacity: '0.88', cursor: 'pointer' },
      title: 'Нажмите, чтобы выбрать треки с ПК (MP3, OGG, WAV)',
      onclick: () => fileInput.click(),
    }, 'Музыка (офлайн)');

    const playBtn = h('button', {
      type: 'button',
      class: 'icon-button',
      title: 'Играть / Пауза',
      style: { width: '26px', height: '26px', padding: '0', fontSize: '12px' },
      onclick: () => {
        if (!playlist.length) { fileInput.click(); return; }
        if (isPlaying) {
          pausePlayback();
        } else if (currentBuffer) {
          startFromOffset(pausedOffset);
        } else {
          playTrack(trackIndex);
        }
      },
    }, '▶');

    async function playTrack(idx) {
      if (!playlist.length) return;
      pausePlayback();
      pausedOffset = 0;
      currentBuffer = null;
      trackIndex = (idx + playlist.length) % playlist.length;
      const item = playlist[trackIndex];
      trackLabel.textContent = 'Декодирую…';
      try {
        ensureAudioContext();
        if (!item.buffer) {
          const arrayBuf = await item.file.arrayBuffer();
          item.buffer = await audioCtx.decodeAudioData(arrayBuf);
        }
        currentBuffer = item.buffer;
        trackLabel.textContent = item.name;
        trackLabel.title = item.name;
        startFromOffset(0);
      } catch (err) {
        playBtn.textContent = '▶';
        trackLabel.textContent = 'Ошибка формата';
        trackLabel.title = String(err?.message || 'Не удалось декодировать аудиофайл');
      }
    }

    store.subscribe(['launching', 'gameRunning'], () => {
      const { launching, gameRunning } = store.get();
      if ((launching || gameRunning) && isPlaying) {
        pausedByGame = true;
        pausePlayback();
      } else if (!launching && !gameRunning && pausedByGame) {
        pausedByGame = false;
        if (currentBuffer) startFromOffset(pausedOffset);
      }
    });

    const prevBtn = h('button', { type: 'button', class: 'icon-button', title: 'Предыдущий трек', style: { width: '24px', height: '24px', padding: '0', fontSize: '11px' }, onclick: () => playTrack(trackIndex - 1) }, '⏮');
    const nextBtn = h('button', { type: 'button', class: 'icon-button', title: 'Следующий трек', style: { width: '24px', height: '24px', padding: '0', fontSize: '11px' }, onclick: () => playTrack(trackIndex + 1) }, '⏭');
    const openBtn = h('button', { type: 'button', class: 'icon-button', title: 'Выбрать аудиофайлы с диска', style: { width: '26px', height: '26px', padding: '0' }, onclick: () => fileInput.click() }, icon('folder'));
    const volInput = h('input', {
      type: 'range', min: '0', max: '1', step: '0.05', value: String(volume),
      title: 'Громкость плеера',
      style: { width: '54px', accentColor: 'var(--accent, #7de6b8)', cursor: 'pointer' },
      oninput: (e) => {
        volume = Number(e.target.value);
        if (gainNode) gainNode.gain.value = volume;
        localStorage.setItem('rl_player_vol', String(volume));
      },
    });

    const playerBox = h('div', {
      id: 'rl-mini-player',
      style: {
        display: 'flex', alignItems: 'center', gap: '4px', marginLeft: 'auto', marginRight: '10px',
        padding: '4px 10px', borderRadius: '999px', background: 'rgba(255,255,255,0.06)',
        border: '1px solid rgba(255,255,255,0.08)', WebkitAppRegion: 'no-drag',
      },
    }, fileInput, openBtn, prevBtn, playBtn, nextBtn, trackLabel, volInput);

    accountBtn.parentElement.insertBefore(playerBox, accountBtn);
  }
  return { setRoute };
}
