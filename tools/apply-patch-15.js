'use strict';
const fs = require('fs');
const path = require('path');

const root = 'D:\\RichLauncher_Base_130';

function backupFile(fullPath) {
  if (fs.existsSync(fullPath)) {
    const raw = fs.readFileSync(fullPath, 'utf8');
    fs.writeFileSync(fullPath + '.bak_patch15', raw, 'utf8');
  }
}

function patchFile(relPath, transform) {
  const full = path.join(root, relPath);
  if (!fs.existsSync(full)) {
    throw new Error('Файл не найден перед изменением: ' + full);
  }
  const src = fs.readFileSync(full, 'utf8');
  fs.writeFileSync(full + '.bak_patch15', src, 'utf8');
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

function writeFile(relPath, content) {
  const full = path.join(root, relPath);
  backupFile(full);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf8');
  console.log('[OK] Записан:', relPath);
}

// 1. CHANNELS & PRELOAD
patchFile('src/shared/channels.js', (s) => {
  if (s.includes('callSignal')) return s;
  return s.replace(
    "join: 'friends:join',",
    "join: 'friends:join',\r\n    callSignal: 'friends:call-signal',\r\n    callPoll: 'friends:call-poll',\r\n    callOverlayState: 'friends:call-overlay-state',"
  );
});

patchFile('src/preload/preload.js', (s) => {
  if (s.includes('callSignal')) return s;
  return s.replace(
    "join: (name) => invoke(CHANNELS.friends.join, name),",
    "join: (name) => invoke(CHANNELS.friends.join, name),\r\n    callSignal: (to, type, data) => invoke(CHANNELS.friends.callSignal, to, type, data),\r\n    callPoll: () => invoke(CHANNELS.friends.callPoll),\r\n    setCallOverlayState: (state) => invoke(CHANNELS.friends.callOverlayState, state),"
  );
});

// 2. FRIENDS SERVICE (add sendCallSignal & pollCallSignals)
patchFile('src/main/friends/friendsService.js', (s) => {
  if (s.includes('sendCallSignal')) return s;
  const funcs = `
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
  return callServer(settings, \`/v1/call/poll?me=\${encodeURIComponent(me)}\`);
}
`;
  return s
    .replace('function getJoinAddress(rawName) {', funcs + '\nfunction getJoinAddress(rawName) {')
    .replace(
      'module.exports = { startFriendsService, refresh, addFriend, removeFriend, getJoinAddress, getFriendMeta, getChatHistory, sendChatMessage, setPlayingAddress, onGameExit };',
      'module.exports = { startFriendsService, refresh, addFriend, removeFriend, getJoinAddress, getFriendMeta, getChatHistory, sendChatMessage, sendCallSignal, pollCallSignals, setPlayingAddress, onGameExit };'
    );
});

// 3. UPDATE OVERLAY TO SHOW ACTIVE VOICE CALL & SPEAKING INDICATOR
writeFile('src/main/system/gameOverlay.js', `'use strict';

const os = require('node:os');
const { execFile } = require('node:child_process');
const { BrowserWindow, screen } = require('electron');

let overlayWin = null;
let metricsTimer = null;
let lastCpuTimes = null;
let cachedMcRamMb = 0;
let callState = null; // { peer, muted, meSpeaking, peerSpeaking }

function setOverlayCallState(nextState) {
  callState = nextState && nextState.peer ? nextState : null;
}

function sampleCpuPercent() {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    for (const type of Object.keys(cpu.times)) total += cpu.times[type];
    idle += cpu.times.idle;
  }
  if (!lastCpuTimes) {
    lastCpuTimes = { idle, total };
    return 0;
  }
  const idleDiff = idle - lastCpuTimes.idle;
  const totalDiff = total - lastCpuTimes.total;
  lastCpuTimes = { idle, total };
  if (totalDiff <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((1 - idleDiff / totalDiff) * 100)));
}

function queryProcessMemoryMb(pid) {
  if (!pid || process.platform !== 'win32') return;
  execFile('tasklist', ['/FI', \`PID eq \${pid}\`, '/FO', 'CSV', '/NH'], { windowsHide: true, timeout: 1500 }, (err, stdout) => {
    if (err || !stdout) return;
    const match = String(stdout).match(/"([\\d\\s\\u00A0.,]+)\\s*(?:K|КБ|KB)"/i);
    if (match) {
      const kb = Number(match[1].replace(/[^\\d]/g, ''));
      if (Number.isFinite(kb) && kb > 0) cachedMcRamMb = Math.round(kb / 1024);
    }
  });
}

function buildOverlayHtml(versionLabel, allocRamMb) {
  const safeLabel = String(versionLabel || 'Minecraft').replace(/[<>&"]/g, '');
  const allocGb = (Math.max(512, Number(allocRamMb) || 2048) / 1024).toFixed(1);
  return \`<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; user-select: none; }
  html, body { width: 100%; height: 100%; background: transparent; overflow: hidden; font-family: 'Consolas', 'Segoe UI', monospace; }
  .osd {
    display: inline-flex; flex-direction: column; gap: 4px; padding: 8px 12px;
    background: rgba(10, 15, 19, 0.78); border: 1px solid rgba(125, 230, 184, 0.35);
    border-left: 3px solid #7de6b8; border-radius: 8px; color: #e8f5f0; font-size: 12px; line-height: 1.25;
  }
  .osd-head {
    display: flex; align-items: center; justify-content: space-between; gap: 12px;
    font-weight: 700; font-size: 11px; color: #7de6b8; border-bottom: 1px solid rgba(255,255,255,0.08); padding-bottom: 3px;
  }
  .row { display: flex; justify-content: space-between; gap: 14px; }
  .lbl { color: #95b0a6; font-weight: 600; }
  .val { font-weight: 700; color: #ffffff; font-variant-numeric: tabular-nums; }
  .ok { color: #7de6b8; }
  .warn { color: #ffd479; }
  .hot { color: #ff7b86; }
  .call-box {
    margin-top: 4px; padding-top: 4px; border-top: 1px solid rgba(255,255,255,0.1);
    display: none; flex-direction: column; gap: 3px;
  }
  .speaker { display: flex; align-items: center; gap: 6px; font-size: 11px; font-weight: 700; }
  .dot { width: 7px; height: 7px; border-radius: 50%; background: #5a6e66; transition: background 0.1s; }
  .dot.speaking { background: #45f59b; box-shadow: 0 0 8px #45f59b; }
  .dot.muted { background: #ff6b78; }
</style>
</head>
<body>
  <div class="osd">
    <div class="osd-head"><span>RICH OSD</span><span>\${safeLabel}</span></div>
    <div class="row"><span class="lbl">CPU</span><span class="val ok" id="cpu">0%</span></div>
    <div class="row"><span class="lbl">MC RAM</span><span class="val" id="mcram">0.0 / \${allocGb} ГБ</span></div>
    <div class="row"><span class="lbl">SYS RAM</span><span class="val" id="sysram">0.0 / 0.0 ГБ</span></div>
    <div class="row"><span class="lbl">TIME</span><span class="val" id="time">00:00:00</span></div>
    <div class="call-box" id="callbox">
      <div class="speaker"><span class="dot" id="peerdot"></span><span id="peername">Друг</span></div>
      <div class="speaker"><span class="dot" id="medot"></span><span id="mename">Вы</span></div>
    </div>
  </div>
  <script>
    window.updateOsd = function(d) {
      const cpuEl = document.getElementById('cpu');
      cpuEl.textContent = d.cpu + '%';
      cpuEl.className = 'val ' + (d.cpu >= 85 ? 'hot' : d.cpu >= 60 ? 'warn' : 'ok');
      document.getElementById('mcram').textContent = d.mcRamGb + ' / \${allocGb} ГБ';
      document.getElementById('sysram').textContent = d.sysUsedGb + ' / ' + d.sysTotalGb + ' ГБ';
      document.getElementById('time').textContent = d.elapsed;

      const callBox = document.getElementById('callbox');
      if (d.call && d.call.peer) {
        callBox.style.display = 'flex';
        document.getElementById('peername').textContent = '📞 ' + d.call.peer;
        document.getElementById('peerdot').className = 'dot' + (d.call.peerSpeaking ? ' speaking' : '');
        document.getElementById('mename').textContent = d.call.muted ? 'Вы (микр. выкл)' : 'Вы';
        document.getElementById('medot').className = 'dot' + (d.call.muted ? ' muted' : (d.call.meSpeaking ? ' speaking' : ''));
      } else {
        callBox.style.display = 'none';
      }
    };
  </script>
</body>
</html>\`;
}

function formatElapsed(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = String(Math.floor(totalSec / 3600)).padStart(2, '0');
  const m = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0');
  const s = String(totalSec % 60).padStart(2, '0');
  return \`\${h}:\${m}:\${s}\`;
}

function stopGameOverlay() {
  if (metricsTimer) { clearInterval(metricsTimer); metricsTimer = null; }
  if (overlayWin && !overlayWin.isDestroyed()) overlayWin.close();
  overlayWin = null;
  lastCpuTimes = null;
  cachedMcRamMb = 0;
}

function startGameOverlay({ pid, versionId, ramMb }) {
  stopGameOverlay();
  const { x, y } = screen.getPrimaryDisplay().workArea;

  overlayWin = new BrowserWindow({
    x: x + 14, y: y + 14, width: 250, height: 165,
    frame: false, transparent: true, resizable: false, movable: false,
    minimizable: false, maximizable: false, focusable: false, skipTaskbar: true,
    hasShadow: false, alwaysOnTop: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false },
  });

  overlayWin.setAlwaysOnTop(true, 'screen-saver');
  overlayWin.setIgnoreMouseEvents(true, { forward: true });
  overlayWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  overlayWin.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(buildOverlayHtml(versionId, ramMb)));

  const startedAt = Date.now();
  sampleCpuPercent();
  queryProcessMemoryMb(pid);

  metricsTimer = setInterval(() => {
    if (!overlayWin || overlayWin.isDestroyed()) { stopGameOverlay(); return; }
    overlayWin.setAlwaysOnTop(true, 'screen-saver');
    queryProcessMemoryMb(pid);

    const cpu = sampleCpuPercent();
    const totalGb = (os.totalmem() / (1024 ** 3)).toFixed(1);
    const usedGb = ((os.totalmem() - os.freemem()) / (1024 ** 3)).toFixed(1);
    const mcRamGb = (cachedMcRamMb / 1024).toFixed(1);
    const elapsed = formatElapsed(Date.now() - startedAt);

    const payload = JSON.stringify({ cpu, mcRamGb, sysUsedGb: usedGb, sysTotalGb: totalGb, elapsed, call: callState });
    overlayWin.webContents.executeJavaScript(\`window.updateOsd && window.updateOsd(\${payload})\`).catch(() => {});
  }, 600);
}

module.exports = { startGameOverlay, stopGameOverlay, setOverlayCallState };
`);

// 4. UPDATE FRIENDS IPC
writeFile('src/main/ipc/friendsIpc.js', `'use strict';

const { CHANNELS } = require('../../shared/channels');
const friendsService = require('../friends/friendsService');
const gameService = require('../minecraft/gameService');
const settingsService = require('../settings/settingsService');
const { syncModsWithFriend } = require('../friends/modSyncService');
const { setOverlayCallState } = require('../system/gameOverlay');

function registerFriendsHandlers(handle) {
  handle(CHANNELS.friends.get, () => friendsService.refresh());
  handle(CHANNELS.friends.add, (_event, name) => friendsService.addFriend(name));
  handle(CHANNELS.friends.remove, (_event, name) => friendsService.removeFriend(name));
  handle(CHANNELS.friends.callSignal, (_event, to, type, data) => friendsService.sendCallSignal(to, type, data));
  handle(CHANNELS.friends.callPoll, () => friendsService.pollCallSignals());
  handle(CHANNELS.friends.callOverlayState, (_event, state) => { setOverlayCallState(state); return true; });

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

// 5. CREATE WEBRTC VOICE CALL WIDGET (src/renderer/js/components/voiceCall.js)
writeFile('src/renderer/js/components/voiceCall.js', `import { api } from '../services/api.js';
import { h } from '../core/dom.js';
import { toast } from './toast.js';
import { errorMessage } from '../core/format.js';

const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

let initialized = false;
let pc = null;
let localStream = null;
let remoteAudio = null;
let currentPeer = null;
let incomingOffer = null;
let muted = false;
let meSpeaking = false;
let peerSpeaking = false;
let audioCtx = null;
let meterTimer = null;
let bannerEl = null;

function createAudioMeter(stream, onLevel) {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const src = audioCtx.createMediaStreamSource(stream);
    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 256;
    src.connect(analyser);
    const data = new Uint8Array(analyser.frequencyBinCount);
    return () => {
      analyser.getByteFrequencyData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i++) sum += data[i];
      onLevel(sum / data.length > 16);
    };
  } catch {
    return () => {};
  }
}

