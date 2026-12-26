import sys, os
src = r'D:\RichLauncher_Base_130\source\src\renderer'

def patch(rel, pairs):
    path = os.path.join(src, rel)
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

patch('js/core/themedImages.js', [
    ("const WORDMARK_URL = assetUrl('branding/wordmark-transparent.png');",
     "const WORDMARK_URL = assetUrl('branding/wordmark-transparent.png');\nconst ROBOT_URL = assetUrl('ui/items/ai-robot.png');"),
    ("const BRAND_HUE = 154;", "const BRAND_HUE = 154;\nconst ROBOT_HUE = 145;"),
    ("  const baseHue = mode === 'grass' ? GRASS_HUE : BRAND_HUE;",
     "  const baseHue = { grass: GRASS_HUE, robot: ROBOT_HUE, brand: BRAND_HUE }[mode];"),
    ("    // Grass: only the green pixels (the dirt stays brown). Logo: everything that has any colour.\n    const affected = mode === 'grass' ? hue >= 55 && hue <= 180 && saturation > 0.15 : saturation > 0.08;",
     "    // Grass and robot: only the green pixels (the dirt stays brown, the antenna yellow). Logo: every colour.\n    const affected = mode === 'brand' ? saturation > 0.08 : hue >= 55 && hue <= 180 && saturation > 0.15;"),
    ("    root.style.removeProperty('--grass-item');\n    setSource",
     "    root.style.removeProperty('--grass-item');\n    root.style.removeProperty('--robot-item');\n    setSource"),
    ("    const [big, item, mark, wordmark] = await Promise.all([",
     "    const [big, item, mark, wordmark, robot] = await Promise.all(["),
    ("      recolor(WORDMARK_URL, 'brand', tone),\n    ]);",
     "      recolor(WORDMARK_URL, 'brand', tone),\n      recolor(ROBOT_URL, 'robot', tone),\n    ]);"),
    ("    root.style.setProperty('--grass-item', `url(\"${item}\")`);",
     "    root.style.setProperty('--grass-item', `url(\"${item}\")`);\n    root.style.setProperty('--robot-item', `url(\"${robot}\")`);"),
])

patch('css/base.css', [(
    '.mc-icon--ai-robot { --item: url("../../../assets/ui/items/ai-robot.png"); }',
    '.mc-icon--ai-robot { --item: var(--robot-item, url("../../../assets/ui/items/ai-robot.png")); }',
)])
