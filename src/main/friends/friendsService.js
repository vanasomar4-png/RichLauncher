'use strict';

const path = require('node:path');
const { app } = require('electron');
const { broadcast } = require('../core/broadcast');
const { CHANNELS } = require('../../shared/channels');
const { readJsonFile, writeJsonFileAtomic } = require('../core/jsonFile');
const { SerialQueue } = require('../core/serialQueue');
const { getAppPaths } = require('../core/paths');
const { createLogger } = require('../core/logger');
const { getSettings } = require('../settings/settingsService');
const { loadAccountStore } = require('../accounts/accountStore');
const { listLocalModsWithHashes } = require('./modSyncService');

const NAME_PATTERN = /^[A-Za-z0-9_]{3,16}$/;
const ADDRESS_PATTERN = /^[A-Za-z0-9.-]{1,253}(:\d{1,5})?$/;
const POLL_MS = 20_000;
const FIRST_POLL_MS = 2_000;
const REQUEST_TIMEOUT_MS = 25_000;
const MAX_FRIENDS = 100;

const log = createLogger('friends');
/** The list is read, changed and written back: two updates at once would lose one of them. */
const writeQueue = new SerialQueue();

/** lower-case nickname -> { online, address } as last reported by the friends server. */
let statuses = {};
let connection = { state: 'unconfigured', message: '' };
/** Server the player is on right now (when started through "join a friend"): friends can follow. */
let playingAddress = null;
let refreshing = null;
let timer = null;

function friendsFile() {
  return path.join(getAppPaths().root, 'friends.json');
}

async function readFriends() {
  const data = await readJsonFile(friendsFile(), null);
  const list = Array.isArray(data?.friends) ? data.friends : [];
  return list.filter((friend) => NAME_PATTERN.test(String(friend?.name))).map((friend) => ({ name: friend.name }));
}

function writeFriends(friends) {
  return writeJsonFileAtomic(friendsFile(), { friends });
}

async function selfName() {
  const store = await loadAccountStore();
  return store.accounts.find((account) => account.id === store.selectedId)?.username ?? null;
}

