'use strict';
const fs = require('fs');
const path = require('path');

const root = 'D:\\RichLauncher_Base_130';

function backupFile(fullPath) {
  if (fs.existsSync(fullPath)) {
    const raw = fs.readFileSync(fullPath, 'utf8');
    fs.writeFileSync(fullPath + '.bak_patch14', raw, 'utf8');
  }
}

function writeFile(relPath, content) {
  const full = path.join(root, relPath);
  backupFile(full);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf8');
  console.log('[OK] Записан:', relPath);
}

// 1. UPDATE SERVER (increase body limit to 3MB for photos & custom stickers)
{
  const srvPath = path.join(root, 'src/server/friends-server.js');
  if (!fs.existsSync(srvPath)) {
    throw new Error('Файл не найден: ' + srvPath);
  }
  backupFile(srvPath);
  let srv = fs.readFileSync(srvPath, 'utf8');
  srv = srv.replace('if (size > 65_536)', 'if (size > 3_145_728)');
  srv = srv.replace(
    "const kind = ['text', 'sticker', 'gif'].includes(body.kind) ? body.kind : 'text';",
    "const kind = ['text', 'sticker', 'custom_sticker', 'gif', 'image'].includes(body.kind) ? body.kind : 'text';"
  );
  srv = srv.replace(
    "const content = String(body.content || '').trim().slice(0, 1000);",
    "const maxLen = (kind === 'image' || kind === 'custom_sticker') ? 1_500_000 : 1500;\n    const content = String(body.content || '').trim().slice(0, maxLen);"
  );
  fs.writeFileSync(srvPath, srv, 'utf8');
  console.log('[OK] Обновлён: src/server/friends-server.js');
}

// 2. INCREASE RENDER TIMEOUT IN friendsService.js (from 8s to 25s)
{
  const fsPath = path.join(root, 'src/main/friends/friendsService.js');
  if (!fs.existsSync(fsPath)) {
    throw new Error('Файл не найден: ' + fsPath);
  }
  backupFile(fsPath);
  let fsrc = fs.readFileSync(fsPath, 'utf8');
  fsrc = fsrc.replace('const REQUEST_TIMEOUT_MS = 8_000;', 'const REQUEST_TIMEOUT_MS = 25_000;');
  fs.writeFileSync(fsPath, fsrc, 'utf8');
  console.log('[OK] Увеличен таймаут Render в friendsService.js до 25 сек');
}

// 3. ADD GIF SEARCH & IMAGE/STICKER PICKER IN CHANNELS, PRELOAD & IPC
{
  const chPath = path.join(root, 'src/shared/channels.js');
  if (!fs.existsSync(chPath)) {
    throw new Error('Файл не найден: ' + chPath);
  }
  backupFile(chPath);
  let ch = fs.readFileSync(chPath, 'utf8');
  if (!ch.includes('searchGifs')) {
    ch = ch.replace(
      "chatSend: 'friends:chat-send',",
      "chatSend: 'friends:chat-send',\r\n    searchGifs: 'friends:search-gifs',\r\n    pickMedia: 'friends:pick-media',"
    );
    fs.writeFileSync(chPath, ch, 'utf8');
    console.log('[OK] Обновлён: src/shared/channels.js');
  }

  const prPath = path.join(root, 'src/preload/preload.js');
  if (!fs.existsSync(prPath)) {
    throw new Error('Файл не найден: ' + prPath);
  }
  backupFile(prPath);
  let pr = fs.readFileSync(prPath, 'utf8');
  if (!pr.includes('searchGifs')) {
    pr = pr.replace(
      "chatSend: (peer, kind, content) => invoke(CHANNELS.friends.chatSend, peer, kind, content),",
      "chatSend: (peer, kind, content) => invoke(CHANNELS.friends.chatSend, peer, kind, content),\r\n    searchGifs: (query) => invoke(CHANNELS.friends.searchGifs, query),\r\n    pickMedia: (mode) => invoke(CHANNELS.friends.pickMedia, mode),"
    );
    fs.writeFileSync(prPath, pr, 'utf8');
    console.log('[OK] Обновлён: src/preload/preload.js');
  }
}

