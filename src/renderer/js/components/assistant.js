import { h } from '../core/dom.js';
import { store } from '../state/appStore.js';
import { playVersion } from '../state/actions.js';

const POLLINATIONS_KEY = 'sk_86FEw4BKnkDtjNI8BHpLCQxcUHb1BTNe';

const QUICK_CHIPS = [
  { label: 'Привет, как дела?', prompt: 'Привет! Как у тебя сегодня дела?' },
  { label: 'Покажи, где играть', prompt: 'Покажи стрелочкой куда нажать чтобы запустить игру' },
  { label: 'Поставь Sodium', prompt: 'Открой моды и найди Sodium для FPS' },
  { label: 'Где поменять скин?', prompt: 'Покажи где поменять скин' },
];

const ROUTE_LABELS = {
  home: 'Главная',
  builds: 'Сборки',
  mods: 'Моды',
  friends: 'Друзья',
  skin: 'Скин',
  java: 'Java',
  settings: 'Настройки',
};

const SYSTEM_PROMPT = `Ты — RichAI (на базе мощной нейросети Llama 3.3 70B), умный и живой ИИ-помощник в лаунчере RichLauncher от разработчика 00Agent.

КАК ОБЩАТЬСЯ:
- Общайся как живой, умный друг и опытный игрок в Minecraft: с юмором, по делу, без канцелярита и заученных фраз.
- НИКОГДА не начинай ответ с «Привет! Я RichAI...» и не повторяй одно и то же приветствие в каждом сообщении! Отвечай сразу по сути вопроса.
- Если спросят на какой ты модели — честно отвечай, что работаешь на Llama 3.3 70B через Groq.

ЧТО УЖЕ ЕСТЬ В ЛАУНЧЕРЕ (не предлагай это добавлять с нуля):
- Вкладки: Главная (3D-скин, запуск, счётчик времени в игре), Сборки (Vanilla/Fabric/Forge/NeoForge/Quilt), Моды (каталог Modrinth), Друзья (облачный онлайн и вход в миры), Скин (3D-редактор и Ely.by), Java (авто-установка), Настройки (RAM, видеокарта, авто-бэкап миров в ZIP, темы, масштаб).
- В шапке: офлайн-плеер музыки и ты (RichAI).

КОМАНДЫ УПРАВЛЕНИЯ (ставь в конец ответа ТОЛЬКО когда просят действие):
- Переключить вкладку: [NAV:home] | [NAV:builds] | [NAV:mods] | [NAV:friends] | [NAV:skin] | [NAV:java] | [NAV:settings]
- Найти мод: [MOD:название_на_английском] (например: [MOD:sodium])
- Запустить игру: [PLAY]
- Подсветить кнопку стрелкой: [POINT:CSS_СЕЛЕКТОР:Подсказка] (селекторы: .btn--play, #account-button, #rl-mini-player, [data-route="builds"], [data-route="mods"], [data-route="friends"], [data-route="skin"], [data-route="java"], [data-route="settings"])`;

function getScreenContext() {
  const s = store.get();
  const activeTab = document.getElementById('topbar-title')?.textContent || 'Главная';
  const acc = s.accounts?.find((a) => a.id === s.selectedAccountId)?.username || 'Не выбран';
  const ver = s.settings?.selectedVersionId || 'Не выбрана';
  const gameState = s.game?.state || 'idle';
  const pageText = (document.getElementById('page-host')?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 450);
  return `[ТЕКУЩИЙ ЭКРАН ЛАУНЧЕРА] Открыта вкладка: «${activeTab}» | Ник: ${acc} | Сборка: ${ver} | Статус игры: ${gameState} | Видимый текст на странице: "${pageText}"`;
}

