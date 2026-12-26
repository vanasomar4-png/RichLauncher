import re, os, sys, glob, colorsys

src = r'D:\RichLauncher_Base_130\source\src'

def patch(rel, pairs, regexes=()):
    path = os.path.join(src, rel)
    raw = open(path, 'rb').read().decode('utf-8')
    crlf = '\r\n' in raw
    text = raw.replace('\r\n', '\n')
    for old, new in pairs:
        if text.count(old) != 1:
            sys.exit(f'{rel}: expected one match, got {text.count(old)} for {old[:70]!r}')
        text = text.replace(old, new)
    for pattern, new in regexes:
        text, n = re.subn(pattern, new, text, flags=re.S)
        if n != 1:
            sys.exit(f'{rel}: regex matched {n} times: {pattern[:60]!r}')
    if crlf:
        text = text.replace('\n', '\r\n')
    open(path, 'wb').write(text.encode('utf-8'))
    print('patched', rel)

# ---- 1. Remove "close the launcher when the game starts" ----
patch('main/minecraft/gameService.js', [
    ("const { app } = require('electron');\n", ""),
    ("const CLOSE_LAUNCHER_DELAY_MS = 3000;\n", ""),
], regexes=[(
    r"  // Friends need the launcher: it carries the world to them.*?\n  if \(settings\.closeLauncherOnLaunch && !settings\.friendsServerUrl\) \{.*?\n  \} else if \(settings\.hideLauncherOnLaunch \|\| settings\.closeLauncherOnLaunch\) \{",
    "  if (settings.hideLauncherOnLaunch) {",
)])

patch('main/settings/settingsService.js', [
    ("    closeLauncherOnLaunch: false,\n", ""),
    ("  if (typeof input.closeLauncherOnLaunch === 'boolean') {\n    result.closeLauncherOnLaunch = input.closeLauncherOnLaunch;\n  }\n", ""),
])

patch('renderer/js/pages/settingsPage.js', [
    ("  const closeToggle = createToggle({ label: 'Закрывать лаунчер при запуске игры', checked: false, onChange: (value) => saveAndToast({ closeLauncherOnLaunch: value }) });\n", ""),
    ("    closeToggle.querySelector('input').checked = settings.closeLauncherOnLaunch;\n", ""),
], regexes=[(
    r"      row\(\n        'Закрывать лаунчер полностью',.*?        closeToggle,\n      \),\n",
    "",
)])

patch('renderer/js/components/assistant.js', [], regexes=[(
    r"    id: 'close',.*?    routes: \['settings'\],\n",
    """    id: 'close',
    title: 'Спрятать лаунчер при игре',
    keywords: ['скрыва', 'трей', 'свернут', 'после запуска', 'при запуске', 'спрятать'],
    answer: [
      'Настройки → «Игра» → «Поведение»: лаунчер может прятаться в трей, пока идёт игра, и открываться снова после выхода из неё.',
      'Если настроен сервер друзей, лаунчер всё равно нужен работающим: через него друзья заходят в твой мир. Закрыть его насовсем можно через значок в трее.',
    ],
    routes: ['settings'],
""",
)])

# ---- 2. Greenish literals -> colours derived from the accent (so every theme recolours them) ----
KEEP = {'#3fe06a', '63, 224, 106'}  # the green "online" dot is a status colour, not a theme colour
BASE_SATURATION = 0.70  # saturation of the default accent #a8f0d0

def to_hsl(r, g, b):
    h, l, s = colorsys.rgb_to_hls(r / 255, g / 255, b / 255)
    return h * 360, s, l

def themed(r, g, b, alpha=None):
    h, s, l = to_hsl(r, g, b)
    if not (95 <= h <= 200 and s >= 0.08):
        return None
    k = round(s / BASE_SATURATION, 3)
    tail = f' / {alpha}' if alpha is not None else ''
    return f'hsl(from var(--color-accent) h calc(s * {k}) {round(l * 100, 1)}%{tail})'

css_dir = os.path.join(src, 'renderer', 'css')
total = 0
for path in glob.glob(os.path.join(css_dir, '*.css')):
    name = os.path.basename(path)
    if name in ('tokens.css', 'style.css', 'content.css'):
        continue
    raw = open(path, 'rb').read().decode('utf-8')
    crlf = '\r\n' in raw
    text = raw.replace('\r\n', '\n')
    count = 0

    def hex_sub(m):
        global count
        value = m.group(0).lower()
        if value in KEEP:
            return m.group(0)
        r, g, b = int(value[1:3], 16), int(value[3:5], 16), int(value[5:7], 16)
        out = themed(r, g, b)
        if out:
            count += 1
            return out
        return m.group(0)

    def rgba_sub(m):
        global count
        r, g, b, a = int(m.group(1)), int(m.group(2)), int(m.group(3)), m.group(4)
        if f'{r}, {g}, {b}' in KEEP:
            return m.group(0)
        out = themed(r, g, b, a)
        if out:
            count += 1
            return out
        return m.group(0)

    new = re.sub(r'#[0-9a-fA-F]{6}(?![0-9a-fA-F])', hex_sub, text)
    new = re.sub(r'rgba\(\s*(\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\s*\)', rgba_sub, new)
    if new != text:
        if crlf:
            new = new.replace('\n', '\r\n')
        open(path, 'wb').write(new.encode('utf-8'))
        print('themed', name, count)
        total += count
print('total colours converted:', total)
