'use strict';
const fs = require('fs');
const file = 'D:\\RichLauncher_Base_130\\src\\renderer\\js\\pages\\friendsPage.js';
let src = fs.readFileSync(file, 'utf8');

if (!src.includes('startVoiceCall')) {
  src = "import { startVoiceCall } from '../components/voiceCall.js';\r\n" + src;
}

if (!src.includes('Позвонить')) {
  src = src.replace(
    /'Зайти',/,
    `'Зайти',
        ),
        h(
          'button',
          {
            class: 'btn btn--secondary btn--compact',
            type: 'button',
            disabled: !friend.online,
            title: friend.online ? \`Позвонить \${friend.name}\` : 'Друг не в сети',
            onclick: () => startVoiceCall(friend.name),
          },
          '📞 Позвонить',`
  );
  fs.writeFileSync(file, src, 'utf8');
  console.log('[OK] Кнопка «📞 Позвонить» добавлена на карточку друга!');
}