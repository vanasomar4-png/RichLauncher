import sys
path = r'D:\RichLauncher_Base_130\source\src\renderer\js\pages\modsPage.js'
raw = open(path, 'rb').read().decode('utf-8')
crlf = '\r\n' in raw
text = raw.replace('\r\n', '\n')
TITLE = "versionTitle(context.versionId, { loader: context.detectedLoader, gameVersion: context.gameVersion })"
pairs = [
    ("import { errorMessage } from '../core/format.js';", "import { errorMessage, versionTitle } from '../core/format.js';", 1),
    ("h('strong', null, context.versionId),", f"h('strong', null, {TITLE}),", 1),
    ("`В сборке ${context.versionId} ", f"`В сборке ${{{TITLE}}} ", 2),
]
for old, new, expected in pairs:
    n = text.count(old)
    if n != expected:
        sys.exit(f'expected {expected}, got {n} for {old!r}')
    text = text.replace(old, new)
if crlf:
    text = text.replace('\n', '\r\n')
open(path, 'wb').write(text.encode('utf-8'))
print('ok')
