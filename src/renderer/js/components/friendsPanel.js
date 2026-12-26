import { api } from '../services/api.js';
import { h, itemIcon } from '../core/dom.js';
import { steveHeadImage } from '../core/assets.js';
import { errorMessage } from '../core/format.js';
import { store } from '../state/appStore.js';
import { saveSettings } from '../state/actions.js';
import { toast } from './toast.js';
import { createToggle } from './controls.js';

const AUTHOR_URL = 'https://www.youtube.com/@НейроРич';

/**
 * Friends: a pixel button at the bottom of the sidebar and the panel it opens.
 * The list lives in the launcher; who is online comes from the friends server (see server/friends-server.js).
 */
export function createFriendsPanel() {
  /** Last { connection, friends, serverUrl, ... } from the main process. */
  let snapshot = null;
  let settingsOpen = false;

  const countBadge = h('span', { class: 'friends-button__count', hidden: true });
  const button = h(
    'button',
    {
      class: 'friends-button',
      type: 'button',
      title: 'Друзья',
      'aria-label': 'Друзья',
      'aria-expanded': 'false',
      onclick: (event) => {
        event.stopPropagation();
        setOpen(panel.hidden);
      },
    },
    h('span', { class: 'friends-button__icon' }, itemIcon('friends'), countBadge),
    h('span', { class: 'friends-button__label' }, 'Друзья'),
  );

  const nameInput = h('input', {
    class: 'input friends-panel__input',
    type: 'text',
    maxlength: '16',
    placeholder: 'Ник друга',
    autocomplete: 'off',
    spellcheck: 'false',
    'aria-label': 'Ник друга',
    onkeydown: (event) => {
      if (event.key === 'Enter') {
        addFriend();
      }
    },
  });
  const notice = h('p', { class: 'friends-panel__notice', hidden: true });
  const list = h('div', { class: 'friends-list' });

  const urlInput = h('input', { class: 'input friends-panel__input', type: 'text', placeholder: 'http://адрес:8787', spellcheck: 'false', 'aria-label': 'Адрес сервера друзей' });
  const keyInput = h('input', { class: 'input friends-panel__input', type: 'password', placeholder: 'Ключ сервера (если задан)', autocomplete: 'off', 'aria-label': 'Ключ сервера друзей' });
  const showOnlineToggle = createToggle({ label: 'Показывать меня в сети', checked: true, onChange: () => {} });
  const clearKeyButton = h('button', { class: 'friends-pixel-button friends-pixel-button--ghost', type: 'button', onclick: () => saveServer({ friendsServerKey: '' }) }, 'Убрать ключ');
  const settingsBox = h(
    'div',
    { class: 'friends-settings', hidden: true },
    h('label', { class: 'friends-settings__label' }, 'Сервер друзей', urlInput),
    h('label', { class: 'friends-settings__label' }, 'Ключ', keyInput),
    h('div', { class: 'friends-settings__row' }, h('span', null, 'Показывать меня в сети'), showOnlineToggle),
    h(
      'div',
      { class: 'friends-settings__actions' },
      clearKeyButton,
      h('button', { class: 'friends-pixel-button', type: 'button', onclick: () => saveServer() }, 'Сохранить'),
    ),
  );
  const gearButton = h('button', { class: 'friends-icon-button', type: 'button', title: 'Настройки сервера друзей', 'aria-label': 'Настройки сервера друзей', onclick: () => setSettingsOpen(!settingsOpen) }, '⚙');

  const panel = h(
    'div',
    { class: 'friends-panel', role: 'dialog', 'aria-label': 'Друзья', hidden: true },
    h(
      'div',
      { class: 'friends-panel__head' },
      h('span', { class: 'friends-panel__title' }, 'Друзья'),
      h('div', { class: 'friends-panel__head-actions' }, gearButton, h('button', { class: 'friends-icon-button', type: 'button', 'aria-label': 'Закрыть', onclick: () => setOpen(false) }, '✕')),
    ),
    settingsBox,
    h('div', { class: 'friends-panel__add' }, nameInput, h('button', { class: 'friends-pixel-button', type: 'button', onclick: addFriend }, 'Добавить')),
    notice,
    list,
    h(
      'button',
      { class: 'friends-panel__credit', type: 'button', onclick: () => api.app.openExternal(AUTHOR_URL).catch((error) => toast(errorMessage(error), 'error')) },
      'Лаунчер — проект канала «Нейро Рич»',
    ),
  );

  function setOpen(open) {
    panel.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    button.classList.toggle('friends-button--open', open);
    if (open) {
      api.friends.get().then(render).catch(() => {});
    }
  }

  function setSettingsOpen(open) {
    settingsOpen = open;
    settingsBox.hidden = !open;
    gearButton.classList.toggle('friends-icon-button--active', open);
    if (open) {
      fillSettings();
    }
  }

  function fillSettings() {
    urlInput.value = snapshot?.serverUrl ?? '';
    keyInput.value = '';
    keyInput.placeholder = snapshot?.hasKey ? '•••••• (ключ задан)' : 'Ключ сервера (если задан)';
    showOnlineToggle.querySelector('input').checked = snapshot?.showOnline ?? true;
    clearKeyButton.hidden = !snapshot?.hasKey;
  }

  async function saveServer(extra = {}) {
    const patch = {
      friendsServerUrl: urlInput.value,
      friendsShowOnline: showOnlineToggle.querySelector('input').checked,
      ...extra,
    };
    if (keyInput.value.trim()) {
      patch.friendsServerKey = keyInput.value;
    }
    try {
      await saveSettings(patch);
      toast('Настройки друзей сохранены', 'success');
      render(await api.friends.get());
      fillSettings();
    } catch (error) {
      toast(errorMessage(error), 'error');
    }
  }

  async function addFriend() {
    const name = nameInput.value.trim();
    if (!name) {
      return;
    }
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
      await api.friends.join(name);
      toast(`Заходим к ${name}…`, 'success');
      setOpen(false);
    } catch (error) {
      toast(errorMessage(error), 'error', 6000);
    }
  }

  function createRow(friend) {
    const canJoin = friend.online && Boolean(friend.address);
    const status = friend.online ? (friend.address ? `в сети · ${friend.address}` : 'в сети') : 'не в сети';
    return h(
      'div',
      { class: `friend-row${friend.online ? ' friend-row--online' : ''}` },
      h('span', { class: 'friend-row__avatar' }, steveHeadImage('friend-row__head'), h('span', { class: `friend-dot${friend.online ? ' friend-dot--online' : ''}`, title: friend.online ? 'В сети' : 'Не в сети' })),
      h('span', { class: 'friend-row__meta' }, h('span', { class: 'friend-row__name' }, friend.name), h('span', { class: 'friend-row__status' }, status)),
      h(
        'button',
        {
          class: 'friends-pixel-button friends-pixel-button--small',
          type: 'button',
          disabled: !canJoin,
          title: canJoin ? `Зайти на сервер, где играет ${friend.name}` : friend.online ? 'Друг не поделился адресом сервера' : 'Друг не в сети',
          onclick: () => joinFriend(friend.name),
        },
        'Зайти',
      ),
      h('button', { class: 'friends-icon-button', type: 'button', title: 'Убрать из друзей', 'aria-label': `Убрать ${friend.name} из друзей`, onclick: () => removeFriend(friend.name) }, '✕'),
    );
  }

  function render(next) {
    if (next) {
      snapshot = next;
    }
    if (!snapshot) {
      return;
    }
    countBadge.hidden = snapshot.onlineCount === 0;
    countBadge.textContent = String(snapshot.onlineCount);
    button.title = snapshot.onlineCount > 0 ? `Друзья · в сети: ${snapshot.onlineCount}` : 'Друзья';

    if (snapshot.connection.state === 'unconfigured') {
      notice.textContent = 'Чтобы видеть, кто в сети, укажите адрес сервера друзей в настройках (⚙).';
      notice.hidden = false;
    } else if (snapshot.connection.state === 'error') {
      notice.textContent = snapshot.connection.message;
      notice.hidden = false;
    } else {
      notice.hidden = true;
    }
    if (snapshot.friends.length === 0) {
      list.replaceChildren(h('p', { class: 'friends-list__empty' }, 'Пока никого. Добавьте друга по нику в Minecraft.'));
    } else {
      list.replaceChildren(...snapshot.friends.map(createRow));
    }
    if (settingsOpen && !settingsBox.contains(document.activeElement)) {
      fillSettings();
    }
  }

  document.addEventListener('click', (event) => {
    if (!panel.hidden && !panel.contains(event.target) && !button.contains(event.target)) {
      setOpen(false);
    }
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !panel.hidden) {
      setOpen(false);
    }
  });

  api.events.onFriendsUpdate(render);
  api.friends.get().then(render).catch(() => {});
  // The account can change (and with it the nickname that is shown as online): refresh on every change.
  store.subscribe(['selectedAccountId'], () => api.friends.get().then(render).catch(() => {}));

  return { button, panel };
}