function pointAtElement(selector, label) {
  document.querySelectorAll('.richai-pointer-box, .richai-pointer-tip').forEach((el) => el.remove());
  const target = document.querySelector(selector);
  if (!target) return;

  const rect = target.getBoundingClientRect();
  const box = document.createElement('div');
  box.className = 'richai-pointer-box';
  Object.assign(box.style, {
    position: 'fixed',
    left: `${rect.left - 5}px`,
    top: `${rect.top - 5}px`,
    width: `${rect.width + 10}px`,
    height: `${rect.height + 10}px`,
    borderRadius: '12px',
    border: '2px solid #7BF0C1',
    boxShadow: '0 0 20px rgba(123, 240, 193, 0.85), inset 0 0 10px rgba(123, 240, 193, 0.35)',
    pointerEvents: 'none',
    zIndex: '9999',
    transition: 'all 0.25s ease',
  });

  const tip = document.createElement('div');
  tip.className = 'richai-pointer-tip';
  tip.textContent = `⬆ ${label || 'Нажми сюда!'}`;
  const topPos = rect.bottom + 10 + 40 > window.innerHeight ? Math.max(10, rect.top - 42) : rect.bottom + 10;
  if (topPos < rect.top) tip.textContent = `⬇ ${label || 'Нажми сюда!'}`;
  Object.assign(tip.style, {
    position: 'fixed',
    left: `${Math.min(window.innerWidth - 260, Math.max(12, rect.left))}px`,
    top: `${topPos}px`,
    background: '#111518',
    color: '#7BF0C1',
    border: '1px solid #7BF0C1',
    padding: '6px 12px',
    borderRadius: '8px',
    fontSize: '13px',
    fontWeight: '600',
    boxShadow: '0 8px 24px rgba(0,0,0,0.75)',
    pointerEvents: 'none',
    zIndex: '10000',
  });

  document.body.append(box, tip);
  setTimeout(() => {
    box.remove();
    tip.remove();
  }, 6500);
}

