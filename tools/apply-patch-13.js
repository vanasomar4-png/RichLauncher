'use strict';
const fs = require('fs');
const path = require('path');

const root = 'D:\\RichLauncher_Base_130';

function backupAndWrite(relPath, transform) {
  const full = path.join(root, relPath);
  if (!fs.existsSync(full)) {
    throw new Error('Файл не найден перед изменением: ' + full);
  }
  const src = fs.readFileSync(full, 'utf8');
  fs.writeFileSync(full + '.bak_patch13', src, 'utf8');
  const next = transform(src);
  if (typeof next !== 'string') {
    throw new Error('Трансформация вернула не строку для: ' + relPath);
  }
  if (next === src) {
    console.warn('[WARN] Не найдено место для замены в:', relPath);
  }
  fs.writeFileSync(full, next, 'utf8');
  console.log('[OK] Обновлён:', relPath);
}

function writeNew(relPath, content) {
  const full = path.join(root, relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf8');
  console.log('[OK] Создан:', relPath);
}

// 1. UPDATE SERVER (src/server/friends-server.js)
backupAndWrite('src/server/friends-server.js', () => `'use strict';
// Friends server for RichLauncher: online status, mod sync metadata, chat + TikTok-style streaks + TCP world relay.
const http = require('node:http');
const net = require('node:net');
const crypto = require('node:crypto');

const PORT = Number(process.env.PORT) || 8787;
const RELAY_PORT = Number(process.env.RELAY_PORT) || 8788;
const KEY = process.env.FRIENDS_KEY || '';
const ONLINE_TTL_MS = 60_000;
const JOIN_TIMEOUT_MS = 10_000;
const NAME_PATTERN = /^[A-Za-z0-9_]{3,16}$/;
const ADDRESS_PATTERN = /^[A-Za-z0-9.-]{1,253}(:\\d{1,5})?$/;
const DAY_MS = 24 * 60 * 60 * 1000;

/** lower-case name -> { name, address, versionId, mods, seen } */
const players = new Map();
/** lower-case name -> { socket, version } */
const hosts = new Map();
/** id -> { guest, rest, timer } */
const pending = new Map();
/** pairKey ("alice|bob") -> { messages: [], streak: { count, lastDayByUser: {}, updatedAt } } */
const chats = new Map();

const keyOk = (value) => !KEY || value === KEY;

function pairKey(a, b) {
  return [String(a).toLowerCase(), String(b).toLowerCase()].sort().join('|');
}

function dayStamp(ts = Date.now()) {
  return Math.floor(ts / DAY_MS);
}

function getOrCreateChat(a, b) {
  const key = pairKey(a, b);
  let chat = chats.get(key);
  if (!chat) {
    chat = {
      messages: [],
      streak: { count: 0, lastDayByUser: {}, updatedAt: 0 },
    };
    chats.set(key, chat);
  }
  // Expire streak if > 48 hours passed since last mutual activity
  if (chat.streak.count > 0 && Date.now() - chat.streak.updatedAt > 2 * DAY_MS) {
    chat.streak.count = 0;
  }
  return chat;
}

function recordStreakActivity(chat, senderLower) {
  const today = dayStamp();
  const prevDay = chat.streak.lastDayByUser[senderLower] ?? -999;
  chat.streak.lastDayByUser[senderLower] = today;

  const users = Object.keys(chat.streak.lastDayByUser);
  if (users.length >= 2) {
    const days = users.map((u) => chat.streak.lastDayByUser[u]);
    const bothActiveToday = days.every((d) => d === today);
    const lastIncrementDay = chat.streak.updatedAt ? dayStamp(chat.streak.updatedAt) : -999;
    if (bothActiveToday && lastIncrementDay < today) {
      chat.streak.count = (lastIncrementDay === today - 1 || chat.streak.count === 0) ? chat.streak.count + 1 : 1;
      chat.streak.updatedAt = Date.now();
    } else if (prevDay < today && chat.streak.count === 0) {
      chat.streak.updatedAt = Date.now();
    }
  }
}

function formatStreak(chat) {
  const count = chat?.streak?.count || 0;
  if (!count) return { count: 0, warning: false };
  const remainingMs = 2 * DAY_MS - (Date.now() - chat.streak.updatedAt);
  return {
    count,
    warning: remainingMs > 0 && remainingMs < 6 * 60 * 60 * 1000,
  };
}

function readBody(request) {
  return new Promise((resolve) => {
    let size = 0;
    const chunks = [];
    request.on('data', (chunk) => {
      size += chunk.length;
      if (size > 65_536) {
        request.destroy();
      } else {
        chunks.push(chunk);
      }
    });
    request.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
      } catch {
        resolve({});
      }
    });
    request.on('error', () => resolve({}));
  });
}

function send(response, status, body) {
  response.writeHead(status, { 'content-type': 'application/json' });
  response.end(JSON.stringify(body));
}

function isOnline(lower) {
  const entry = players.get(lower);
  return hosts.has(lower) || Boolean(entry && Date.now() - entry.seen < ONLINE_TTL_MS);
}

const httpServer = http.createServer(async (request, response) => {
  if (!keyOk(request.headers['x-friends-key'])) {
    return send(response, 401, { error: 'bad key' });
  }
  const url = new URL(request.url, 'http://localhost');

  if (url.pathname === '/v1/ping') {
    return send(response, 200, { ok: true, relayPort: RELAY_PORT });
  }

  if (url.pathname === '/v1/heartbeat' && request.method === 'POST') {
    const body = await readBody(request);
    if (!NAME_PATTERN.test(String(body.name))) {
      return send(response, 400, { error: 'bad name' });
    }
    const address = typeof body.address === 'string' && ADDRESS_PATTERN.test(body.address) ? body.address : null;
    const versionId = typeof body.versionId === 'string' ? body.versionId.slice(0, 64) : null;
    const mods = Array.isArray(body.mods)
      ? body.mods
          .filter((m) => m && typeof m.fileName === 'string' && /^[a-f0-9]{40}$/i.test(String(m.sha1 || '')))
          .slice(0, 300)
          .map((m) => ({ fileName: m.fileName.slice(0, 140), sha1: String(m.sha1).toLowerCase() }))
      : [];
    players.set(body.name.toLowerCase(), { name: body.name, address, versionId, mods, seen: Date.now() });
    return send(response, 200, { ok: true });
  }

  if (url.pathname === '/v1/offline' && request.method === 'POST') {
    const body = await readBody(request);
    players.delete(String(body.name).toLowerCase());
    return send(response, 200, { ok: true });
  }

  if (url.pathname === '/v1/status') {
    const me = String(url.searchParams.get('me') || '');
    const names = (url.searchParams.get('names') || '').split(',').filter((name) => NAME_PATTERN.test(name)).slice(0, 100);
    const result = {};
    for (const name of names) {
      const lower = name.toLowerCase();
      const entry = players.get(lower);
      const host = hosts.get(lower);
      const chat = NAME_PATTERN.test(me) ? chats.get(pairKey(me, name)) : null;
      const unread = chat && NAME_PATTERN.test(me)
        ? chat.messages.filter((m) => m.to.toLowerCase() === me.toLowerCase() && !m.read).length
        : 0;
      result[name] = {
        online: isOnline(lower),
        address: entry?.address ?? null,
        versionId: entry?.versionId ?? host?.version ?? null,
        mods: entry?.mods ?? [],
        hosting: Boolean(host),
        worldVersion: host?.version ?? null,
        streak: formatStreak(chat),
        unread,
      };
    }
    return send(response, 200, { players: result });
  }

  if (url.pathname === '/v1/chat/history' && request.method === 'GET') {
    const me = String(url.searchParams.get('me') || '');
    const peer = String(url.searchParams.get('peer') || '');
    if (!NAME_PATTERN.test(me) || !NAME_PATTERN.test(peer)) {
      return send(response, 400, { error: 'bad name' });
    }
    const chat = getOrCreateChat(me, peer);
    for (const m of chat.messages) {
      if (m.to.toLowerCase() === me.toLowerCase()) m.read = true;
    }
    return send(response, 200, {
      messages: chat.messages.slice(-100),
      streak: formatStreak(chat),
    });
  }

  if (url.pathname === '/v1/chat/send' && request.method === 'POST') {
    const body = await readBody(request);
    const from = String(body.from || '').trim();
    const to = String(body.to || '').trim();
    const kind = ['text', 'sticker', 'gif'].includes(body.kind) ? body.kind : 'text';
    const content = String(body.content || '').trim().slice(0, 1000);
    if (!NAME_PATTERN.test(from) || !NAME_PATTERN.test(to) || !content) {
      return send(response, 400, { error: 'invalid message' });
    }
    if (kind === 'gif' && !/^https:\/\/[a-z0-9.-]+/i.test(content)) {
      return send(response, 400, { error: 'invalid gif url' });
    }
    const chat = getOrCreateChat(from, to);
    const msg = {
      id: crypto.randomBytes(6).toString('hex'),
      from,
      to,
      kind,
      content,
      ts: Date.now(),
      read: false,
    };
    chat.messages.push(msg);
    if (chat.messages.length > 200) chat.messages.shift();
    recordStreakActivity(chat, from.toLowerCase());
    return send(response, 200, {
      ok: true,
      message: msg,
      streak: formatStreak(chat),
    });
  }

  return send(response, 404, { error: 'not found' });
});

// ---------- Relay ----------
function reply(socket, message) {
  socket.write(\`\${JSON.stringify(message)}\\n\`);
}

function handleFirstLine(socket, message, rest) {
  if (!message || !keyOk(message.key)) {
    reply(socket, { t: 'error', message: 'Неверный ключ сервера друзей.' });
    return socket.end();
  }
  if (message.t === 'host') {
    if (!NAME_PATTERN.test(String(message.name))) {
      reply(socket, { t: 'error', message: 'Недопустимый ник.' });
      return socket.end();
    }
    const lower = message.name.toLowerCase();
    hosts.get(lower)?.socket.destroy();
    const version = typeof message.version === 'string' ? message.version.slice(0, 64) : null;
    hosts.set(lower, { socket, version });
    socket.setKeepAlive(true, 20_000);
    socket.on('close', () => {
      if (hosts.get(lower)?.socket === socket) hosts.delete(lower);
    });
    reply(socket, { t: 'ok' });
    return socket.resume();
  }
  if (message.t === 'join') {
    const host = hosts.get(String(message.target).toLowerCase());
    if (!host) {
      reply(socket, { t: 'error', message: 'Друг больше не раздаёт мир.' });
      return socket.end();
    }
    const id = crypto.randomBytes(8).toString('hex');
    const entry = { guest: socket, rest, timer: null };
    entry.timer = setTimeout(() => {
      pending.delete(id);
      socket.destroy();
    }, JOIN_TIMEOUT_MS);
    pending.set(id, entry);
    socket.on('close', () => {
      clearTimeout(entry.timer);
      pending.delete(id);
    });
    return reply(host.socket, { t: 'incoming', id });
  }
  if (message.t === 'accept') {
    const entry = pending.get(String(message.id));
    if (!entry) return socket.destroy();
    pending.delete(message.id);
    clearTimeout(entry.timer);
    const { guest } = entry;
    if (entry.rest.length > 0) socket.write(entry.rest);
    if (rest.length > 0) guest.write(rest);
    guest.pipe(socket);
    socket.pipe(guest);
    const closeBoth = () => {
      guest.destroy();
      socket.destroy();
    };
    guest.on('close', closeBoth);
    socket.on('close', closeBoth);
    guest.resume();
    return socket.resume();
  }
  return socket.destroy();
}

const relayServer = net.createServer((socket) => {
  socket.setNoDelay(true);
  socket.on('error', () => {});
  let buffer = Buffer.alloc(0);
  const timer = setTimeout(() => socket.destroy(), 10_000);
  const onData = (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    const end = buffer.indexOf(0x0a);
    if (end < 0) {
      if (buffer.length > 4096) socket.destroy();
      return;
    }
    clearTimeout(timer);
    socket.removeListener('data', onData);
    socket.pause();
    let message = null;
    try {
      message = JSON.parse(buffer.subarray(0, end).toString('utf8'));
    } catch {
      return socket.destroy();
    }
    handleFirstLine(socket, message, buffer.subarray(end + 1));
  };
  socket.on('data', onData);
  socket.on('close', () => clearTimeout(timer));
});

httpServer.listen(PORT, () => console.log(\`[friends] HTTP :\${PORT}  relay :\${RELAY_PORT}  key \${KEY ? 'on' : 'OFF'}\`));
relayServer.listen(RELAY_PORT);
`);

// 2. CREATE MOD SYNC SERVICE (src/main/friends/modSyncService.js)
writeNew('src/main/friends/modSyncService.js', `'use strict';
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { createGameLayout } = require('../minecraft/gameLayout');
const { resolveInstanceName } = require('../builds/buildsService');
const { createLogger } = require('../core/logger');
const log = createLogger('modSync');

function sha1File(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha1');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

async function getModsDir(settings) {
  if (!settings?.selectedVersionId) return null;
  const instanceName = await resolveInstanceName(settings);
  const instanceDir = createGameLayout(settings.gameDirectory).instanceDirectory(instanceName);
  return path.join(instanceDir, 'mods');
}

async function listLocalModsWithHashes(settings) {
  const modsDir = await getModsDir(settings);
  if (!modsDir || !fs.existsSync(modsDir)) return [];
  const entries = await fsp.readdir(modsDir, { withFileTypes: true });
  const result = [];
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.jar')) continue;
    try {
      const sha1 = await sha1File(path.join(modsDir, entry.name));
      result.push({ fileName: entry.name, sha1 });
    } catch {}
  }
  return result;
}

async function downloadModBySha1(sha1, targetDir, fallbackName) {
  const metaRes = await fetch(\`https://api.modrinth.com/v2/version_file/\${sha1}?algorithm=sha1\`, {
    headers: { 'User-Agent': 'RichLauncher/1.6' },
  });
  if (!metaRes.ok) return false;
  const versionData = await metaRes.json();
  const fileObj = (versionData.files || []).find((f) => f.hashes?.sha1 === sha1) || versionData.files?.[0];
  if (!fileObj?.url) return false;
  const fileRes = await fetch(fileObj.url, { headers: { 'User-Agent': 'RichLauncher/1.6' } });
  if (!fileRes.ok) return false;
  const buf = Buffer.from(await fileRes.arrayBuffer());
  const destName = fileObj.filename || fallbackName;
  await fsp.writeFile(path.join(targetDir, destName), buf);
  return true;
}

/** Syncs active mods folder with host friend's mod list (downloads missing from Modrinth, disables extra). */
async function syncModsWithFriend(settings, friendMods) {
  if (!Array.isArray(friendMods) || friendMods.length === 0) return { downloaded: 0, disabled: 0 };
  const modsDir = await getModsDir(settings);
  if (!modsDir) return { downloaded: 0, disabled: 0 };
  await fsp.mkdir(modsDir, { recursive: true });
  const localMods = await listLocalModsWithHashes(settings);
  const localByHash = new Map(localMods.map((m) => [m.sha1, m]));
  const friendHashes = new Set(friendMods.map((m) => m.sha1));
  let disabled = 0;
  for (const local of localMods) {
    if (!friendHashes.has(local.sha1)) {
      const src = path.join(modsDir, local.fileName);
      const dst = path.join(modsDir, \`\${local.fileName}.disabled\`);
      await fsp.rename(src, dst).catch(() => {});
      disabled++;
    }
  }
  let downloaded = 0;
  for (const fMod of friendMods) {
    if (!localByHash.has(fMod.sha1)) {
      // Re-enable if already disabled locally
      const disabledPath = path.join(modsDir, \`\${fMod.fileName}.disabled\`);
      if (fs.existsSync(disabledPath)) {
        await fsp.rename(disabledPath, path.join(modsDir, fMod.fileName)).catch(() => {});
        downloaded++;
        continue;
      }
      const ok = await downloadModBySha1(fMod.sha1, modsDir, fMod.fileName).catch(() => false);
      if (ok) downloaded++;
    }
  }
  if (downloaded > 0 || disabled > 0) {
    log.info(\`Синхронизация модов с другом: скачано \${downloaded}, временно отключено \${disabled}\`);
  }
  return { downloaded, disabled };
}

module.exports = { listLocalModsWithHashes, syncModsWithFriend };
`);

// 3. UPDATE CHANNELS & PRELOAD
backupAndWrite('src/shared/channels.js', (src) => {
  if (src.includes('chatHistory')) return src;
  return src.replace(
    "join: 'friends:join',\n  }),",
    "join: 'friends:join',\r\n    chatHistory: 'friends:chat-history',\r\n    chatSend: 'friends:chat-send',\r\n  }),"
  );
});

backupAndWrite('src/preload/preload.js', (src) => {
  if (src.includes('chatHistory')) return src;
  return src.replace(
    "join: (name) => invoke(CHANNELS.friends.join, name),\n  },",
    "join: (name) => invoke(CHANNELS.friends.join, name),\r\n    chatHistory: (peer) => invoke(CHANNELS.friends.chatHistory, peer),\r\n    chatSend: (peer, kind, content) => invoke(CHANNELS.friends.chatSend, peer, kind, content),\r\n  },"
  );
});

// 4. UPDATE FRIENDS SERVICE & IPC
backupAndWrite('src/main/friends/friendsService.js', (src) => {
  let out = src;
  if (!out.includes('modSyncService')) {
    out = out.replace(
      "const { loadAccountStore } = require('../accounts/accountStore');",
      "const { loadAccountStore } = require('../accounts/accountStore');\r\nconst { listLocalModsWithHashes } = require('./modSyncService');"
    );
  }
  out = out.replace(
    "await callServer(settings, '/v1/heartbeat', { method: 'POST', body: { name: me, address: playingAddress } });",
    "const myMods = await listLocalModsWithHashes(settings).catch(() => []);\r\n          await callServer(settings, '/v1/heartbeat', { method: 'POST', body: { name: me, address: playingAddress, versionId: settings.selectedVersionId, mods: myMods } });"
  );
  out = out.replace(
    "const data = await callServer(settings, `/v1/status?names=${encodeURIComponent(friends.map((friend) => friend.name).join(','))}`);",
    "const data = await callServer(settings, `/v1/status?me=${encodeURIComponent(me || '')}&names=${encodeURIComponent(friends.map((friend) => friend.name).join(','))}`);"
  );
  out = out.replace(
    "statuses[name.toLowerCase()] = { online: Boolean(status.online), address: typeof status.address === 'string' && ADDRESS_PATTERN.test(status.address) ? status.address : null };",
    "statuses[name.toLowerCase()] = { online: Boolean(status.online), address: typeof status.address === 'string' && ADDRESS_PATTERN.test(status.address) ? status.address : null, versionId: status.versionId ?? null, mods: Array.isArray(status.mods) ? status.mods : [], streak: status.streak ?? { count: 0, warning: false }, unread: Number(status.unread || 0) };"
  );
  if (out.includes('online: Boolean(status?.online), address: status?.address ?? null')) {
    out = out.replace(
      'online: Boolean(status?.online), address: status?.address ?? null',
      'online: Boolean(status?.online), address: status?.address ?? null, versionId: status?.versionId ?? null, mods: status?.mods ?? [], streak: status?.streak ?? { count: 0, warning: false }, unread: status?.unread ?? 0'
    );
  }
  if (!out.includes('getFriendMeta')) {
    out = out.replace(
      "function getJoinAddress(rawName) {",
      `function getFriendMeta(rawName) {
  return statuses[String(rawName ?? '').toLowerCase()] ?? null;
}
async function getChatHistory(peer) {
  const settings = await getSettings();
  const me = await selfName();
  if (!me) throw new Error('Сначала выберите аккаунт в шапке лаунчера.');
  return callServer(settings, \`/v1/chat/history?me=\${encodeURIComponent(me)}&peer=\${encodeURIComponent(peer)}\`);
}
async function sendChatMessage(peer, kind, content) {
  const settings = await getSettings();
  const me = await selfName();
  if (!me) throw new Error('Сначала выберите аккаунт в шапке лаунчера.');
  const res = await callServer(settings, '/v1/chat/send', {
    method: 'POST',
    body: { from: me, to: peer, kind, content },
  });
  refresh().catch(() => {});
  return res;
}
function getJoinAddress(rawName) {`
    );
    out = out.replace(
      "module.exports = { startFriendsService, refresh, addFriend, removeFriend, getJoinAddress, setPlayingAddress, onGameExit };",
      "module.exports = { startFriendsService, refresh, addFriend, removeFriend, getJoinAddress, getFriendMeta, getChatHistory, sendChatMessage, setPlayingAddress, onGameExit };"
    );
  }
  return out;
});

backupAndWrite('src/main/ipc/friendsIpc.js', () => `'use strict';
const { CHANNELS } = require('../../shared/channels');
const friendsService = require('../friends/friendsService');
const gameService = require('../minecraft/gameService');
const settingsService = require('../settings/settingsService');
const { syncModsWithFriend } = require('../friends/modSyncService');

/** Handlers for the friends panel: list, add, remove, chat + streaks and "join a friend" with auto mod sync. */
function registerFriendsHandlers(handle) {
  handle(CHANNELS.friends.get, () => friendsService.refresh());
  handle(CHANNELS.friends.add, (_event, name) => friendsService.addFriend(name));
  handle(CHANNELS.friends.remove, (_event, name) => friendsService.removeFriend(name));
  handle(CHANNELS.friends.chatHistory, (_event, peer) => friendsService.getChatHistory(peer));
  handle(CHANNELS.friends.chatSend, (_event, peer, kind, content) => friendsService.sendChatMessage(peer, kind, content));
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

// 5. CREATE CHAT MODAL WITH STICKERS, GIFS & STREAKS
writeNew('src/renderer/js/components/friendChatModal.js', `import { api } from '../services/api.js';
import { h } from '../core/dom.js';
import { openModal } from './modal.js';
import { toast } from './toast.js';
import { errorMessage } from '../core/format.js';

const STICKERS = [
  { id: 'creeper', label: 'Крипер', emoji: '🧨', bg: 'linear-gradient(135deg, #2d7a47, #163d24)' },
  { id: 'diamond', label: 'Алмаз!', emoji: '💎', bg: 'linear-gradient(135deg, #2b8cbe, #134463)' },
  { id: 'totem', label: 'Тотем спас', emoji: '🗿', bg: 'linear-gradient(135deg, #c28b29, #5e3f0b)' },
  { id: 'fire', label: 'Огонёк!', emoji: '🔥', bg: 'linear-gradient(135deg, #d9532f, #691b09)' },
  { id: 'sword', label: 'В бой!', emoji: '⚔️', bg: 'linear-gradient(135deg, #6b52ae, #2e1f57)' },
  { id: 'gg', label: 'GG WP', emoji: '👑', bg: 'linear-gradient(135deg, #2e9e7b, #124737)' },
  { id: 'heart', label: 'Респект', emoji: '❤️', bg: 'linear-gradient(135deg, #c93b5b, #5c1223)' },
  { id: 'sleep', label: 'Спать пора', emoji: '🛏️', bg: 'linear-gradient(135deg, #4b627a, #1f2b38)' },
];

const CURATED_GIFS = [
  { title: 'Minecraft Dance', url: 'https://media.giphy.com/media/v1.Y2lkPTc5MGI3NjExa2d3d3p0b2Z0b2Z0/3o7abKhOpu0NwenH3O/giphy.gif' },
  { title: 'Creeper Boom', url: 'https://media.giphy.com/media/v1.Y2lkPTc5MGI3NjExa2d3d3p0b2Z0b2Z0/l0HlBO7eyXzSZkJri/giphy.gif' },
  { title: 'Steve Vibes', url: 'https://media.giphy.com/media/v1.Y2lkPTc5MGI3NjExa2d3d3p0b2Z0b2Z0/26uf2YTgK5h7t4m6A/giphy.gif' },
  { title: 'GG Cat', url: 'https://media.giphy.com/media/v1.Y2lkPTc5MGI3NjExa2d3d3p0b2Z0b2Z0/JIX9t2j0ZTN9S/giphy.gif' },
  { title: 'Fire Streak', url: 'https://media.giphy.com/media/v1.Y2lkPTc5MGI3NjExa2d3d3p0b2Z0b2Z0/l378giAZgxPw3eO52/giphy.gif' },
  { title: 'Diamond Flex', url: 'https://media.giphy.com/media/v1.Y2lkPTc5MGI3NjExa2d3d3p0b2Z0b2Z0/26tPplGWjN0xLybiU/giphy.gif' },
];

const timeFmt = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' });

export function openFriendChatModal(friendName, onStreakUpdated) {
  let pollTimer = null;
  let activeDrawer = null; // null | 'stickers' | 'gifs'
  let messages = [];
  let streak = { count: 0, warning: false };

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
      display: 'grid',
      gridTemplateColumns: 'repeat(4, 1fr)',
      gap: '8px',
      padding: '10px',
      background: 'rgba(255,255,255,0.04)',
      borderRadius: '12px',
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
          \`Сообщений пока нет. Отправьте стикер или напишите \${friendName}, чтобы разжечь огонёк 🔥!\`
        )
      );
      return;
    }
    feed.replaceChildren(
      ...messages.map((m) => {
        const isMine = m.from.toLowerCase() !== friendName.toLowerCase();
        let bodyNode;
        if (m.kind === 'sticker') {
          const st = STICKERS.find((s) => s.id === m.content) || STICKERS[0];
          bodyNode = h(
            'div',
            {
              style: {
                background: st.bg,
                padding: '10px 14px',
                borderRadius: '14px',
                display: 'inline-flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '4px',
                boxShadow: '0 6px 18px rgba(0,0,0,0.35)',
              },
            },
            h('span', { style: { fontSize: '34px', lineHeight: '1.1' } }, st.emoji),
            h('span', { style: { fontSize: '11px', fontWeight: '700', color: '#fff' } }, st.label),
          );
        } else if (m.kind === 'gif') {
          bodyNode = h('img', {
            src: m.content,
            alt: 'GIF',
            style: { maxWidth: '190px', maxHeight: '140px', borderRadius: '12px', display: 'block' },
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

  function toggleDrawer(type) {
    if (activeDrawer === type) {
      activeDrawer = null;
      drawer.hidden = true;
      return;
    }
    activeDrawer = type;
    drawer.hidden = false;
    if (type === 'stickers') {
      drawer.style.gridTemplateColumns = 'repeat(4, 1fr)';
      drawer.replaceChildren(
        ...STICKERS.map((st) =>
          h(
            'button',
            {
              type: 'button',
              class: 'btn btn--ghost',
              style: { flexDirection: 'column', height: 'auto', padding: '8px', gap: '4px', background: st.bg, color: '#fff' },
              onclick: () => sendPayload('sticker', st.id),
            },
            h('span', { style: { fontSize: '24px' } }, st.emoji),
            h('span', { style: { fontSize: '11px' } }, st.label),
          )
        )
      );
    } else if (type === 'gifs') {
      drawer.style.gridTemplateColumns = 'repeat(3, 1fr)';
      drawer.replaceChildren(
        ...CURATED_GIFS.map((g) =>
          h(
            'button',
            {
              type: 'button',
              class: 'btn btn--ghost',
              style: { padding: '2px', height: '72px', overflow: 'hidden', borderRadius: '10px' },
              title: g.title,
              onclick: () => sendPayload('gif', g.url),
            },
            h('img', { src: g.url, alt: g.title, style: { width: '100%', height: '100%', objectFit: 'cover', borderRadius: '8px' } }),
          )
        )
      );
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
    } catch {}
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
      h('button', { class: 'btn btn--secondary btn--compact', type: 'button', title: 'Стикеры', onclick: () => toggleDrawer('stickers') }, '🎭 Стикеры'),
      h('button', { class: 'btn btn--secondary btn--compact', type: 'button', title: 'GIF', onclick: () => toggleDrawer('gifs') }, 'GIF'),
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

// 6. UPDATE FRIENDS PAGE UI (STREAK BADGE + CHAT BUTTON + MOD SYNC TOAST)
backupAndWrite('src/renderer/js/pages/friendsPage.js', (src) => {
  let out = src;
  if (!out.includes('friendChatModal')) {
    out = out.replace(
      "import { createToggle } from '../components/controls.js';",
      "import { createToggle } from '../components/controls.js';\r\nimport { openFriendChatModal } from '../components/friendChatModal.js';"
    );
  }

  const oldJoinFriend = `  async function joinFriend(name) {
    try {
      await api.friends.join(name);
      toast(\`Заходим к \${name}…\`, 'success');
    } catch (error) {
      toast(errorMessage(error), 'error', 6000);
    }
  }`;

  const newJoinFriend = `  async function joinFriend(name) {
    try {
      toast(\`Синхронизируем моды и заходим к \${name}…\`, 'info', 4000);
      const sync = await api.friends.join(name);
      if (sync && (sync.downloaded > 0 || sync.disabled > 0)) {
        toast(\`Моды синхронизированы (скачано: \${sync.downloaded}, отключено лишних: \${sync.disabled}). Запускаем игру!\`, 'success', 6000);
      } else {
        toast(\`Заходим к \${name}…\`, 'success');
      }
    } catch (error) {
      toast(errorMessage(error), 'error', 6000);
    }
  }`;

  if (out.includes(oldJoinFriend)) {
    out = out.replace(oldJoinFriend, newJoinFriend);
  }

  const oldCreateRow = `  function createRow(friend) {
    const canJoin = friend.online && Boolean(friend.address);
    const status = friend.online ? (friend.address ? \`Играет на \${friend.address}\` : 'В сети') : 'Не в сети';
    return h(
      'div',
      { class: \`list-row friend-card surface\${friend.online ? ' friend-card--online' : ''}\` },
      h('span', { class: 'friend-card__avatar' }, steveHeadImage('friend-card__head'), h('span', { class: \`presence-dot\${friend.online ? ' presence-dot--online' : ''}\`, title: friend.online ? 'В сети' : 'Не в сети' })),
      h('div', { class: 'friend-card__meta' }, h('div', { class: 'friend-card__name' }, friend.name), h('div', { class: 'friend-card__status' }, status)),
      h(
        'div',
        { class: 'friend-card__actions' },
        h(
          'button',
          {
            class: 'btn btn--primary btn--compact',
            type: 'button',
            disabled: !canJoin,
            title: canJoin ? \`Зайти на сервер, где играет \${friend.name}\` : friend.online ? 'Друг не поделился адресом сервера' : 'Друг не в сети',
            onclick: () => joinFriend(friend.name),
          },
          icon('play'),
          'Зайти',
        ),
        h('button', { class: 'icon-button', type: 'button', title: 'Убрать из друзей', 'aria-label': \`Убрать \${friend.name} из друзей\`, onclick: () => removeFriend(friend.name) }, icon('close')),
      ),
    );
  }`;

  const newCreateRow = `  function createRow(friend) {
    const canJoin = friend.online && Boolean(friend.address);
    const modsCount = Array.isArray(friend.mods) ? friend.mods.length : 0;
    const status = friend.online
      ? (friend.address ? \`Играет на \${friend.address}\${modsCount ? \` · модов: \${modsCount}\` : ''}\` : 'В сети')
      : 'Не в сети';
    const streakCount = friend.streak?.count || 0;
    const streakEl = streakCount > 0
      ? h('span', {
          class: 'badge',
          style: { marginLeft: '8px', background: 'rgba(255,120,50,0.18)', color: '#ff9d5c', fontSize: '11px' },
          title: 'Ежедневный огонёк общения',
        }, \`🔥 \${streakCount}\${friend.streak?.warning ? ' ⏳' : ''}\`)
      : null;
    const unreadEl = friend.unread > 0
      ? h('span', { class: 'badge', style: { marginLeft: '6px', fontSize: '11px' } }, \`+\${friend.unread}\`)
      : null;
    return h(
      'div',
      { class: \`list-row friend-card surface\${friend.online ? ' friend-card--online' : ''}\` },
      h('span', { class: 'friend-card__avatar' }, steveHeadImage('friend-card__head'), h('span', { class: \`presence-dot\${friend.online ? ' presence-dot--online' : ''}\`, title: friend.online ? 'В сети' : 'Не в сети' })),
      h(
        'div',
        { class: 'friend-card__meta' },
        h('div', { class: 'friend-card__name' }, friend.name, streakEl, unreadEl),
        h('div', { class: 'friend-card__status' }, status),
      ),
      h(
        'div',
        { class: 'friend-card__actions' },
        h(
          'button',
          {
            class: 'btn btn--secondary btn--compact',
            type: 'button',
            title: \`Открыть чат с \${friend.name}\`,
            onclick: () => openFriendChatModal(friend.name, () => api.friends.get().then(render).catch(() => {})),
          },
          'Чат',
        ),
        h(
          'button',
          {
            class: 'btn btn--primary btn--compact',
            type: 'button',
            disabled: !canJoin,
            title: canJoin ? \`Синхронизировать моды и зайти к \${friend.name}\` : friend.online ? 'Друг не поделился адресом сервера' : 'Друг не в сети',
            onclick: () => joinFriend(friend.name),
          },
          icon('play'),
          'Зайти',
        ),
        h('button', { class: 'icon-button', type: 'button', title: 'Убрать из друзей', 'aria-label': \`Убрать \${friend.name} из друзей\`, onclick: () => removeFriend(friend.name) }, icon('close')),
      ),
    );
  }`;

  if (out.includes(oldCreateRow)) {
    out = out.replace(oldCreateRow, newCreateRow);
  }

  return out;
});

console.log('\nГотово! Автосинхронизация модов и чат с огоньками/стикерами/GIF установлены.');