async function callServer(settings, pathName, { method = 'GET', body } = {}) {
  const headers = { 'content-type': 'application/json' };
  if (settings.friendsServerKey) {
    headers['x-friends-key'] = settings.friendsServerKey;
  }
  const response = await fetch(`${((settings.friendsServerUrl || 'https://richlauncher-friends-server.onrender.com') || 'https://richlauncher-friends-server.onrender.com')}${pathName}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (response.status === 401) {
    throw new Error('РЎРµСЂРІРµСЂ РґСЂСѓР·РµР№ РЅРµ РїСЂРёРЅСЏР» РєР»СЋС‡. РџСЂРѕРІРµСЂСЊС‚Рµ РєР»СЋС‡ РІ РЅР°СЃС‚СЂРѕР№РєР°С… РґСЂСѓР·РµР№.');
  }
  if (!response.ok) {
    throw new Error(`РЎРµСЂРІРµСЂ РґСЂСѓР·РµР№ РѕС‚РІРµС‚РёР» РѕС€РёР±РєРѕР№ ${response.status}.`);
  }
  return response.json();
}

function describeError(error) {
  if (error?.name === 'TimeoutError') {
    return 'РЎРµСЂРІРµСЂ РґСЂСѓР·РµР№ РЅРµ РѕС‚РІРµС‡Р°РµС‚.';
  }
  if (error instanceof TypeError) {
    return 'РќРµ СѓРґР°Р»РѕСЃСЊ СЃРІСЏР·Р°С‚СЊСЃСЏ СЃ СЃРµСЂРІРµСЂРѕРј РґСЂСѓР·РµР№. РџСЂРѕРІРµСЂСЊС‚Рµ Р°РґСЂРµСЃ Рё РёРЅС‚РµСЂРЅРµС‚.';
  }
  return error.message;
}

function buildSnapshot(friends, settings, me) {
  const list = friends
    .map((friend) => {
      const status = statuses[friend.name.toLowerCase()];
      return { name: friend.name, online: Boolean(status?.online), address: status?.online ? (status.address ?? null) : null };
    })
    .sort((a, b) => Number(b.online) - Number(a.online) || a.name.localeCompare(b.name));
  return {
    connection,
    me,
    serverUrl: ((settings.friendsServerUrl || 'https://richlauncher-friends-server.onrender.com') || 'https://richlauncher-friends-server.onrender.com'),
    hasKey: Boolean(settings.friendsServerKey),
    showOnline: settings.friendsShowOnline,
    onlineCount: list.filter((friend) => friend.online).length,
    friends: list,
  };
}

/** Sends our own heartbeat, asks who of the friends is online and tells every open window. */
function refresh() {
  if (refreshing) {
    return refreshing;
  }
  refreshing = (async () => {
    const settings = await getSettings();
    const friends = await readFriends();
    const me = await selfName();
    if (!((settings.friendsServerUrl || 'https://richlauncher-friends-server.onrender.com') || 'https://richlauncher-friends-server.onrender.com')) {
      statuses = {};
      connection = { state: 'unconfigured', message: '' };
    } else {
      try {
        if (me && settings.friendsShowOnline) {
          const myMods = await listLocalModsWithHashes(settings).catch(() => []);
          await callServer(settings, '/v1/heartbeat', { method: 'POST', body: { name: me, address: playingAddress, versionId: settings.selectedVersionId, mods: myMods } });
        }
        statuses = {};
        if (friends.length > 0) {
          const data = await callServer(settings, `/v1/status?me=${encodeURIComponent(me || '')}&names=${encodeURIComponent(friends.map((friend) => friend.name).join(','))}`);
          for (const [name, status] of Object.entries(data.players ?? {})) {
            statuses[name.toLowerCase()] = { online: Boolean(status.online), address: typeof status.address === 'string' && ADDRESS_PATTERN.test(status.address) ? status.address : null, versionId: status.versionId ?? null, mods: Array.isArray(status.mods) ? status.mods : [], streak: status.streak ?? { count: 0, warning: false }, unread: Number(status.unread || 0) };
          }
        }
        connection = { state: 'ok', message: '' };
      } catch (error) {
        statuses = {};
        connection = { state: 'error', message: describeError(error) };
        log.warn(`РЎРµСЂРІРµСЂ РґСЂСѓР·РµР№: ${error.message}`);
      }
    }
    const snapshot = buildSnapshot(friends, settings, me);
    broadcast(CHANNELS.events.friendsUpdate, snapshot);
    return snapshot;
  })().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

function addFriend(rawName) {
  const name = String(rawName ?? '').trim();
  if (!NAME_PATTERN.test(name)) {
    throw new Error('РќРёРє: РѕС‚ 3 РґРѕ 16 СЃРёРјРІРѕР»РѕРІ, С‚РѕР»СЊРєРѕ Р»Р°С‚РёРЅРёС†Р°, С†РёС„СЂС‹ Рё В«_В».');
  }
  return writeQueue
    .run(async () => {
      const friends = await readFriends();
      if (friends.some((friend) => friend.name.toLowerCase() === name.toLowerCase())) {
        throw new Error(`${name} СѓР¶Рµ РІ СЃРїРёСЃРєРµ РґСЂСѓР·РµР№.`);
      }
      if (friends.length >= MAX_FRIENDS) {
        throw new Error('Р’ СЃРїРёСЃРєРµ РЅРµ РјРѕР¶РµС‚ Р±С‹С‚СЊ Р±РѕР»СЊС€Рµ 100 РґСЂСѓР·РµР№.');
      }
      if ((await selfName())?.toLowerCase() === name.toLowerCase()) {
        throw new Error('Р­С‚Рѕ РІР°С€ СЃРѕР±СЃС‚РІРµРЅРЅС‹Р№ РЅРёРє.');
      }
      await writeFriends([...friends, { name }]);
    })
    .then(refresh);
}

function removeFriend(rawName) {
  const name = String(rawName ?? '');
  return writeQueue
    .run(async () => {
      const friends = await readFriends();
      await writeFriends(friends.filter((friend) => friend.name.toLowerCase() !== name.toLowerCase()));
    })
    .then(refresh);
}

/** Address a friend is playing on right now, from the last status update. */
function getFriendMeta(rawName) {
  return statuses[String(rawName ?? '').toLowerCase()] ?? null;
}
async function getChatHistory(peer) {
  const settings = await getSettings();
  const me = await selfName();
  if (!me) throw new Error('Сначала выберите аккаунт в шапке лаунчера.');
  return callServer(settings, `/v1/chat/history?me=${encodeURIComponent(me)}&peer=${encodeURIComponent(peer)}`);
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

async function sendCallSignal(to, type, data = null) {
  const settings = await getSettings();
  const me = await selfName();
  if (!me) throw new Error('Сначала выберите аккаунт.');
  return callServer(settings, '/v1/call/signal', {
    method: 'POST',
    body: { from: me, to, type, data },
  });
}

async function pollCallSignals() {
  const settings = await getSettings();
  const me = await selfName();
  if (!me) return { signals: [] };
  return callServer(settings, `/v1/call/poll?me=${encodeURIComponent(me)}`);
}

function getJoinAddress(rawName) {
  const status = statuses[String(rawName ?? '').toLowerCase()];
  if (!status?.online) {
    throw new Error('Р”СЂСѓРі СЃРµР№С‡Р°СЃ РЅРµ РІ СЃРµС‚Рё.');
  }
  if (!status.address) {
    throw new Error('Р”СЂСѓРі РЅРµ РїРѕРґРµР»РёР»СЃСЏ Р°РґСЂРµСЃРѕРј СЃРµСЂРІРµСЂР°: Р·Р°Р№С‚Рё Рє РЅРµРјСѓ РЅРµР»СЊР·СЏ.');
  }
  return status.address;
}

/** Called by the game service: friends see which server the player is on, and the heartbeat carries it. */
function setPlayingAddress(address) {
  playingAddress = address ?? null;
  refresh().catch(() => {});
}

function startFriendsService() {
  if (timer) {
    return;
  }
  setTimeout(() => refresh().catch(() => {}), FIRST_POLL_MS);
  timer = setInterval(() => refresh().catch(() => {}), POLL_MS);
  timer.unref?.();
  // Best effort: the server also forgets a launcher that stopped sending heartbeats after a minute.
  app.on('before-quit', async () => {
    try {
      const settings = await getSettings();
      const me = await selfName();
      if (((settings.friendsServerUrl || 'https://richlauncher-friends-server.onrender.com') || 'https://richlauncher-friends-server.onrender.com') && me && settings.friendsShowOnline) {
        await callServer(settings, '/v1/offline', { method: 'POST', body: { name: me } });
      }
    } catch {
      // Nothing to do: the server's timeout covers it.
    }
  });
}


function onGameExit() {
  if (typeof worldRelay !== 'undefined') { worldRelay.stopHosting?.(); worldRelay.stopJoinTunnel?.(); }
  if (typeof myWorld !== 'undefined') { myWorld = { active: false, message: '' }; }
  refresh?.().catch(() => {});
}

module.exports = { startFriendsService, refresh, addFriend, removeFriend, getJoinAddress, getFriendMeta, getChatHistory, sendChatMessage, sendCallSignal, pollCallSignals, setPlayingAddress, onGameExit };

