'use strict';
const fs = require('fs');
const path = require('path');

const root = 'D:\\RichLauncher_Base_130';

function backupIfExists(fullPath, tag) {
  if (fs.existsSync(fullPath)) {
    const raw = fs.readFileSync(fullPath, 'utf8');
    fs.writeFileSync(`${fullPath}.${tag}`, raw, 'utf8');
  }
}

// 1. Удаляем модалку чата
const chatModal = path.join(root, 'src/renderer/js/components/friendChatModal.js');
if (fs.existsSync(chatModal)) {
  backupIfExists(chatModal, 'bak_remove_chat');
  fs.unlinkSync(chatModal);
  console.log('[OK] Удалён: friendChatModal.js');
}

// 2. Возвращаем чистый friendsPage.js (с автосинхронизацией модов при нажатии «Зайти», но без чата и огоньков)
const friendsPagePath = path.join(root, 'src/renderer/js/pages/friendsPage.js');
backupIfExists(friendsPagePath, 'bak_remove_chat');
fs.writeFileSync(friendsPagePath, `import { api } from '../services/api.js';
import { h, icon, itemIcon } from '../core/dom.js';
import { steveHeadImage } from '../core/assets.js';
import { errorMessage } from '../core/format.js';
import { store } from '../state/appStore.js';
import { saveSettings } from '../state/actions.js';
import { toast } from '../components/toast.js';
import { createToggle } from '../components/controls.js';

const AUTHOR_URL = 'https://youtube.com';

export function createFriendsPage() {
  let snapshot = null;

  const nameInput = h('input', {
    class: 'input',
    type: 'text',
    maxlength: '16',
    placeholder: 'Ник друга в Minecraft',
    autocomplete: 'off',
    spellcheck: 'false',
    'aria-label': 'Ник друга',
    onkeydown: (event) => {
      if (event.key === 'Enter') addFriend();
    },
  });
  const urlInput = h('input', { class: 'input', type: 'text', placeholder: 'http://адрес:8787', spellcheck: 'false', 'aria-label': 'Адрес сервера друзей' });
  const keyInput = h('input', { class: 'input', type: 'password', placeholder: 'Ключ сервера (если задан)', autocomplete: 'off', 'aria-label': 'Ключ сервера друзей' });
  const showOnlineToggle = createToggle({ label: 'Показывать меня в сети', checked: true, onChange: () => {} });
  const clearKeyButton = h('button', { class: 'btn btn--ghost btn--compact', type: 'button', onclick: () => saveServer({ friendsServerKey: '' }) }, 'Убрать ключ');

  const summary = h('div', { class: 'friends-summary' });
  const notice = h('div', { class: 'mods-notice', hidden: true, role: 'note' });
  const list = h('div', { class: 'build-list' });
  const serverStatus = h('div', { class: 'friends-server__status' });

  const addCard = h(
    'div',
    { class: 'friends-card surface' },
    h('h2', { class: 'friends-card__title' }, 'Добавить друга'),
    h('p', { class: 'friends-card__text' }, 'Введите ник в Minecraft: друг появится в списке, а когда зайдёт в лаунчер, рядом загорится зелёная точка.'),
    h('div', { class: 'friends-card__row' }, nameInput, h('button', { class: 'btn btn--primary btn--compact', type: 'button', onclick: addFriend }, 'Добавить')),
  );

  const credit = h(
    'button',
    { class: 'friends-credit', type: 'button', onclick: () => api.app.openExternal(AUTHOR_URL).catch((error) => toast(errorMessage(error), 'error')) },
    'Лаунчер — проект канала «Нейро Рич»',
  );

  const element = h(
    'section',
    { class: 'page page--friends', 'aria-label': 'Друзья' },
    h(
      'header',
      { class: 'page-header' },
      h('div', null, h('h1', { class: 'page-title' }, 'Друзья'), h('p', { class: 'page-subtitle' }, 'Смотрите, кто из друзей в сети, и заходите к ним на сервер одним нажатием.')),
      summary,
    ),
    h('div', { class: 'friends-layout' }, h('div', { class: 'friends-main' }, notice, list), h('aside', { class: 'friends-side' }, addCard, credit)),
  );

  function fillSettings() {
    if (!snapshot) return;
    urlInput.value = snapshot.serverUrl || '';
    keyInput.value = snapshot.serverKey || '';
    showOnlineToggle.querySelector('input').checked = Boolean(snapshot.showOnline);
  }

  async function saveServer(override) {
    try {
      await saveSettings(override ?? {
        friendsServerUrl: urlInput.value,
        friendsServerKey: keyInput.value,
        friendsShowOnline: showOnlineToggle.querySelector('input').checked,
      });
      render(await api.friends.get());
      fillSettings();
    } catch (error) {
      toast(errorMessage(error), 'error');
    }
  }

  async function addFriend() {
    const name = nameInput.value.trim();
    if (!name) return;
    try {
      render(await api.friends.add(name));
      nameInput.value = '';
    } catch (error) {
      toast(errorMessage(error), 'error');
    }
  }

  async function removeFriend(name) {
    try {
      render(await api.friends.remove(name));
    } catch (error) {
      toast(errorMessage(error), 'error');
    }
  }

  async function joinFriend(name) {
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
  }

  function createRow(friend) {
    const canJoin = friend.online && Boolean(friend.address);
    const modsCount = Array.isArray(friend.mods) ? friend.mods.length : 0;
    const status = friend.online
      ? (friend.address ? \`Играет на \${friend.address}\${modsCount ? \` · модов: \${modsCount}\` : ''}\` : 'В сети')
      : 'Не в сети';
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
  }

  function renderServerStatus() {
    const state = snapshot?.connection.state ?? 'unconfigured';
    const text = state === 'ok' ? 'Подключено' : state === 'error' ? snapshot.connection.message : 'Сервер не настроен';
    serverStatus.replaceChildren(h('span', { class: \`presence-dot presence-dot--\${state}\` }), h('span', null, text));
  }

  function render(next) {
    if (next) snapshot = next;
    if (!snapshot) return;
    summary.replaceChildren(
      h('span', { class: 'badge' }, \`В сети: \${snapshot.onlineCount}\`),
      h('span', { class: 'badge badge--muted' }, \`Всего друзей: \${snapshot.friends.length}\`),
    );
    renderServerStatus();

    if (snapshot.connection.state === 'error') {
      notice.textContent = snapshot.connection.message;
      notice.hidden = false;
    } else {
      notice.hidden = true;
    }

    if (snapshot.friends.length === 0) {
      list.replaceChildren(h('div', { class: 'empty-state' }, itemIcon('friends'), h('p', null, 'Пока никого. Добавьте друга по нику в Minecraft.')));
    } else {
      const online = snapshot.friends.filter((friend) => friend.online);
      const offline = snapshot.friends.filter((friend) => !friend.online);
      list.replaceChildren(
        ...(online.length ? [h('div', { class: 'friends-group friends-group--online' }, \`В сети — \${online.length}\`), ...online.map(createRow)] : []),
        ...(offline.length ? [h('div', { class: 'friends-group' }, \`Не в сети — \${offline.length}\`), ...offline.map(createRow)] : []),
      );
    }
    if (!element.contains(document.activeElement) || document.activeElement === document.body) {
      fillSettings();
    }
  }

  api.events.onFriendsUpdate(render);
  store.subscribe(['selectedAccountId'], () => api.friends.get().then(render).catch(() => {}));

  return {
    element,
    onShow: () => {
      api.friends.get().then((next) => {
        render(next);
        fillSettings();
      }).catch((error) => toast(errorMessage(error), 'error'));
    },
  };
}
`, 'utf8');
console.log('[OK] Очищен: friendsPage.js');

