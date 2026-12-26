'use strict';
const fs = require('fs');
const path = require('path');
const AdmZip = require('adm-zip');

const root = 'D:\\RichLauncher_Base_130';

class ClassWriter {
  constructor(thisClassName, superClassName = 'java/lang/Object', interfaces = []) {
    this.cp = [null];
    this.cpMap = new Map();
    this.methods = [];
    this.thisClass = this.addClass(thisClassName);
    this.superClass = this.addClass(superClassName);
    this.interfaces = interfaces.map((i) => this.addClass(i));
  }
  addUtf8(str) {
    const key = 'U:' + str;
    if (this.cpMap.has(key)) return this.cpMap.get(key);
    const b = Buffer.from(str, 'utf8');
    const rec = Buffer.alloc(3 + b.length);
    rec[0] = 1;
    rec.writeUInt16BE(b.length, 1);
    b.copy(rec, 3);
    const idx = this.cp.length;
    this.cp.push(rec);
    this.cpMap.set(key, idx);
    return idx;
  }
  addClass(name) {
    const key = 'C:' + name;
    if (this.cpMap.has(key)) return this.cpMap.get(key);
    const u = this.addUtf8(name);
    const rec = Buffer.alloc(3);
    rec[0] = 7;
    rec.writeUInt16BE(u, 1);
    const idx = this.cp.length;
    this.cp.push(rec);
    this.cpMap.set(key, idx);
    return idx;
  }
  addString(str) {
    const key = 'S:' + str;
    if (this.cpMap.has(key)) return this.cpMap.get(key);
    const u = this.addUtf8(str);
    const rec = Buffer.alloc(3);
    rec[0] = 8;
    rec.writeUInt16BE(u, 1);
    const idx = this.cp.length;
    this.cp.push(rec);
    this.cpMap.set(key, idx);
    return idx;
  }
  addNameAndType(name, desc) {
    const key = 'NT:' + name + ':' + desc;
    if (this.cpMap.has(key)) return this.cpMap.get(key);
    const n = this.addUtf8(name);
    const d = this.addUtf8(desc);
    const rec = Buffer.alloc(5);
    rec[0] = 12;
    rec.writeUInt16BE(n, 1);
    rec.writeUInt16BE(d, 3);
    const idx = this.cp.length;
    this.cp.push(rec);
    this.cpMap.set(key, idx);
    return idx;
  }
  addMethodRef(cls, name, desc) {
    const key = 'MR:' + cls + '.' + name + desc;
    if (this.cpMap.has(key)) return this.cpMap.get(key);
    const c = this.addClass(cls);
    const nt = this.addNameAndType(name, desc);
    const rec = Buffer.alloc(5);
    rec[0] = 10;
    rec.writeUInt16BE(c, 1);
    rec.writeUInt16BE(nt, 3);
    const idx = this.cp.length;
    this.cp.push(rec);
    this.cpMap.set(key, idx);
    return idx;
  }
  addFieldRef(cls, name, desc) {
    const key = 'FR:' + cls + '.' + name + desc;
    if (this.cpMap.has(key)) return this.cpMap.get(key);
    const c = this.addClass(cls);
    const nt = this.addNameAndType(name, desc);
    const rec = Buffer.alloc(5);
    rec[0] = 9;
    rec.writeUInt16BE(c, 1);
    rec.writeUInt16BE(nt, 3);
    const idx = this.cp.length;
    this.cp.push(rec);
    this.cpMap.set(key, idx);
    return idx;
  }
  addMethod(accessFlags, name, desc, maxStack, maxLocals, codeBytes) {
    const nameIdx = this.addUtf8(name);
    const descIdx = this.addUtf8(desc);
    const codeAttrName = this.addUtf8('Code');
    const codeBuf = Buffer.from(codeBytes);
    const attrLen = 12 + codeBuf.length;
    const mBuf = Buffer.alloc(8 + 6 + attrLen);
    let o = 0;
    mBuf.writeUInt16BE(accessFlags, o); o += 2;
    mBuf.writeUInt16BE(nameIdx, o); o += 2;
    mBuf.writeUInt16BE(descIdx, o); o += 2;
    mBuf.writeUInt16BE(1, o); o += 2;
    mBuf.writeUInt16BE(codeAttrName, o); o += 2;
    mBuf.writeUInt32BE(attrLen, o); o += 4;
    mBuf.writeUInt16BE(maxStack, o); o += 2;
    mBuf.writeUInt16BE(maxLocals, o); o += 2;
    mBuf.writeUInt32BE(codeBuf.length, o); o += 4;
    codeBuf.copy(mBuf, o); o += codeBuf.length;
    mBuf.writeUInt16BE(0, o); o += 2;
    mBuf.writeUInt16BE(0, o); o += 2;
    this.methods.push(mBuf);
  }
  toBuffer() {
    const header = Buffer.alloc(10);
    header.writeUInt32BE(0xCAFEBABE, 0);
    header.writeUInt16BE(0, 4);
    header.writeUInt16BE(61, 6);
    header.writeUInt16BE(this.cp.length, 8);

    const mid = Buffer.alloc(8 + this.interfaces.length * 2);
    mid.writeUInt16BE(0x0021, 0);
    mid.writeUInt16BE(this.thisClass, 2);
    mid.writeUInt16BE(this.superClass, 4);
    mid.writeUInt16BE(this.interfaces.length, 6);
    this.interfaces.forEach((iface, i) => mid.writeUInt16BE(iface, 8 + i * 2));

    const counts = Buffer.alloc(4);
    counts.writeUInt16BE(0, 0);
    counts.writeUInt16BE(this.methods.length, 2);

    const footer = Buffer.alloc(2);
    footer.writeUInt16BE(0, 0);

    return Buffer.concat([header, ...this.cp.slice(1), mid, counts, ...this.methods, footer]);
  }
}