function updateBanner() {
  if (!bannerEl) return;
  if (!currentPeer && !incomingOffer) {
    bannerEl.hidden = true;
    api.friends.setCallOverlayState(null).catch(() => {});
    return;
  }
  bannerEl.hidden = false;
  if (incomingOffer && !currentPeer) {
    bannerEl.replaceChildren(
      h('div', { style: { fontWeight: '700', fontSize: '13px', color: '#7de6b8' } }, \`📞 Входящий звонок от \${incomingOffer.from}\`),
      h(
        'div',
        { style: { display: 'flex', gap: '8px', marginTop: '8px' } },
        h('button', { class: 'btn btn--primary btn--compact', type: 'button', onclick: acceptIncomingCall }, 'Ответить'),
        h('button', { class: 'btn btn--secondary btn--compact', type: 'button', onclick: rejectIncomingCall }, 'Сбросить'),
      ),
    );
    return;
  }
  api.friends.setCallOverlayState({ peer: currentPeer, muted, meSpeaking, peerSpeaking }).catch(() => {});
  bannerEl.replaceChildren(
    h(
      'div',
      { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' } },
      h(
        'div',
        null,
        h('div', { style: { fontWeight: '700', fontSize: '13px', color: peerSpeaking ? '#45f59b' : '#fff' } }, \`📞 Звонок: \${currentPeer}\`),
        h('div', { style: { fontSize: '11px', opacity: '0.75' } }, peerSpeaking ? 'Друг говорит…' : (muted ? 'Ваш микрофон выключен' : 'На связи')),
      ),
      h(
        'div',
        { style: { display: 'flex', gap: '6px' } },
        h(
          'button',
          {
            class: 'btn btn--secondary btn--compact',
            type: 'button',
            onclick: toggleMute,
          },
          muted ? '🔇 Вкл. микр.' : '🎙️ Микр.',
        ),
        h(
          'button',
          {
            class: 'btn btn--primary btn--compact',
            style: { background: '#d94854', color: '#fff' },
            type: 'button',
            onclick: () => hangupCall(true),
          },
          'Завершить',
        ),
      ),
    ),
  );
}

function toggleMute() {
  muted = !muted;
  if (localStream) {
    for (const track of localStream.getAudioTracks()) track.enabled = !muted;
  }
  updateBanner();
}

function cleanupCall() {
  if (meterTimer) { clearInterval(meterTimer); meterTimer = null; }
  if (pc) { try { pc.close(); } catch {} pc = null; }
  if (localStream) {
    for (const t of localStream.getTracks()) t.stop();
    localStream = null;
  }
  if (remoteAudio) {
    remoteAudio.srcObject = null;
  }
  currentPeer = null;
  incomingOffer = null;
  muted = false;
  meSpeaking = false;
  peerSpeaking = false;
  updateBanner();
}

async function hangupCall(notifyPeer = true) {
  const target = currentPeer || incomingOffer?.from;
  cleanupCall();
  if (notifyPeer && target) {
    api.friends.callSignal(target, 'hangup').catch(() => {});
  }
}

async function setupPeerConnection(peerName) {
  localStream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    video: false,
  });
  pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
  for (const track of localStream.getAudioTracks()) {
    pc.addTrack(track, localStream);
  }
  const checkMe = createAudioMeter(localStream, (speaking) => {
    if (meSpeaking !== speaking) { meSpeaking = speaking; updateBanner(); }
  });
  let checkPeer = () => {};
  pc.onicecandidate = (event) => {
    if (event.candidate) {
      api.friends.callSignal(peerName, 'ice', event.candidate.toJSON()).catch(() => {});
    }
  };
  pc.ontrack = (event) => {
    const stream = event.streams[0];
    if (!stream) return;
    if (!remoteAudio) {
      remoteAudio = document.createElement('audio');
      remoteAudio.autoplay = true;
      document.body.append(remoteAudio);
    }
    remoteAudio.srcObject = stream;
    checkPeer = createAudioMeter(stream, (speaking) => {
      if (peerSpeaking !== speaking) { peerSpeaking = speaking; updateBanner(); }
    });
  };
  pc.onconnectionstatechange = () => {
    if (['disconnected', 'failed', 'closed'].includes(pc?.connectionState)) {
      toast(\`Звонок с \${peerName} завершён\`, 'info');
      cleanupCall();
    }
  };
  meterTimer = setInterval(() => {
    checkMe();
    checkPeer();
  }, 200);
}

export async function startVoiceCall(peerName) {
  if (currentPeer) {
    toast(\`Вы уже в звонке с \${currentPeer}\`, 'info');
    return;
  }
  try {
    currentPeer = peerName;
    muted = false;
    updateBanner();
    await setupPeerConnection(peerName);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await api.friends.callSignal(peerName, 'offer', offer);
    toast(\`Звоним \${peerName}…\`, 'info');
  } catch (error) {
    cleanupCall();
    toast(\`Не удалось начать звонок: \${errorMessage(error)}\`, 'error', 6000);
  }
}

async function acceptIncomingCall() {
  if (!incomingOffer) return;
  const { from, data } = incomingOffer;
  incomingOffer = null;
  currentPeer = from;
  muted = false;
  updateBanner();
  try {
    await setupPeerConnection(from);
    await pc.setRemoteDescription(new RTCSessionDescription(data));
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await api.friends.callSignal(from, 'answer', answer);
  } catch (error) {
    cleanupCall();
    toast(\`Ошибка подключения: \${errorMessage(error)}\`, 'error');
  }
}

function rejectIncomingCall() {
  if (!incomingOffer) return;
  const from = incomingOffer.from;
  incomingOffer = null;
  updateBanner();
  api.friends.callSignal(from, 'hangup').catch(() => {});
}

async function handleSignal(sig) {
  if (sig.type === 'offer') {
    if (currentPeer) {
      api.friends.callSignal(sig.from, 'busy').catch(() => {});
      return;
    }
    incomingOffer = { from: sig.from, data: sig.data };
    updateBanner();
    toast(\`📞 Входящий звонок от \${sig.from}!\`, 'info', 6000);
  } else if (sig.type === 'answer' && pc && currentPeer?.toLowerCase() === sig.from.toLowerCase()) {
    await pc.setRemoteDescription(new RTCSessionDescription(sig.data)).catch(() => {});
  } else if (sig.type === 'ice' && pc && currentPeer?.toLowerCase() === sig.from.toLowerCase()) {
    await pc.addIceCandidate(new RTCIceCandidate(sig.data)).catch(() => {});
  } else if (sig.type === 'hangup' || sig.type === 'busy') {
    if (currentPeer?.toLowerCase() === sig.from.toLowerCase() || incomingOffer?.from.toLowerCase() === sig.from.toLowerCase()) {
      toast(sig.type === 'busy' ? \`\${sig.from} сейчас занят в другом звонке\` : \`\${sig.from} завершил звонок\`, 'info');
      cleanupCall();
    }
  }
}

export function initVoiceCallSystem() {
  if (initialized) return;
  initialized = true;
  bannerEl = h('div', {
    hidden: true,
    class: 'surface',
    style: {
      position: 'fixed',
      bottom: '18px',
      left: '18px',
      zIndex: '9500',
      padding: '12px 14px',
      borderRadius: '14px',
      border: '1px solid rgba(125, 230, 184, 0.45)',
      boxShadow: '0 12px 32px rgba(0, 0, 0, 0.5)',
      minWidth: '250px',
    },
  });
  document.body.append(bannerEl);
  setInterval(async () => {
    try {
      const res = await api.friends.callPoll();
      for (const sig of res?.signals || []) {
        await handleSignal(sig);
      }
    } catch {}
  }, 2500);
}
`);

// 6. HOOK initVoiceCallSystem IN app.js AND ADD "ПОЗВОНИТЬ" BUTTON IN friendsPage.js
patchFile('src/renderer/js/app.js', (s) => {
  if (s.includes('initVoiceCallSystem')) return s;
  return s
    .replace("import { createAssistant } from './components/assistant.js';", "import { createAssistant } from './components/assistant.js';\r\nimport { initVoiceCallSystem } from './components/voiceCall.js';")
    .replace("createAssistant(", "initVoiceCallSystem();\r\n  createAssistant(");
});

patchFile('src/renderer/js/pages/friendsPage.js', (s) => {
  if (s.includes('startVoiceCall')) return s;
  return s
    .replace("import { createToggle } from '../components/controls.js';", "import { createToggle } from '../components/controls.js';\r\nimport { startVoiceCall } from '../components/voiceCall.js';")
    .replace(
      "h(\r\n          'button',\r\n          {\r\n            class: 'btn btn--primary btn--compact',",
      "h(\r\n          'button',\r\n          {\r\n            class: 'btn btn--secondary btn--compact',\r\n            type: 'button',\r\n            disabled: !friend.online,\r\n            title: friend.online ? `Позвонить ${friend.name}` : 'Друг не в сети',\r\n            onclick: () => startVoiceCall(friend.name),\r\n          },\r\n          '📞 Позвонить',\r\n        ),\r\n        h(\r\n          'button',\r\n          {\r\n            class: 'btn btn--primary btn--compact',"
    );
});

console.log('\nГотово! Голосовые звонки с оверлеем говорящих добавлены.');