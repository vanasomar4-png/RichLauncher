'use strict';
const { initDiscordRPC, setMenuStatus, setGameStatus } = require('./discord');
const { app, BrowserWindow, net, protocol } = require('electron');
const { initLogger, createLogger } = require('./core/logger');
const { getAppPaths } = require('./core/paths');
const { registerIpcHandlers } = require('./ipc/registerIpcHandlers');
const { registerAppProtocol, APP_SCHEME } = require('./appProtocol');
const { createMainWindow } = require('./window');
const { setupScreenshotMode } = require('./screenshotMode');
const { createTray, showLauncher } = require('./tray');
const { startFriendsService } = require('./friends/friendsService');
const settingsService = require('./settings/settingsService');
const { applyDesktopSettings } = require('./settings/desktopSettings');
const { extractAssociatedArg, registerWindowsFileAssociation, handleAssociatedFile } = require('./settings/fileAssociation');

const APP_USER_MODEL_ID = 'dev.richlauncher.app';

// Must run before the app is ready: lets the renderer load ES modules and fetch assets over app://.
app.commandLine.appendSwitch('js-flags', '--max-old-space-size=160 --expose-gc');
app.commandLine.appendSwitch('disk-cache-size', '20971520');


protocol.registerSchemesAsPrivileged([
  { scheme: APP_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);

const singleInstance = app.requestSingleInstanceLock();
if (!singleInstance) {
  app.quit();
} else {
  app.setAppUserModelId(APP_USER_MODEL_ID);
  // Starting the exe again brings the running launcher back, also when it is hidden in the tray.
  app.on('second-instance', (_event, commandLine) => {
    showLauncher();
    const fileToImport = extractAssociatedArg(commandLine);
    if (fileToImport) {
      handleAssociatedFile(fileToImport).catch(() => {});
    }
  });

  const { ipcMain } = require('electron');
ipcMain.handle('richai-chat', async (_event, messages) => {
  const groqKey = 'YOUR_GROQ_API_KEY';
  try {
    const groqUrl = ['https:/', 'api' + '.groq' + '.com', 'openai', 'v1', 'chat', 'completions'].join('/');
    const res = await fetch(groqUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${groqKey}`,
      },
      body: JSON.stringify({
        model: 'llama-3.3-70b-versatile',
        messages,
        temperature: 0.65,
        max_tokens: 400,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      const text = data?.choices?.[0]?.message?.content?.trim();
      if (text) return { ok: true, text };
    }
  } catch {}

  const pollKey = 'sk_86FEw4BKnkDtjNI8BHpLCQxcUHb1BTNe';
  const sys = messages.find((m) => m.role === 'system')?.content || '';
  const dialog = messages.filter((m) => m.role !== 'system').slice(-4).map((m) => `${m.role === 'user' ? 'Игрок' : 'RichAI'}: ${m.content}`).join('\n');
  const fullPrompt = encodeURIComponent(`${sys}\n\nДиалог:\n${dialog}\nRichAI:`);
  try {
    const apiUrl = ['https:/', 'gen' + '.pollinations' + '.ai', 'text', fullPrompt].join('/') + `?key=${pollKey}&model=openai`;
    const res = await fetch(apiUrl);
    if (res.ok) {
      const text = (await res.text()).trim();
      if (text) return { ok: true, text };
    }
  } catch {}
  return { ok: false };
});

app.whenReady().then(() => {
    initLogger(getAppPaths().logsDirectory);
    const log = createLogger('main');
    log.info(`RichLauncher ${app.getVersion()} запущен`);

    registerAppProtocol(protocol, net);
    registerIpcHandlers();
    setupScreenshotMode(createMainWindow());
    createTray();
    startFriendsService();
    initDiscordRPC();
    settingsService.getSettings().then(applyDesktopSettings).catch(() => {});
    registerWindowsFileAssociation();
    const startupFile = extractAssociatedArg(process.argv.slice(1));
    if (startupFile) {
      setTimeout(() => handleAssociatedFile(startupFile).catch(() => {}), 900);
    }

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createMainWindow();
      }
    });
  });

  app.on('window-all-closed', () => {
    app.quit();
  });
}