writeFile('src/main/ipc/friendsIpc.js', `'use strict';

const fsp = require('node:fs/promises');
const { BrowserWindow, dialog, nativeImage } = require('electron');
const { CHANNELS } = require('../../shared/channels');
const friendsService = require('../friends/friendsService');
const gameService = require('../minecraft/gameService');
const settingsService = require('../settings/settingsService');
const { syncModsWithFriend } = require('../friends/modSyncService');

async function searchTenorGifs(query) {
  const q = String(query || '').trim();
  const endpoint = q
    ? \`https://g.tenor.com/v1/search?q=\${encodeURIComponent(q)}&key=LIVDSRZULELA&limit=18&media_filter=minimal\`
    : \`https://g.tenor.com/v1/trending?key=LIVDSRZULELA&limit=18&media_filter=minimal\`;

  const res = await fetch(endpoint, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) return [];
  const data = await res.json();
  const results = Array.isArray(data?.results) ? data.results : [];

  const items = [];
  for (const item of results) {
    const media = item?.media?.[0];
    const gifUrl = media?.tinygif?.url || media?.nanogif?.url || media?.gif?.url;
    if (!gifUrl) continue;
    items.push({ id: item.id, title: item.content_description || 'GIF', url: gifUrl });
  }

  // Fetch tiny previews in main process as data URLs so Electron CSP never blocks them
  const withThumbs = await Promise.all(
    items.slice(0, 12).map(async (g) => {
      try {
        const imgRes = await fetch(g.url, { signal: AbortSignal.timeout(5000) });
        if (!imgRes.ok) return null;
        const buf = Buffer.from(await imgRes.arrayBuffer());
        return { ...g, previewUrl: \`data:image/gif;base64,\${buf.toString('base64')}\` };
      } catch {
        return null;
      }
    })
  );
  return withThumbs.filter(Boolean);
}

async function pickAndCompressMedia(win, mode) {
  const result = await dialog.showOpenDialog(win, {
    title: mode === 'sticker' ? 'Выберите картинку для стикера' : 'Выберите фото для отправки',
    properties: ['openFile'],
    filters: [{ name: 'Изображения', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }],
  });
  if (result.canceled || !result.filePaths[0]) return null;

  const filePath = result.filePaths[0];
  if (filePath.toLowerCase().endsWith('.gif')) {
    const raw = await fsp.readFile(filePath);
    if (raw.length > 1_200_000) {
      throw new Error('GIF слишком тяжёлый (максимум 1.2 МБ).');
    }
    return \`data:image/gif;base64,\${raw.toString('base64')}\`;
  }

  let img = nativeImage.createFromPath(filePath);
  if (img.isEmpty()) throw new Error('Не удалось прочитать изображение.');

  const size = img.getSize();
  const maxDim = mode === 'sticker' ? 220 : 720;
  if (size.width > maxDim || size.height > maxDim) {
    img = size.width >= size.height
      ? img.resize({ width: maxDim })
      : img.resize({ height: maxDim });
  }

  if (mode === 'sticker') {
    return \`data:image/png;base64,\${img.toPNG().toString('base64')}\`;
  }
  return \`data:image/jpeg;base64,\${img.toJPEG(82).toString('base64')}\`;
}

function registerFriendsHandlers(handle) {
  handle(CHANNELS.friends.get, () => friendsService.refresh());
  handle(CHANNELS.friends.add, (_event, name) => friendsService.addFriend(name));
  handle(CHANNELS.friends.remove, (_event, name) => friendsService.removeFriend(name));
  handle(CHANNELS.friends.chatHistory, (_event, peer) => friendsService.getChatHistory(peer));
  handle(CHANNELS.friends.chatSend, (_event, peer, kind, content) => friendsService.sendChatMessage(peer, kind, content));
  handle(CHANNELS.friends.searchGifs, (_event, query) => searchTenorGifs(query));
  handle(CHANNELS.friends.pickMedia, (event, mode) => pickAndCompressMedia(BrowserWindow.fromWebContents(event.sender), mode));

  handle(CHANNELS.friends.join, async (_event, name) => {
    const joinAddress = friendsService.getJoinAddress(name);
    const meta = friendsService.getFriendMeta(name);
    const settings = await settingsService.getSettings();
    let syncInfo = { downloaded: 0, disabled: 0 };
    if (meta?.mods?.length > 0) {
      syncInfo = await syncModsWithFriend(settings, meta.mods);
    }
    await gameService.play(null, { joinAddress });
    return syncInfo;
  });
}

module.exports = { registerFriendsHandlers };
`);

