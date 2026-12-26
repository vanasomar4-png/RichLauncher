path = r'D:\RichLauncher_Base_130\source\src\renderer\js\pages\homePage.js'
raw = open(path, 'rb').read().decode('utf-8')
crlf = '\r\n' in raw
text = raw.replace('\r\n', '\n')
old = 'function selectedBuildName(state.settings, versionId) {'
assert text.count(old) == 1
text = text.replace(old, 'function selectedBuildName(settings, versionId) {')
if crlf:
    text = text.replace('\n', '\r\n')
open(path, 'wb').write(text.encode('utf-8'))
print('fixed')
