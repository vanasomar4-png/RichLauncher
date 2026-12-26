import os
src = r'D:\RichLauncher_Base_130\source\src'

def dedupe(rel, blocks):
    path = os.path.join(src, rel)
    raw = open(path, 'rb').read().decode('utf-8')
    crlf = '\r\n' in raw
    text = raw.replace('\r\n', '\n')
    for block in blocks:
        first = text.find(block)
        if first < 0:
            print('  (block missing)', rel, repr(block[:50]))
            continue
        second = text.find(block, first + len(block))
        removed = 0
        while second >= 0:
            start = second - 1 if second > 0 and text[second - 1] == '\n' and not block.endswith('\n') else second
            text = text[:start] + text[second + len(block):]
            removed += 1
            second = text.find(block, first + len(block))
        print(rel, 'removed duplicates:', removed, repr(block[:40]))
    if crlf:
        text = text.replace('\n', '\r\n')
    open(path, 'wb').write(text.encode('utf-8'))

dedupe('shared/channels.js', [
    "  builds: Object.freeze({\n    list: 'builds:list',\n    create: 'builds:create',\n    remove: 'builds:remove',\n    select: 'builds:select',\n  }),\n",
    "    backupsDirectory: 'content:backups-directory',\n",
])
dedupe('preload/preload.js', [
    "  builds: {\n    list: () => invoke(CHANNELS.builds.list),\n    create: (request) => invoke(CHANNELS.builds.create, request),\n    remove: (id) => invoke(CHANNELS.builds.remove, id),\n    select: (id) => invoke(CHANNELS.builds.select, id),\n  },\n",
    "    backupsDirectory: () => invoke(CHANNELS.content.backupsDirectory),\n",
])
dedupe('main/ipc/contentIpc.js', [
    "const { resolveInstanceName } = require('../builds/buildsService');\nconst { ensureBackupsDirectory } = require('../builds/worldBackup');\n",
    "  handle(CHANNELS.content.backupsDirectory, async () => {\n    const settings = await settingsService.getSettings();\n    return settings.selectedVersionId ? ensureBackupsDirectory(await resolveInstanceName(settings)) : null;\n  });\n",
])
dedupe('main/settings/settingsService.js', [
    "    selectedBuildId: null,\n    backupWorlds: true,\n    backupKeep: 5,\n",
    "  if (input.selectedBuildId === null || (typeof input.selectedBuildId === 'string' && /^build-[a-f0-9]{8}$/.test(input.selectedBuildId))) {\n    result.selectedBuildId = input.selectedBuildId;\n  }\n  if (typeof input.backupWorlds === 'boolean') {\n    result.backupWorlds = input.backupWorlds;\n  }\n  result.backupKeep = intInRange(input.backupKeep, 1, 20, result.backupKeep);",
])