// 4. REWRITE friendChatModal.js (TikTok-style large emoji stickers + custom stickers + live GIF search + photo upload)
writeFile('src/renderer/js/components/friendChatModal.js', `import { api } from '../services/api.js';
import { h } from '../core/dom.js';
import { openModal } from './modal.js';
import { toast } from './toast.js';
import { errorMessage } from '../core/format.js';

const TT_STICKERS = [
  '😂', '🤣', '😭', '💀', '🔥', '❤️', '🥰', '😎',
  '🤯', '🥳', '😱', '🤬', '🤡', '👻', '👾', '🤖',
  '💎', '⚔️', '🛡️', '🧨', '🏹', '👑', '🏆', '🎮',
  '👍', '👎', '🤝', '🙏', '💪', '👀', '🫡', '🫶',
  '😴', '🥶', '🥵', '🤢', '😈', '😇', '🥺', '😤',
];

const CUSTOM_STICKERS_KEY = 'richlauncher.customStickers.v1';

function loadCustomStickers() {
  try {
    const raw = localStorage.getItem(CUSTOM_STICKERS_KEY);
    const arr = JSON.parse(raw || '[]');
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function saveCustomStickers(list) {
  try {
    localStorage.setItem(CUSTOM_STICKERS_KEY, JSON.stringify(list.slice(0, 24)));
  } catch {}
}

const timeFmt = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' });

export function openFriendChatModal(friendName, onStreakUpdated) {
  let pollTimer = null;
  let activeDrawer = null; // null | 'stickers' | 'gifs'
  let messages = [];
  let streak = { count: 0, warning: false };
  let serverNotUpdatedWarned = false;

  const streakBadge = h('span', {
    class: 'badge',
    style: { background: 'rgba(255, 120, 50, 0.18)', color: '#ff9d5c', border: '1px solid rgba(255,120,50,0.4)' },
  }, '🔥 Огонёк: 0 дн.');

  const feed = h('div', {
    style: {
      flex: '1',
      minHeight: '280px',
      maxHeight: '380px',
      overflowY: 'auto',
      display: 'flex',
      flexDirection: 'column',
      gap: '8px',
      padding: '10px',
      background: 'rgba(0,0,0,0.22)',
      borderRadius: '12px',
    },
  });

  const drawer = h('div', {
    hidden: true,
    style: {
      display: 'flex',
      flexDirection: 'column',
      gap: '8px',
      padding: '10px',
      background: 'rgba(255,255,255,0.04)',
      borderRadius: '12px',
      maxHeight: '220px',
      overflowY: 'auto',
    },
  });

  const input = h('input', {
    class: 'input',
    type: 'text',
    placeholder: \`Написать \${friendName}…\`,
    style: { flex: '1' },
    onkeydown: (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        sendText();
      }
    },
  });

  function renderStreak() {
    if (streak.count > 0) {
      streakBadge.textContent = streak.warning
        ? \`🔥 \${streak.count} дн. ⏳ (напишите сегодня!)\`
        : \`🔥 Огонёк: \${streak.count} дн.\`;
      streakBadge.style.opacity = '1';
    } else {
      streakBadge.textContent = '🔥 Огонёк: 0 дн. (напишите друг другу!)';
      streakBadge.style.opacity = '0.75';
    }
  }

  function renderFeed() {
    const stick = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 60;
    if (messages.length === 0) {
      feed.replaceChildren(
        h('div', { style: { margin: 'auto', opacity: '0.65', textAlign: 'center', fontSize: '13px' } },
          \`Сообщений пока нет. Отправьте стикер, фото или напишите \${friendName}, чтобы разжечь огонёк 🔥!\`
        )
      );
      return;
    }
    feed.replaceChildren(
      ...messages.map((m) => {
        const isMine = m.from.toLowerCase() !== friendName.toLowerCase();
        let bodyNode;
        if (m.kind === 'sticker') {
          bodyNode = h('div', { style: { fontSize: '52px', lineHeight: '1.1', padding: '2px 4px', userSelect: 'none' } }, m.content);
        } else if (m.kind === 'custom_sticker') {
          bodyNode = h('img', {
            src: m.content,
            alt: 'Стикер',
            style: { width: '120px', height: '120px', objectFit: 'contain', borderRadius: '12px', display: 'block' },
          });
        } else if (m.kind === 'gif' || m.kind === 'image') {
          bodyNode = h('img', {
            src: m.content,
            alt: m.kind === 'gif' ? 'GIF' : 'Фото',
            style: { maxWidth: '230px', maxHeight: '180px', borderRadius: '12px', display: 'block', objectFit: 'cover' },
          });
        } else {
          bodyNode = h(
            'div',
            {
              style: {
                padding: '8px 12px',
                borderRadius: '12px',
                background: isMine ? 'var(--accent, #7de6b8)' : 'rgba(255,255,255,0.09)',
                color: isMine ? '#0d1714' : 'inherit',
                fontWeight: isMine ? '500' : '400',
                fontSize: '13px',
                wordBreak: 'break-word',
              },
            },
            m.content,
          );
        }
        return h(
          'div',
          {
            style: {
              alignSelf: isMine ? 'flex-end' : 'flex-start',
              maxWidth: '78%',
              display: 'flex',
              flexDirection: 'column',
              alignItems: isMine ? 'flex-end' : 'flex-start',
              gap: '2px',
            },
          },
          bodyNode,
          h('span', { style: { fontSize: '10px', opacity: '0.55' } }, timeFmt.format(new Date(m.ts))),
        );
      })
    );
    if (stick) feed.scrollTop = feed.scrollHeight;
  }

  async function createCustomSticker() {
    try {
      const dataUrl = await api.friends.pickMedia('sticker');
      if (!dataUrl) return;
      const list = loadCustomStickers();
      list.unshift(dataUrl);
      saveCustomStickers(list);
      toast('Стикер создан и добавлен в «Мои стикеры»!', 'success');
      renderStickersDrawer();
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  }

  function renderStickersDrawer() {
    const custom = loadCustomStickers();
    const headerRow = h(
      'div',
      { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
      h('span', { style: { fontSize: '12px', fontWeight: '600', opacity: '0.8' } }, 'Стикеры'),
      h('button', { class: 'btn btn--primary btn--compact', type: 'button', onclick: createCustomSticker }, '+ Создать свой стикер'),
    );
    const customGrid = custom.length > 0
      ? h(
          'div',
          { style: { display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: '6px' } },
          ...custom.map((dataUrl, idx) =>
            h(
              'button',
              {
                type: 'button',
                class: 'btn btn--ghost',
                style: { padding: '4px', height: '54px', position: 'relative' },
                title: 'Отправить свой стикер (ПКМ — удалить)',
                onclick: () => sendPayload('custom_sticker', dataUrl),
                oncontextmenu: (e) => {
                  e.preventDefault();
                  const next = loadCustomStickers().filter((_, i) => i !== idx);
                  saveCustomStickers(next);
                  renderStickersDrawer();
                },
              },
              h('img', { src: dataUrl, style: { width: '100%', height: '100%', objectFit: 'contain', borderRadius: '6px' } }),
            )
          ),
        )
      : null;
    const emojiGrid = h(
      'div',
      { style: { display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)', gap: '4px' } },
      ...TT_STICKERS.map((emoji) =>
        h(
          'button',
          {
            type: 'button',
            class: 'btn btn--ghost',
            style: { fontSize: '26px', padding: '4px', height: '42px', justifyContent: 'center' },
            onclick: () => sendPayload('sticker', emoji),
          },
          emoji,
        )
      ),
    );
    drawer.replaceChildren(...[headerRow, customGrid, emojiGrid].filter(Boolean));
  }

  async function renderGifsDrawer(query = '') {
    const searchInput = h('input', {
      class: 'input',
      type: 'text',
      value: query,
      placeholder: 'Поиск GIF (например: minecraft, gg, cat, dance)…',
      style: { flex: '1', height: '32px', fontSize: '12px' },
      onkeydown: (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          loadGifs(searchInput.value);
        }
      },
    });
    const searchBtn = h('button', { class: 'btn btn--secondary btn--compact', type: 'button', onclick: () => loadGifs(searchInput.value) }, 'Найти');
    const gifGrid = h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '6px' } },
      h('div', { style: { gridColumn: '1 / -1', opacity: '0.7', fontSize: '12px', textAlign: 'center', padding: '12px' } }, 'Загружаю GIF…')
    );
    drawer.replaceChildren(h('div', { style: { display: 'flex', gap: '6px' } }, searchInput, searchBtn), gifGrid);

    async function loadGifs(q) {
      gifGrid.replaceChildren(h('div', { style: { gridColumn: '1 / -1', opacity: '0.7', fontSize: '12px', textAlign: 'center', padding: '12px' } }, 'Ищу гифки…'));
      try {
        const items = await api.friends.searchGifs(q);
        if (!items || items.length === 0) {
          gifGrid.replaceChildren(h('div', { style: { gridColumn: '1 / -1', opacity: '0.7', fontSize: '12px', textAlign: 'center', padding: '12px' } }, 'Ничего не найдено. Попробуйте другой запрос.'));
          return;
        }
        gifGrid.replaceChildren(
          ...items.map((g) =>
            h(
              'button',
              {
                type: 'button',
                class: 'btn btn--ghost',
                style: { padding: '2px', height: '72px', overflow: 'hidden', borderRadius: '8px' },
                title: g.title,
                onclick: () => sendPayload('gif', g.previewUrl || g.url),
              },
              h('img', { src: g.previewUrl || g.url, alt: g.title, style: { width: '100%', height: '100%', objectFit: 'cover', borderRadius: '6px' } }),
            )
          )
        );
      } catch {
        gifGrid.replaceChildren(h('div', { style: { gridColumn: '1 / -1', opacity: '0.7', fontSize: '12px', textAlign: 'center', padding: '12px' } }, 'Не удалось загрузить GIF.'));
      }
    }
    loadGifs(query);
  }

  function toggleDrawer(type) {
    if (activeDrawer === type) {
      activeDrawer = null;
      drawer.hidden = true;
      return;
    }
    activeDrawer = type;
    drawer.hidden = false;
    if (type === 'stickers') {
      renderStickersDrawer();
    } else if (type === 'gifs') {
      renderGifsDrawer();
    }
  }

  async function sendPhoto() {
    try {
      const dataUrl = await api.friends.pickMedia('photo');
      if (!dataUrl) return;
      await sendPayload('image', dataUrl);
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  }

  async function sendPayload(kind, content) {
    try {
      const res = await api.friends.chatSend(friendName, kind, content);
      if (res?.message) messages.push(res.message);
      if (res?.streak) {
        streak = res.streak;
        onStreakUpdated?.(streak);
      }
      activeDrawer = null;
      drawer.hidden = true;
      renderStreak();
      renderFeed();
      feed.scrollTop = feed.scrollHeight;
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  }

  function sendText() {
    const val = input.value.trim();
    if (!val) return;
    input.value = '';
    sendPayload('text', val);
  }

  async function loadHistory() {
    try {
      const res = await api.friends.chatHistory(friendName);
      messages = res?.messages || [];
      if (res?.streak) streak = res.streak;
      renderStreak();
      renderFeed();
    } catch (e) {
      if (!serverNotUpdatedWarned && String(e?.message || '').includes('404')) {
        serverNotUpdatedWarned = true;
        feed.replaceChildren(
          h('div', { style: { margin: 'auto', textAlign: 'center', fontSize: '13px', color: '#ffd479', padding: '12px' } },
            'Сервер друзей на Render ещё не обновлён (ошибка 404). Загрузите обновлённый файл src/server/friends-server.js на ваш Render, чтобы включить чат и огоньки!'
          )
        );
      }
    }
  }

  const content = h(
    'div',
    { style: { display: 'flex', flexDirection: 'column', gap: '10px', minHeight: '380px' } },
    h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } }, streakBadge),
    feed,
    drawer,
    h(
      'div',
      { style: { display: 'flex', gap: '6px', alignItems: 'center' } },
      h('button', { class: 'btn btn--secondary btn--compact', type: 'button', title: 'Стикеры и создание своих', onclick: () => toggleDrawer('stickers') }, '😊 Стикеры'),
      h('button', { class: 'btn btn--secondary btn--compact', type: 'button', title: 'Поиск GIF', onclick: () => toggleDrawer('gifs') }, 'GIF'),
      h('button', { class: 'btn btn--secondary btn--compact', type: 'button', title: 'Отправить фото или скриншот', onclick: sendPhoto }, '📎 Фото'),
      input,
      h('button', { class: 'btn btn--primary btn--compact', type: 'button', onclick: sendText }, 'Отправить'),
    ),
  );

  const modal = openModal({
    title: \`Чат с \${friendName}\`,
    content,
    wide: true,
    onClose: () => {
      if (pollTimer) clearInterval(pollTimer);
    },
  });

  loadHistory();
  pollTimer = setInterval(loadHistory, 3500);
  return modal;
}
`);

console.log('\nГотово! Обновлены стикеры, живой поиск GIF, отправка фото и создание своих стикеров.');