'use strict';
const fs = require('fs');

const chPath = 'D:\\RichLauncher_Base_130\\src\\shared\\channels.js';
let ch = fs.readFileSync(chPath, 'utf8');
if (!ch.includes('chatHistory')) {
  ch = ch.replace(/join:\s*'friends:join',/, "join: 'friends:join',\r\n    chatHistory: 'friends:chat-history',\r\n    chatSend: 'friends:chat-send',");
  fs.writeFileSync(chPath, ch, 'utf8');
  console.log('[OK] channels.js обновлён');
}

const prPath = 'D:\\RichLauncher_Base_130\\src\\preload\\preload.js';
let pr = fs.readFileSync(prPath, 'utf8');
if (!pr.includes('chatHistory')) {
  pr = pr.replace(/join:\s*\(name\)\s*=>\s*invoke\(CHANNELS\.friends\.join,\s*name\),/, "join: (name) => invoke(CHANNELS.friends.join, name),\r\n    chatHistory: (peer) => invoke(CHANNELS.friends.chatHistory, peer),\r\n    chatSend: (peer, kind, content) => invoke(CHANNELS.friends.chatSend, peer, kind, content),");
  fs.writeFileSync(prPath, pr, 'utf8');
  console.log('[OK] preload.js обновлён');
}