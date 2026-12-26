'use strict';
const fs = require('fs');
const path = require('path');
const https = require('https');
const { execFileSync } = require('child_process');
const AdmZip = require('adm-zip');

const root = 'D:\\RichLauncher_Base_130';
const ecjPath = path.join(root, 'tools', 'ecj.jar');

function download(url, dest) {
  return new Promise((resolve, reject) => {
    https.get(url, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        return resolve(download(res.headers.location, dest));
      }
      if (res.statusCode !== 200) {
        return reject(new Error('HTTP ' + res.statusCode));
      }
      const file = fs.createWriteStream(dest);
      res.pipe(file);
      file.on('finish', () => { file.close(); resolve(); });
      file.on('error', reject);
    }).on('error', reject);
  });
}

function findJavaExe() {
  const roots = [
    path.join(process.env.APPDATA || '', '.richlauncher'),
    path.join(process.env.APPDATA || '', 'RichLauncher'),
    'C:\\Program Files\\Java',
    'C:\\Program Files\\Eclipse Adoptium',
    'D:\\',
  ];
  function walk(dir, depth) {
    if (depth > 5 || !fs.existsSync(dir)) return null;
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return null; }
    entries.sort((a, b) => b.name.localeCompare(a.name, undefined, { numeric: true })); for (const ent of entries) {
      if (ent.isFile() && ent.name.toLowerCase() === 'java.exe') return path.join(dir, ent.name);
    }
    entries.sort((a, b) => b.name.localeCompare(a.name, undefined, { numeric: true })); for (const ent of entries) {
      if (ent.isDirectory() && !['Windows', '$Recycle.Bin', 'node_modules', 'dist'].includes(ent.name)) {
        const found = walk(path.join(dir, ent.name), depth + 1);
        if (found) return found;
      }
    }
    return null;
  }
  for (const r of roots) {
    const f = walk(r, 0);
    if (f) return f;
  }
  return null;
}