export function createAssistant({ onNavigate }) {
  const toggle = document.getElementById('assistant-button');
  const history = [{ role: 'system', content: SYSTEM_PROMPT }];

  const messages = h('div', { class: 'assistant__messages', 'aria-live': 'polite' });
  const input = h('input', {
    class: 'assistant__input',
    type: 'text',
    placeholder: 'Спроси что угодно или дай команду…',
    maxlength: '300',
    'aria-label': 'Сообщение для RichAI',
  });
  const sendButton = h('button', { class: 'assistant__send', type: 'button', 'aria-label': 'Отправить' }, '➤');
  const closeButton = h('button', { class: 'assistant__close', type: 'button', 'aria-label': 'Закрыть' }, '×');
  const panel = h(
    'section',
    { class: 'assistant', 'aria-label': 'Помощник RichAI', hidden: true },
    h('header', { class: 'assistant__header' }, h('span', { class: 'assistant__dot', 'aria-hidden': 'true' }), 'RichAI (Нейросеть)', closeButton),
    messages,
    h('div', { class: 'assistant__composer' }, input, sendButton),
  );
  document.body.appendChild(panel);

  function scrollDown() {
    messages.scrollTop = messages.scrollHeight;
  }

  function addUser(text) {
    messages.append(h('div', { class: 'assistant__msg assistant__msg--user' }, text));
    scrollDown();
  }

  function addBot(text, { routes = [], showChips = false } = {}) {
    const bubble = h('div', { class: 'assistant__msg assistant__msg--bot' }, h('p', {}, text));
    if (routes.length > 0) {
      bubble.append(
        h(
          'div',
          { class: 'assistant__chips' },
          routes.map((route) =>
            h(
              'button',
              {
                class: 'assistant__chip assistant__chip--route',
                type: 'button',
                onclick: () => {
                  onNavigate(route);
                  close();
                },
              },
              `Открыть: ${ROUTE_LABELS[route] || route}`,
            ),
          ),
        ),
      );
    }
    if (showChips) {
      bubble.append(
        h(
          'div',
          { class: 'assistant__chips' },
          QUICK_CHIPS.map((c) => h('button', { class: 'assistant__chip', type: 'button', onclick: () => ask(c.prompt) }, c.label)),
        ),
      );
    }
    messages.append(bubble);
    scrollDown();
    return bubble;
  }

  function executeCommands(rawReply) {
    let cleanText = rawReply;
    const routesToOffer = [];

    const navMatches = [...rawReply.matchAll(/\[\s*NAV\s*:\s*([a-z]+)\s*\]/gi)];
    for (const m of navMatches) {
      const route = m[1].toLowerCase();
      if (ROUTE_LABELS[route]) {
        onNavigate(route);
        routesToOffer.push(route);
      }
      cleanText = cleanText.replace(m[0], '');
    }

    const modMatch = rawReply.match(/\[\s*MOD\s*:\s*([^\]]+?)\s*\]/i);
    if (modMatch) {
      const modQuery = modMatch[1].trim();
      onNavigate('mods');
      setTimeout(() => {
        const searchInput = document.querySelector('#page-host input[type="search"], #page-host input[type="text"]');
        if (searchInput) {
          searchInput.value = modQuery;
          searchInput.dispatchEvent(new Event('input', { bubbles: true }));
          pointAtElement('#page-host input[type="search"], #page-host input[type="text"]', `Ищу мод: ${modQuery}`);
        }
      }, 250);
      cleanText = cleanText.replace(modMatch[0], '');
    }

    if (/\[\s*PLAY\s*\]/i.test(rawReply)) {
      const versionId = store.get().settings?.selectedVersionId;
      if (versionId) {
        playVersion(versionId);
      } else {
        onNavigate('builds');
      }
      cleanText = cleanText.replace(/\[\s*PLAY\s*\]/gi, '');
    }

    const pointMatch = rawReply.match(/\[\s*POINT\s*:\s*([^:\]]+?)\s*:\s*([^\]]+?)\s*\]/i);
    if (pointMatch) {
      const selector = pointMatch[1].trim();
      const tipText = pointMatch[2].trim();
      setTimeout(() => pointAtElement(selector, tipText), 250);
      cleanText = cleanText.replace(pointMatch[0], '');
    }

    return { cleanText: cleanText.trim(), routesToOffer };
  }

  async function ask(text) {
    const value = text.trim();
    if (!value) return;
    addUser(value);
    input.value = '';
    history.push({ role: 'user', content: value });
    if (history.length > 11) history.splice(1, 2);

    const thinkingBubble = addBot('Думаю…');

    try {
      const payload = [history[0], { role: 'system', content: getScreenContext() }, ...history.slice(1)]; const result = await window.richaiBridge.chat(payload); if (!result?.ok) throw new Error('API failed'); const reply = result.text;
      history.push({ role: 'assistant', content: reply });

      thinkingBubble.remove();
      const { cleanText, routesToOffer } = executeCommands(reply);
        addBot(cleanText || 'Готово!', { routes: routesToOffer });
    } catch (err) {
      thinkingBubble.remove();
      // Fallback offline commands
      const low = value.toLowerCase();
      if (low.includes('привет')) {
addBot('Привет! Я на связи. Сейчас нет доступа к нейросети, но я всё равно могу открывать вкладки и подсказывать!');
} else if (low.includes('мод')) {
onNavigate('mods');
addBot('Открыл вкладку «Моды»!', { routes: ['mods'] });
} else if (low.includes('скин')) {
onNavigate('skin');
addBot('Открыл вкладку «Скин»!', { routes: ['skin'] });
} else if (low.includes('игра') || low.includes('запуст')) {
pointAtElement('.btn--play', 'Нажми сюда, чтобы запустить игру!');
addBot('Показал стрелочкой на кнопку запуска!');
} else {
addBot('Не удалось связаться с нейросетью (проверь интернет), но я могу открыть нужную вкладку — просто напиши «моды», «скин» или «друзья».');
}
}
}
function open() {
panel.hidden = false;
toggle.setAttribute('aria-expanded', 'true');
requestAnimationFrame(() => panel.classList.add('assistant--open'));
input.focus();
}
function close() {
panel.classList.remove('assistant--open');
toggle.setAttribute('aria-expanded', 'false');
setTimeout(() => {
if (!panel.classList.contains('assistant--open')) {
panel.hidden = true;
}
}, 220);
}
toggle.setAttribute('aria-expanded', 'false');
toggle.addEventListener('click', () => (panel.hidden || !panel.classList.contains('assistant--open') ? open() : close()));
closeButton.addEventListener('click', close);
sendButton.addEventListener('click', () => ask(input.value));
input.addEventListener('keydown', (event) => {
if (event.key === 'Enter') ask(input.value);
});
document.addEventListener('keydown', (event) => {
if (event.key === 'Escape' && !panel.hidden) close();
});
window.richaiAnalyzeCrash = (exitCode, tailLines) => {
    open();
    const codeText = exitCode ? ` с кодом ${exitCode}` : '';
    ask(`Проанализируй этот лог Minecraft${codeText}. Вот последние строки из журнала:\n\`\`\`\n${tailLines}\n\`\`\`\nОбъясни коротко на русском, есть ли тут ошибка или конфликт модов и как это исправить!`);
  };

  addBot('Привет! Я обновлённый RichAI. Можем просто поболтать, или скажи мне открыть моды, найти Sodium, запустить игру или показать стрелочкой куда нажать!', { showChips: true });
}