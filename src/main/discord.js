const { Client } = require('@xhayper/discord-rpc');

const CLIENT_ID = '1578505526172590292';
let rpc = null;
let isReady = false;
const startTimestamp = new Date();

function initDiscordRPC() {
  rpc = new Client({ clientId: CLIENT_ID });

  rpc.on('ready', () => {
    console.log('[Discord RPC] Успешно подключено!');
    isReady = true;
    setMenuStatus();
  });

  rpc.login().catch((err) => {
    console.error('[Discord RPC] Ошибка входа:', err.message);
    isReady = false;
  });
}

function setMenuStatus() {
  if (!isReady || !rpc) return;
  rpc.user?.setActivity({
    details: 'В главном меню',
    state: 'Выбирает сборку',
    startTimestamp,
    largeImageKey: 'logo',
    largeImageText: 'RichLauncher'
  }).then(() => {
    console.log('[Discord RPC] Статус обновлён!');
  }).catch((err) => {
    console.error('[Discord RPC] Ошибка setActivity:', err);
  });
}

function setGameStatus(version, loader = 'Vanilla') {
  if (!isReady || !rpc) return;
  rpc.user?.setActivity({
    details: `Играет в Minecraft ${version}`,
    state: `Ядро: ${loader}`,
    startTimestamp: new Date(),
    largeImageKey: 'logo',
    largeImageText: 'RichLauncher'
  }).catch((err) => {
    console.error('[Discord RPC] Ошибка setGameStatus:', err);
  });
}

module.exports = { initDiscordRPC, setMenuStatus, setGameStatus };