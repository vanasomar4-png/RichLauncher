import sys, os
base = r'D:\RichLauncher_Base_130\source\src\renderer'

def patch(rel, pairs):
    path = os.path.join(base, rel)
    raw = open(path, 'rb').read().decode('utf-8')
    crlf = '\r\n' in raw
    text = raw.replace('\r\n', '\n')
    for old, new in pairs:
        if text.count(old) != 1:
            sys.exit(f'{rel}: expected one match, got {text.count(old)} for {old[:70]!r}')
        text = text.replace(old, new)
    if crlf:
        text = text.replace('\n', '\r\n')
    open(path, 'wb').write(text.encode('utf-8'))
    print('patched', rel)

patch('css/components.css', [(
    '  background: url("../../../assets/ui/surfaces/panel-launch.png") center / 100% 100% no-repeat;\n  z-index: -1;',
    '  background: url("../../../assets/ui/surfaces/panel-launch.png") center / 100% 100% no-repeat;\n  /* The picture is green: the theme turns its hue to the accent colour. */\n  filter: hue-rotate(var(--panel-hue, 0deg)) saturate(var(--panel-saturate, 1));\n  z-index: -1;',
)])

patch('js/core/appearance.js', [
    ("  '--color-text', '--color-text-soft', '--color-text-muted', '--color-text-on-accent', '--color-success', '--shadow-glow',\n];",
     "  '--color-text', '--color-text-soft', '--color-text-muted', '--color-text-on-accent', '--color-success', '--shadow-glow',\n  '--panel-hue', '--panel-saturate',\n];"),
    ("  set('--accent-rgb', rgbText(accent));\n",
     "  set('--accent-rgb', rgbText(accent));\n  // The launch panel is a green picture (hue about 154): turn it towards the accent hue.\n  set('--panel-hue', `${Math.round(hue - 154)}deg`);\n  set('--panel-saturate', String(clamp(accentSaturation / 0.7, 0.15, 1.2).toFixed(2)));\n"),
])