// 3. Возвращаем чистый friendsIpc.js (без чата/гифок/фото)
const friendsIpcPath = path.join(root, 'src/main/ipc/friendsIpc.js');
backupIfExists(friendsIpcPath, 'bak_remove_chat');
fs.writeFileSync(friendsIpcPath, `'use strict';

const { CHANNELS } = require('../../shared/channels');
const friendsService = require('../friends/friendsService');
const gameService = require('../minecraft/gameService');
const settingsService = require('../settings/settingsService');
const { syncModsWithFriend } = require('../friends/modSyncService');

/** Handlers for the friends panel: list, add, remove and "join a friend" with auto mod sync. */
function registerFriendsHandlers(handle) {
  handle(CHANNELS.friends.get, () => friendsService.refresh());
  handle(CHANNELS.friends.add, (_event, name) => friendsService.addFriend(name));
  handle(CHANNELS.friends.remove, (_event, name) => friendsService.removeFriend(name));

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
`, 'utf8');
console.log('[OK] Очищен: friendsIpc.js');

// 4. Чистим channels.js и preload.js от лишних каналов чата
for (const rel of ['src/shared/channels.js', 'src/preload/preload.js']) {
  const full = path.join(root, rel);
  backupIfExists(full, 'bak_remove_chat');
  let s = fs.readFileSync(full, 'utf8');
  s = s.replace(/\r?\n\s*chatHistory:[^\r\n]+/g, '');
  s = s.replace(/\r?\n\s*chatSend:[^\r\n]+/g, '');
  s = s.replace(/\r?\n\s*searchGifs:[^\r\n]+/g, '');
  s = s.replace(/\r?\n\s*pickMedia:[^\r\n]+/g, '');
  fs.writeFileSync(full, s, 'utf8');
  console.log('[OK] Очищен:', rel);
}

console.log('\nГотово! Чат полностью удалён, автосинхронизация модов сохранена.');