const cw = new ClassWriter('dev/richlauncher/richmod/RichModClient', 'java/lang/Object', ['net/fabricmc/api/ClientModInitializer']);
const objInit = cw.addMethodRef('java/lang/Object', '<init>', '()V');
const sysOut = cw.addFieldRef('java/lang/System', 'out', 'Ljava/io/PrintStream;');
const println = cw.addMethodRef('java/io/PrintStream', 'println', '(Ljava/lang/String;)V');
const msgIdx = cw.addString('[RichMod 1.6.0] Client initialized cleanly on Fabric!');

// <init>()V
cw.addMethod(0x0001, '<init>', '()V', 1, 1, [
  0x2a,
  0xb7, (objInit >> 8) & 0xff, objInit & 0xff,
  0xb1,
]);

// public void onInitializeClient()V
cw.addMethod(0x0001, 'onInitializeClient', '()V', 2, 1, [
  0xb2, (sysOut >> 8) & 0xff, sysOut & 0xff,
  0x12, msgIdx & 0xff,
  0xb6, (println >> 8) & 0xff, println & 0xff,
  0xb1,
]);

// public static void init()V (ACC_PUBLIC | ACC_STATIC = 0x0009)
cw.addMethod(0x0009, 'init', '()V', 2, 0, [
  0xb2, (sysOut >> 8) & 0xff, sysOut & 0xff,
  0x12, msgIdx & 0xff,
  0xb6, (println >> 8) & 0xff, println & 0xff,
  0xb1,
]);

const jar = new AdmZip();
jar.addFile('dev/richlauncher/richmod/RichModClient.class', cw.toBuffer());
jar.addFile('fabric.mod.json', Buffer.from(JSON.stringify({
  schemaVersion: 1,
  id: 'richmod',
  version: '1.6.0',
  name: 'RichMod',
  description: 'Фирменный клиентский модуль RichLauncher 1.6.0 (совместим с Fabric 1.20.x — 1.21.1).',
  authors: ['RichLauncher Team'],
  environment: 'client',
  entrypoints: {
    client: ['dev.richlauncher.richmod.RichModClient::init'],
  },
  icon: 'assets/richmod/icon.png',
}, null, 2), 'utf8'));

jar.addFile('META-INF/mods.toml', Buffer.from(`modLoader="javafml"
loaderVersion="[40,)"
license="MIT"
[[mods]]
modId="richmod"
version="1.6.0"
displayName="RichMod"
description='''Фирменный клиентский модуль RichLauncher 1.6.0.'''
`, 'utf8'));

const markIcon = path.join(root, 'src/assets/branding/richlauncher-mark.png');
if (fs.existsSync(markIcon)) {
  jar.addFile('assets/richmod/icon.png', fs.readFileSync(markIcon));
}

const outAssetJar = path.join(root, 'src/assets/mods/RichMod-1.6.0.jar');
jar.writeZip(outAssetJar);
console.log('[OK] Пересобран RichMod-1.6.0.jar');

// Find and replace any existing RichMod-1.6.0.jar in user data / gameDirectory
const searchRoots = [
  path.join(process.env.APPDATA || '', '.richlauncher'),
  path.join(process.env.APPDATA || '', 'RichLauncher'),
  'D:\\',
];
try {
  const settingsFile = path.join(process.env.APPDATA || '', 'RichLauncher', 'settings.json');
  if (fs.existsSync(settingsFile)) {
    const st = JSON.parse(fs.readFileSync(settingsFile, 'utf8'));
    if (st.gameDirectory) searchRoots.unshift(st.gameDirectory);
  }
} catch {}

function updateExistingCopies(dir, depth) {
  if (depth > 5 || !dir || !fs.existsSync(dir)) return;
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const ent of entries) {
    const p = path.join(dir, ent.name);
    if (ent.isFile() && ent.name === 'RichMod-1.6.0.jar' && p !== outAssetJar) {
      fs.copyFileSync(outAssetJar, p);
      console.log('[OK] Обновлена копия мода:', p);
    } else if (ent.isDirectory() && !['Windows', '$Recycle.Bin', 'node_modules', 'dist'].includes(ent.name)) {
      updateExistingCopies(p, depth + 1);
    }
  }
}
for (const r of [...new Set(searchRoots)]) {
  updateExistingCopies(r, 0);
}