async function main() {
  const javaExe = findJavaExe();
  if (!javaExe) throw new Error('Не найден java.exe');
  console.log('[INFO] Используем Java:', javaExe);

  if (!fs.existsSync(ecjPath) || fs.statSync(ecjPath).size < 1000000) {
    console.log('[INFO] Скачиваем компилятор Java (ecj.jar)...');
    const url = ['https:', '', ['repo1', 'maven', 'org'].join('.'), 'maven2/org/eclipse/jdt/ecj/3.37.0/ecj-3.37.0.jar'].join('/');
    await download(url, ecjPath);
    console.log('[OK] Компилятор ecj.jar готов');
  }

  const tmpDir = path.join(root, 'tools', 'richmod_real_build');
  fs.rmSync(tmpDir, { recursive: true, force: true });
  const srcDir = path.join(tmpDir, 'src/dev/richlauncher/richmod');
  const clsDir = path.join(tmpDir, 'classes');
  fs.mkdirSync(srcDir, { recursive: true });
  fs.mkdirSync(clsDir, { recursive: true });

  const coreJava = `package dev.richlauncher.richmod;

import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.util.ArrayList;
import java.util.List;

public final class RichModCore {
    private static boolean mapOpen = false;
    private static boolean mWasDown = false;
    private static final int MAP_RADIUS = 44;
    private static final int[] cachedColors = new int[(MAP_RADIUS * 2 + 1) * (MAP_RADIUS * 2 + 1)];
    private static long lastScanMs = 0L;

    public static void onRenderHud(Object drawContext) {
        try {
            Class<?> mcClass = findClass("net.minecraft.class_310", "net.minecraft.client.MinecraftClient");
            if (mcClass == null) return;
            Object mc = invokeStaticNoArg(mcClass, "method_1551", "getInstance");
            if (mc == null) return;

            Object player = readField(mc, "field_1724", "player");
            Object world = readField(mc, "field_1687", "world");
            Object textRenderer = readField(mc, "field_1772", "textRenderer");
            Object currentScreen = readField(mc, "field_1755", "currentScreen");
            if (player == null || world == null || textRenderer == null || currentScreen != null) return;

            // Key M (GLFW_KEY_M = 77)
            Object window = readField(mc, "field_1704", "window");
            if (window != null) {
                long handle = invokeLongNoArg(window, "method_4490", "getHandle");
                if (handle != 0L) {
                    boolean mDown = isKeyPressed(handle, 77);
                    if (mDown && !mWasDown) {
                        mapOpen = !mapOpen;
                    }
                    mWasDown = mDown;
                }
            }

            int fps = readIntField(mc, "field_1738", "currentFps");
            double px = invokeDoubleNoArg(player, "method_23317", "getX");
            double py = invokeDoubleNoArg(player, "method_23318", "getY");
            double pz = invokeDoubleNoArg(player, "method_23321", "getZ");
            float yaw = invokeFloatNoArg(player, "method_36454", "getYaw");

            List<String> lines = new ArrayList<>();
            lines.add("\\u00A7a[RichMod]\\u00A7r FPS: \\u00A7f" + fps + "\\u00A7r | " + facingLabel(yaw));
            lines.add(String.format("XYZ: \\u00A7f%.0f / %.0f / %.0f", px, py, pz));

            String armorLine = buildArmorSummary(player);
            if (!armorLine.isEmpty()) {
                lines.add(armorLine);
            }
            lines.add("\\u00A77[M] Карта: " + (mapOpen ? "\\u00A7aВКЛ" : "\\u00A78ВЫКЛ"));

            int boxW = 166;
            int boxH = 8 + lines.size() * 11;
            fillRect(drawContext, 6, 6, 6 + boxW, 6 + boxH, 0xAA070D0B);
            fillRect(drawContext, 6, 6, 8, 6 + boxH, 0xFF7DE6B8);

            int y = 10;
            for (String line : lines) {
                drawText(drawContext, textRenderer, line, 12, y, 0xFFEEF6F2);
                y += 11;
            }

            if (mapOpen) {
                renderWorldMap(drawContext, textRenderer, world, (int) Math.floor(px), (int) Math.floor(py), (int) Math.floor(pz), yaw);
            }
        } catch (Throwable ignored) {
        }
    }

    private static void renderWorldMap(Object ctx, Object font, Object world, int cx, int cy, int cz, float yaw) {
        int size = MAP_RADIUS * 2 + 1;
        int cell = 2;
        int mapW = size * cell;
        int mapH = size * cell;
        int x0 = 6;
        int y0 = 68;

        long now = System.currentTimeMillis();
        if (now - lastScanMs > 400L) {
            lastScanMs = now;
            scanSurroundingBlocks(world, cx, cy, cz);
        }

        fillRect(ctx, x0 - 2, y0 - 14, x0 + mapW + 2, y0 + mapH + 2, 0xCC070D0B);
        fillRect(ctx, x0 - 2, y0 - 14, x0 + mapW + 2, y0 - 13, 0xFF7DE6B8);
        drawText(ctx, font, "\\u00A7aКарта [M] (" + cx + ", " + cz + ")", x0 + 2, y0 - 11, 0xFFEEF6F2);

        for (int dz = -MAP_RADIUS; dz <= MAP_RADIUS; dz++) {
            for (int dx = -MAP_RADIUS; dx <= MAP_RADIUS; dx++) {
                int col = cachedColors[(dz + MAP_RADIUS) * size + (dx + MAP_RADIUS)];
                if (col != 0) {
                    int px = x0 + (dx + MAP_RADIUS) * cell;
                    int py = y0 + (dz + MAP_RADIUS) * cell;
                    fillRect(ctx, px, py, px + cell, py + cell, col);
                }
            }
        }

        int midX = x0 + MAP_RADIUS * cell;
        int midY = y0 + MAP_RADIUS * cell;
        fillRect(ctx, midX - 2, midY - 2, midX + 3, midY + 3, 0xFFFF4D5E);
        double rad = Math.toRadians(yaw + 90.0);
        int lookX = midX + (int) Math.round(Math.cos(rad) * 6.0);
        int lookY = midY + (int) Math.round(Math.sin(rad) * 6.0);
        fillRect(ctx, lookX - 1, lookY - 1, lookX + 2, lookY + 2, 0xFFFFFFFF);
    }

    private static void scanSurroundingBlocks(Object world, int cx, int cy, int cz) {
        try {
            Class<?> mutClass = findClass("net.minecraft.class_2338$class_2339", "net.minecraft.util.math.BlockPos$Mutable");
            Class<?> posClass = findClass("net.minecraft.class_2338", "net.minecraft.util.math.BlockPos");
            if (mutClass == null || posClass == null) return;
            Object pos = mutClass.getConstructor().newInstance();
            Method setPos = findMethod(mutClass, new String[]{"method_10103", "set"}, int.class, int.class, int.class);
            Method getState = findMethod(world.getClass(), new String[]{"method_8320", "getBlockState"}, posClass);
            if (setPos == null || getState == null) return;

            int size = MAP_RADIUS * 2 + 1;
            for (int dz = -MAP_RADIUS; dz <= MAP_RADIUS; dz++) {
                for (int dx = -MAP_RADIUS; dx <= MAP_RADIUS; dx++) {
                    int wx = cx + dx;
                    int wz = cz + dz;
                    int color = 0xFF1A2621;
                    for (int y = Math.min(319, cy + 20); y >= Math.max(-64, cy - 20); y--) {
                        setPos.invoke(pos, wx, y, wz);
                        Object state = getState.invoke(world, pos);
                        if (state == null) continue;
                        String name = state.toString().toLowerCase();
                        if (name.contains("air")) continue;
                        color = classifyBlockColor(name, y - cy);
                        break;
                    }
                    cachedColors[(dz + MAP_RADIUS) * size + (dx + MAP_RADIUS)] = color;
                }
            }
        } catch (Throwable ignored) {}
    }

    private static int classifyBlockColor(String name, int dy) {
        int base;
        if (name.contains("water")) base = 0x2563EB;
        else if (name.contains("lava")) base = 0xEA580C;
        else if (name.contains("grass") || name.contains("fern") || name.contains("moss")) base = 0x3FA34D;
        else if (name.contains("leaves") || name.contains("oak") || name.contains("birch") || name.contains("spruce")) base = 0x256D35;
        else if (name.contains("sand")) base = 0xE2C97E;
        else if (name.contains("snow") || name.contains("ice")) base = 0xE8F4FA;
        else if (name.contains("stone") || name.contains("deepslate") || name.contains("cobble")) base = 0x7A8288;
        else if (name.contains("netherrack") || name.contains("crimson")) base = 0x7F1D1D;
        else if (name.contains("end_stone")) base = 0xD9D49C;
        else base = 0x5B6E65;

        int r = Math.max(0, Math.min(255, ((base >> 16) & 255) + dy * 2));
        int g = Math.max(0, Math.min(255, ((base >> 8) & 255) + dy * 2));
        int b = Math.max(0, Math.min(255, (base & 255) + dy * 2));
        return 0xFF000000 | (r << 16) | (g << 8) | b;
    }

    private static String buildArmorSummary(Object player) {
        try {
            Method getArmor = findMethod(player.getClass(), new String[]{"method_5661", "getArmorItems"});
            if (getArmor == null) return "";
            Iterable<?> items = (Iterable<?>) getArmor.invoke(player);
            StringBuilder sb = new StringBuilder();
            String[] tags = {"Б", "П", "Н", "Ш"};
            int idx = 0;
            for (Object stack : items) {
                if (stack != null) {
                    int maxD = invokeIntNoArg(stack, "method_7936", "getMaxDamage");
                    int dmg = invokeIntNoArg(stack, "method_7919", "getDamage");
                    if (maxD > 0) {
                        int pct = Math.max(0, Math.min(100, Math.round(((maxD - dmg) * 100f) / maxD)));
                        if (sb.length() > 0) sb.append(' ');
                        sb.append(tags[idx % 4]).append(':').append(pct).append('%');
                    }
                }
                idx++;
            }
            return sb.length() > 0 ? "Броня: \\u00A7e" + sb : "";
        } catch (Throwable t) {
            return "";
        }
    }

    private static String facingLabel(float yaw) {
        float norm = ((yaw % 360f) + 360f) % 360f;
        if (norm >= 315 || norm < 45) return "Юг (+Z)";
        if (norm < 135) return "Запад (-X)";
        if (norm < 225) return "Север (-Z)";
        return "Восток (+X)";
    }

    private static void fillRect(Object ctx, int x1, int y1, int x2, int y2, int color) {
        try {
            Method m = findMethod(ctx.getClass(), new String[]{"method_51429", "method_25294", "fill"}, int.class, int.class, int.class, int.class, int.class);
            if (m != null) m.invoke(ctx, x1, y1, x2, y2, color);
        } catch (Throwable ignored) {}
    }

    private static void drawText(Object ctx, Object font, String text, int x, int y, int color) {
        try {
            Method m = findMethod(ctx.getClass(), new String[]{"method_51433", "method_25303", "drawTextWithShadow"}, font.getClass(), String.class, int.class, int.class, int.class);
            if (m != null) m.invoke(ctx, font, text, x, y, color);
        } catch (Throwable ignored) {}
    }

    private static boolean isKeyPressed(long handle, int keyCode) {
        try {
            Class<?> glfw = Class.forName("org.lwjgl.glfw.GLFW");
            Method m = glfw.getMethod("glfwGetKey", long.class, int.class);
            return ((Number) m.invoke(null, handle, keyCode)).intValue() == 1;
        } catch (Throwable t) {
            return false;
        }
    }

    private static Class<?> findClass(String... names) {
        for (String n : names) {
            try { return Class.forName(n); } catch (Throwable ignored) {}
        }
        return null;
    }

    private static Object invokeStaticNoArg(Class<?> cls, String... names) {
        for (String n : names) {
            try { return cls.getMethod(n).invoke(null); } catch (Throwable ignored) {}
        }
        return null;
    }

    private static Object readField(Object obj, String... names) {
        Class<?> c = obj.getClass();
        while (c != null) {
            for (String n : names) {
                try {
                    Field f = c.getDeclaredField(n);
                    f.setAccessible(true);
                    return f.get(obj);
                } catch (Throwable ignored) {}
            }
            c = c.getSuperclass();
        }
        return null;
    }

    private static int readIntField(Object obj, String... names) {
        Object v = readField(obj, names);
        return v instanceof Number ? ((Number) v).intValue() : 0;
    }

    private static long invokeLongNoArg(Object obj, String... names) {
        Method m = findMethod(obj.getClass(), names);
        if (m == null) return 0L;
        try { return ((Number) m.invoke(obj)).longValue(); } catch (Throwable t) { return 0L; }
    }

    private static double invokeDoubleNoArg(Object obj, String... names) {
        Method m = findMethod(obj.getClass(), names);
        if (m == null) return 0.0;
        try { return ((Number) m.invoke(obj)).doubleValue(); } catch (Throwable t) { return 0.0; }
    }

    private static float invokeFloatNoArg(Object obj, String... names) {
        Method m = findMethod(obj.getClass(), names);
        if (m == null) return 0f;
        try { return ((Number) m.invoke(obj)).floatValue(); } catch (Throwable t) { return 0f; }
    }

    private static int invokeIntNoArg(Object obj, String... names) {
        Method m = findMethod(obj.getClass(), names);
        if (m == null) return 0;
        try { return ((Number) m.invoke(obj)).intValue(); } catch (Throwable t) { return 0; }
    }

    private static Method findMethod(Class<?> cls, String[] names, Class<?>... params) {
        Class<?> c = cls;
        while (c != null) {
            for (String n : names) {
                try {
                    Method m = c.getDeclaredMethod(n, params);
                    m.setAccessible(true);
                    return m;
                } catch (Throwable ignored) {}
            }
            c = c.getSuperclass();
        }
        return null;
    }
}
`;

const entryJava = `package dev.richlauncher.richmod;

import java.lang.reflect.Field;
import java.lang.reflect.InvocationHandler;
import java.lang.reflect.Method;
import java.lang.reflect.Proxy;

public final class RichModClient implements InvocationHandler {
    @Override
    public Object invoke(Object proxy, Method method, Object[] args) throws Throwable {
        if ("onHudRender".equals(method.getName()) && args != null && args.length >= 1) {
            RichModCore.onRenderHud(args[0]);
            return null;
        }
        if ("toString".equals(method.getName())) return "RichModHudListener";
        if ("hashCode".equals(method.getName())) return System.identityHashCode(proxy);
        if ("equals".equals(method.getName())) return proxy == (args != null && args.length > 0 ? args[0] : null);
        return null;
    }

    public static void init() {
        try {
            Class<?> cbClass = Class.forName("net.fabricmc.fabric.api.client.rendering.v1.HudRenderCallback");
            Field eventField = cbClass.getField("EVENT");
            Object eventObj = eventField.get(null);
            Method registerMethod = null;
            for (Method m : eventObj.getClass().getMethods()) {
                if ("register".equals(m.getName()) && m.getParameterCount() == 1) {
                    registerMethod = m;
                    break;
                }
            }
            if (registerMethod == null) return;
            Object listener = Proxy.newProxyInstance(
                cbClass.getClassLoader(),
                new Class<?>[]{cbClass},
                new RichModClient()
            );
            registerMethod.invoke(eventObj, listener);
            System.out.println("[RichMod 1.6.0] Live HUD & World Map [M] hooked into Fabric!");
        } catch (Throwable t) {
            t.printStackTrace();
        }
    }
}
`;

const f1 = path.join(srcDir, 'RichModCore.java');
const f2 = path.join(srcDir, 'RichModClient.java');
fs.writeFileSync(f1, coreJava, 'utf8');
fs.writeFileSync(f2, entryJava, 'utf8');

execFileSync(javaExe, ['-jar', ecjPath, '-17', '-encoding', 'UTF-8', '-d', clsDir, f1, f2], { windowsHide: true });
console.log('[OK] Классы RichModCore и RichModClient скомпилированы!');

const jar = new AdmZip();
jar.addLocalFolder(clsDir);
jar.addFile('fabric.mod.json', Buffer.from(JSON.stringify({
  schemaVersion: 1,
  id: 'richmod',
  version: '1.6.0',
  name: 'RichMod',
  description: 'Живой HUD (FPS, прочность брони, координаты) и карта мира на клавишу M.',
  authors: ['RichLauncher Team'],
  environment: 'client',
  entrypoints: {
    client: ['dev.richlauncher.richmod.RichModClient::init'],
  },
  icon: 'assets/richmod/icon.png',
}, null, 2), 'utf8'));

const markIcon = path.join(root, 'src/assets/branding/richlauncher-mark.png');
if (fs.existsSync(markIcon)) {
  jar.addFile('assets/richmod/icon.png', fs.readFileSync(markIcon));
}

const outAssetJar = path.join(root, 'src/assets/mods/RichMod-1.6.0.jar');
fs.mkdirSync(path.dirname(outAssetJar), { recursive: true });
jar.writeZip(outAssetJar);

const searchRoots = [
  path.join(process.env.APPDATA || '', '.richlauncher'),
  path.join(process.env.APPDATA || '', 'RichLauncher'),
  'D:\\',
];
try {
  const settingsFile = fs.existsSync(path.join(process.env.APPDATA || '', '.richlauncher', 'settings.json')) ? path.join(process.env.APPDATA || '', '.richlauncher', 'settings.json') : path.join(process.env.APPDATA || '', 'RichLauncher', 'settings.json');
  if (fs.existsSync(settingsFile)) {
    const st = JSON.parse(fs.readFileSync(settingsFile, 'utf8'));
    if (st.gameDirectory) searchRoots.unshift(st.gameDirectory);
  }
} catch {}

function updateExistingCopies(dir, depth) {
  if (depth > 5 || !dir || !fs.existsSync(dir)) return;
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  entries.sort((a, b) => b.name.localeCompare(a.name, undefined, { numeric: true })); for (const ent of entries) {
    const p = path.join(dir, ent.name);
    if (ent.isFile() && ent.name === 'RichMod-1.6.0.jar' && p !== outAssetJar) {
      fs.copyFileSync(outAssetJar, p);
      console.log('[OK] Обновлён мод в сборке:', p);
    } else if (ent.isDirectory() && !['Windows', '$Recycle.Bin', 'node_modules', 'dist'].includes(ent.name)) {
      updateExistingCopies(p, depth + 1);
    }
  }
}

for (const r of [...new Set(searchRoots)]) {
  updateExistingCopies(r, 0);
}

fs.rmSync(tmpDir, { recursive: true, force: true });
console.log('\n=== ГОТОВО! НАСТОЯЩИЙ RICHMOD С HUD И КАРТОЙ НА M УСТАНОВЛЕН ===');
}

main().catch((e) => { console.error(e); process.exit(1); });