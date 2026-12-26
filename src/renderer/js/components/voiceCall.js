import { api } from '../services/api.js';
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
      h('div', { style: { fontWeight: '700', fontSize: '13px', color: '#7de6b8' } }, `📞 Входящий звонок от ${incomingOffer.from}`),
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
        h('div', { style: { fontWeight: '700', fontSize: '13px', color: peerSpeaking ? '#45f59b' : '#fff' } }, `📞 Звонок: ${currentPeer}`),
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
      toast(`Звонок с ${peerName} завершён`, 'info');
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
    toast(`Вы уже в звонке с ${currentPeer}`, 'info');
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
    toast(`Звоним ${peerName}…`, 'info');
  } catch (error) {
    cleanupCall();
    toast(`Не удалось начать звонок: ${errorMessage(error)}`, 'error', 6000);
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
    toast(`Ошибка подключения: ${errorMessage(error)}`, 'error');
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
    toast(`📞 Входящий звонок от ${sig.from}!`, 'info', 6000);
  } else if (sig.type === 'answer' && pc && currentPeer?.toLowerCase() === sig.from.toLowerCase()) {
    await pc.setRemoteDescription(new RTCSessionDescription(sig.data)).catch(() => {});
  } else if (sig.type === 'ice' && pc && currentPeer?.toLowerCase() === sig.from.toLowerCase()) {
    await pc.addIceCandidate(new RTCIceCandidate(sig.data)).catch(() => {});
  } else if (sig.type === 'hangup' || sig.type === 'busy') {
    if (currentPeer?.toLowerCase() === sig.from.toLowerCase() || incomingOffer?.from.toLowerCase() === sig.from.toLowerCase()) {
      toast(sig.type === 'busy' ? `${sig.from} сейчас занят в другом звонке` : `${sig.from} завершил звонок`, 'info');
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
