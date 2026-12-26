'use strict';
const fs = require('fs');
const file = 'D:\\RichLauncher_Base_130\\src\\renderer\\js\\layout\\shell.js';
let src = fs.readFileSync(file, 'utf8');

const marker = '// Offline mini audio player';
const idx = src.indexOf(marker);
if (idx === -1) {
  console.error('Не найден блок плеера в shell.js');
  process.exit(1);
}

const cleanHead = src.slice(0, idx);
const newPlayer = `// Offline mini audio player (CSP-safe via FileReader + Web Audio / DataURL)
  const accountBtn = document.getElementById('account-button');
  if (accountBtn && accountBtn.parentElement && !document.getElementById('rl-mini-player')) {
    const audio = new Audio();
    audio.volume = Number(localStorage.getItem('rl_player_vol') ?? 0.45);
    let playlist = [];
    let trackIndex = 0;
    let pausedByGame = false;

    function readFileAsDataUrl(fileObj) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Ошибка чтения файла'));
        reader.readAsDataURL(fileObj);
      });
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
          name: f.name.replace(/\\.[^/.]+$/, ''),
          file: f,
          dataUrl: null,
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
      onclick: async () => {
        if (!playlist.length) { fileInput.click(); return; }
        if (audio.paused) {
          try {
            await audio.play();
            playBtn.textContent = '⏸';
          } catch (err) {
            trackLabel.textContent = 'Ошибка аудио';
            trackLabel.title = String(err?.message || err);
          }
        } else {
          audio.pause();
          playBtn.textContent = '▶';
        }
      },
    }, '▶');

    async function playTrack(idx) {
      if (!playlist.length) return;
      trackIndex = (idx + playlist.length) % playlist.length;
      const item = playlist[trackIndex];
      trackLabel.textContent = 'Загрузка…';
      try {
        if (!item.dataUrl) {
          item.dataUrl = await readFileAsDataUrl(item.file);
        }
        audio.src = item.dataUrl;
        trackLabel.textContent = item.name;
        trackLabel.title = item.name;
        await audio.play();
        playBtn.textContent = '⏸';
      } catch (err) {
        playBtn.textContent = '▶';
        trackLabel.textContent = 'Не удалось сыграть';
        trackLabel.title = String(err?.message || 'Формат не поддерживается');
      }
    }

    audio.addEventListener('ended', () => { playTrack(trackIndex + 1); });

    // Автопауза музыки, когда запускается Minecraft, и возврат при выходе
    store.subscribe(['launching', 'gameRunning'], () => {
      const { launching, gameRunning } = store.get();
      if ((launching || gameRunning) && !audio.paused) {
        pausedByGame = true;
        audio.pause();
        playBtn.textContent = '▶';
      } else if (!launching && !gameRunning && pausedByGame) {
        pausedByGame = false;
        audio.play().then(() => { playBtn.textContent = '⏸'; }).catch(() => {});
      }
    });

    const prevBtn = h('button', { type: 'button', class: 'icon-button', title: 'Предыдущий трек', style: { width: '24px', height: '24px', padding: '0', fontSize: '11px' }, onclick: () => playTrack(trackIndex - 1) }, '⏮');
    const nextBtn = h('button', { type: 'button', class: 'icon-button', title: 'Следующий трек', style: { width: '24px', height: '24px', padding: '0', fontSize: '11px' }, onclick: () => playTrack(trackIndex + 1) }, '⏭');
    const openBtn = h('button', { type: 'button', class: 'icon-button', title: 'Выбрать аудиофайлы с диска', style: { width: '26px', height: '26px', padding: '0' }, onclick: () => fileInput.click() }, icon('folder'));
    const volInput = h('input', {
      type: 'range', min: '0', max: '1', step: '0.05', value: String(audio.volume),
      title: 'Громкость плеера',
      style: { width: '54px', accentColor: 'var(--accent, #7de6b8)', cursor: 'pointer' },
      oninput: (e) => { audio.volume = Number(e.target.value); localStorage.setItem('rl_player_vol', String(audio.volume)); },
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
`;

fs.writeFileSync(file, cleanHead + newPlayer, 'utf8');
console.log('[OK] Музыкальный плеер в shell.js исправлен (CSP-safe + автопауза при входе в игру)!');