const fs = require('fs');
const p = 'C:/Users/XMr_agentX/Downloads/RichLauncher-recovery/source/dist/win-unpacked/resources/app.asar';
const s = fs.readFileSync(p, 'latin1');
const keys = ['worldRelay', 'friendsPage', 'friend-tunnel', 'relay-server', "t: 'accept'", "t:\"accept\"", "action: 'host'", '"version":"1.2.0"', 'loaderService', 'modsService', '25566', '8788', 'FriendTunnel', 'startJoinTunnel'];
for (const k of keys) console.log(k, s.includes(k));
const m = s.match(/"version"\s*:\s*"[^"]+"/);
console.log('version', m && m[0]);
