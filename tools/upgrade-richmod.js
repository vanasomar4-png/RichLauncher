'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const AdmZip = require('adm-zip');

const root = 'D:\\RichLauncher_Base_130';

// 1. Update downloads count in modsService.js from 160000 to 1
{
  const msPath = path.join(root, 'src/main/mods/modsService.js');
  fs.writeFileSync(msPath + '.bak_upgrade_richmod', fs.readFileSync(msPath, 'utf8'), 'utf8');
  let ms = fs.readFileSync(msPath, 'utf8');
  ms = ms.replace('downloads: 160000,', 'downloads: 1,').replace('follows: 12500,', 'follows: 1,');
  fs.writeFileSync(msPath, ms, 'utf8');
  console.log('[OK] Обновлены счётчики в modsService.js');
}

// 2. Find javac.exe
function findJavac() {
  const candidates = [];
  const runtimesDir = path.join(process.env.APPDATA || '', '.richlauncher', 'runtimes');
  function walk(dir, depth) {
    if (depth > 4 || !fs.existsSync(dir)) return;
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(p, depth + 1);
      else if (ent.name.toLowerCase() === 'javac.exe') candidates.push(p);
    }
  }
  walk(runtimesDir, 0);
  if (process.env.JAVA_HOME) {
    const jh = path.join(process.env.JAVA_HOME, 'bin', 'javac.exe');
    if (fs.existsSync(jh)) candidates.push(jh);
  }
  return candidates[0] || null;
}

const javacPath = findJavac();
if (!javacPath) {
  console.error('javac.exe не найден');
  process.exit(1);
}

const buildTmp = path.join(root, 'tools', 'richmod_build2');
fs.rmSync(buildTmp, { recursive: true, force: true });
const pkgDir = path.join(buildTmp, 'src/dev/richlauncher/richmod');
fs.mkdirSync(pkgDir, { recursive: true });
fs.mkdirSync(path.join(buildTmp, 'classes'), { recursive: true });

// Keep RichModCore.java logic + add ClientModInitializer entrypoint hooking Fabric's HudRenderCallback via Proxy!
const coreJava = `package dev.richlauncher.richmod;

import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.util.ArrayList;
import java.util.List;

public final class RichModCore {
    public static final String MOD_ID = "richmod";
    public static final String VERSION = "1.6.0";
    private static boolean mapOpen = false;
    private static boolean mWasDown = false;
    private static final int MAP_RADIUS = 48;
    private static final int[] cachedColors = new int[(MAP_RADIUS * 2 + 1) * (MAP_RADIUS * 2 + 1)];
    private static long lastScanMs = 0L;

    public static void onRenderHud(Object drawContext) {
        try {
            Class<?> mcClass = findClass("net.minecraft.client.MinecraftClient", "net.minecraft.client.Minecraft");
            if (mcClass == null) return;
            Object mc = invokeStaticNoArg(mcClass, "getInstance", "m_91087_");
            if (mc == null) return;

            Object player = readField(mc, "player", "field_1724", "f_91074_");
            Object world = readField(mc, "world", "level", "field_1687", "f_91073_");
            Object textRenderer = readField(mc, "textRenderer", "font", "field_1772", "f_91062_");
            Object currentScreen = readField(mc, "currentScreen", "screen", "field_1755", "f_91080_");
            if (player == null || world == null || textRenderer == null || currentScreen != null) return;

            // Poll key M (GLFW_KEY_M = 77)
            Object window = readField(mc, "window", "field_1704", "f_91068_");
            if (window != null) {
                long handle = getWindowHandle(window);
                if (handle != 0L) {
                    boolean mDown = isKeyPressed(handle, 77);
                    if (mDown && !mWasDown) {
                        mapOpen = !mapOpen;
                    }
                    mWasDown = mDown;
                }
            }

            int fps = readIntField(mc, "currentFps", "fps", "field_1738", "f_91053_");
            double px = invokeDoubleNoArg(player, "getX", "m_20185_");
            double py = invokeDoubleNoArg(player, "getY", "m_20186_");
            double pz = invokeDoubleNoArg(player, "getZ", "m_20189_");
            float yaw = invokeFloatNoArg(player, "getYaw", "m_146908_");

            String dir = facingLabel(yaw);
            List<String> lines = new ArrayList<>();
            lines.add("\\u00A7a[RichMod]\\u00A7r FPS: \\u00A7f" + fps + "\\u00A7r | " + dir);
            lines.add(String.format("XYZ: \\u00A7f%.0f / %.0f / %.0f", px, py, pz));

            String armorLine = buildArmorSummary(player);
            if (!armorLine.isEmpty()) {
                lines.add(armorLine);
            }
            lines.add("\\u00A77[M] Карта: " + (mapOpen ? "\\u00A7aВКЛ" : "\\u00A78ВЫКЛ"));

            int boxW = 166;
            int boxH = 8 + lines.size() * 11;
            fillRect(drawContext, 6, 6, 6 + boxW, 6 + boxH, 0x99070D0B);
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
        if (now - lastScanMs > 450L) {
            lastScanMs = now;
            scanSurroundingBlocks(world, cx, cy, cz);
        }

        fillRect(ctx, x0 - 2, y0 - 14, x0 + mapW + 2, y0 + mapH + 2, 0xCC070D0B);
        fillRect(ctx, x0 - 2, y0 - 14, x0 + mapW + 2, y0 - 13, 0xFF7DE6B8);
        drawText(ctx, font, "\\u00A7aКарта мира [M] (" + cx + ", " + cz + ")", x0 + 2, y0 - 11, 0xFFEEF6F2);

        for (int dz = -MAP_RADIUS; dz <= MAP_RADIUS; dz++) {
            for (int dx = -MAP_RADIUS; dx <= MAP_RADIUS; dx++) {
                int idx = (dz + MAP_RADIUS) * size + (dx + MAP_RADIUS);
                int col = cachedColors[idx];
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
            Class<?> bpClass = findClass("net.minecraft.util.math.BlockPos$Mutable", "net.minecraft.core.BlockPos$MutableBlockPos");
            if (bpClass == null) return;
            Object pos = bpClass.getConstructor().newInstance();
            Method setPos = findMethod(bpClass, new String[]{"set", "m_122178_"}, int.class, int.class, int.class);
            Method getState = findMethod(world.getClass(), new String[]{"getBlockState", "m_8055_"}, bpClass.getSuperclass());
            if (setPos == null || getState == null) return;

            int size = MAP_RADIUS * 2 + 1;
            for (int dz = -MAP_RADIUS; dz <= MAP_RADIUS; dz++) {
                for (int dx = -MAP_RADIUS; dx <= MAP_RADIUS; dx++) {
                    int wx = cx + dx;
                    int wz = cz + dz;
                    int color = 0xFF1F2D27;
                    for (int y = Math.min(319, cy + 24); y >= Math.max(-64, cy - 24); y--) {
                        setPos.invoke(pos, wx, y, wz);
                        Object state = getState.invoke(world, pos);
                        if (state == null) continue;
                        String name = state.toString().toLowerCase();
                        if (name.contains("air") || name.contains("void_air") || name.contains("cave_air")) continue;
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
        else if (name.contains("sand") || name.contains("birch_planks")) base = 0xE2C97E;
        else if (name.contains("snow") || name.contains("ice")) base = 0xE8F4FA;
        else if (name.contains("stone") || name.contains("deepslate") || name.contains("andesite") || name.contains("cobble")) base = 0x7A8288;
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
            Method getArmorItems = findMethod(player.getClass(), new String[]{"getArmorItems", "m_6168_"});
            if (getArmorItems == null) return "";
            Iterable<?> items = (Iterable<?>) getArmorItems.invoke(player);
            StringBuilder sb = new StringBuilder();
            String[] tags = {"Б", "П", "Н", "Ш"};
            int idx = 0;
            for (Object stack : items) {
                if (stack != null) {
                    int maxD = invokeIntNoArg(stack, "getMaxDamage", "m_41776_");
                    int dmg = invokeIntNoArg(stack, "getDamage", "m_41773_");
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
            Method m = findMethod(ctx.getClass(), new String[]{"fill", "m_280509_"}, int.class, int.class, int.class, int.class, int.class);
            if (m != null) m.invoke(ctx, x1, y1, x2, y2, color);
        } catch (Throwable ignored) {}
    }

    private static void drawText(Object ctx, Object font, String text, int x, int y, int color) {
        try {
            Method m = findMethod(ctx.getClass(), new String[]{"drawTextWithShadow", "drawString", "m_280056_"}, font.getClass(), String.class, int.class, int.class, int.class);
            if (m != null) m.invoke(ctx, font, text, x, y, color);
        } catch (Throwable ignored) {}
    }

    private static long getWindowHandle(Object window) {
        try {
            Method m = findMethod(window.getClass(), new String[]{"getHandle", "m_85439_"});
            if (m != null) return ((Number) m.invoke(window)).longValue();
        } catch (Throwable ignored) {}
        return 0L;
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

const fabricInitJava = `package dev.richlauncher.richmod;

import java.lang.reflect.Field;
import java.lang.reflect.InvocationHandler;
import java.lang.reflect.Method;
import java.lang.reflect.Proxy;

public final class RichModFabricEntry implements InvocationHandler {
    @Override
    public Object invoke(Object proxy, Method method, Object[] args) throws Throwable {
        String name = method.getName();
        if ("onInitializeClient".equals(name)) {
            hookFabricHud();
            return null;
        }
        if ("onHudRender".equals(name) && args != null && args.length >= 1) {
            RichModCore.onRenderHud(args[0]);
            return null;
        }
        if ("toString".equals(name)) return "RichModClient";
        if ("hashCode".equals(name)) return System.identityHashCode(proxy);
        if ("equals".equals(name)) return proxy == (args != null && args.length > 0 ? args[0] : null);
        return null;
    }

    private static void hookFabricHud() {
        try {
            Class<?> cbClass = Class.forName("net.fabricmc.fabric.api.client.rendering.v1.HudRenderCallback");
            Field eventField = cbClass.getField("EVENT");
            Object eventObj = eventField.get(null);
            Method registerMethod = findRegisterMethod(eventObj.getClass());
            if (registerMethod == null) return;
            Object listener = Proxy.newProxyInstance(
                cbClass.getClassLoader(),
                new Class<?>[]{cbClass},
                new RichModFabricEntry()
            );
            registerMethod.invoke(eventObj, listener);
            System.out.println("[RichMod] Live HUD & World Map (key M) initialized on Fabric!");
        } catch (Throwable ignored) {
        }
    }

    private static Method findRegisterMethod(Class<?> cls) {
        for (Method m : cls.getMethods()) {
            if ("register".equals(m.getName()) && m.getParameterCount() == 1) {
                return m;
            }
        }
        return null;
    }

    public static Object createEntrypoint() {
        try {
            Class<?> initClass = Class.forName("net.fabricmc.api.ClientModInitializer");
            return Proxy.newProxyInstance(
                initClass.getClassLoader(),
                new Class<?>[]{initClass},
                new RichModFabricEntry()
            );
        } catch (Throwable t) {
            return new RichModFabricEntry();
        }
    }
}
`;

const f1 = path.join(pkgDir, 'RichModCore.java');
const f2 = path.join(pkgDir, 'RichModFabricEntry.java');
fs.writeFileSync(f1, coreJava, 'utf8');
fs.writeFileSync(f2, fabricInitJava, 'utf8');

execFileSync(javacPath, ['--release', '17', '-d', path.join(buildTmp, 'classes'), f1, f2], { windowsHide: true });

const jar = new AdmZip();
jar.addLocalFolder(path.join(buildTmp, 'classes'));
jar.addFile('fabric.mod.json', Buffer.from(JSON.stringify({
  schemaVersion: 1,
  id: 'richmod',
  version: '1.6.0',
  name: 'RichMod',
  description: 'Живой HUD (FPS, прочность брони, координаты) и интерактивная карта мира на клавишу M.',
  authors: ['RichLauncher Team'],
  environment: 'client',
  entrypoints: {
    client: ['dev.richlauncher.richmod.RichModFabricEntry::createEntrypoint'],
  },
  icon: 'assets/richmod/icon.png',
}, null, 2), 'utf8'));

const modsToml = [
  'modLoader="javafml"',
  'loaderVersion="[40,)"',
  'license="MIT"',
  '[[mods]]',
  'modId="richmod"',
  'version="1.6.0"',
  'displayName="RichMod"',
  'description=\'\'\'Живой HUD (FPS, прочность брони, координаты) и карта мира на клавишу M.\'\'\''
].join('\n');

jar.addFile('META-INF/mods.toml', Buffer.from(modsToml, 'utf8'));

const markIcon = path.join(root, 'src/assets/branding/richlauncher-mark.png');
if (fs.existsSync(markIcon)) {
  jar.addFile('assets/richmod/icon.png', fs.readFileSync(markIcon));
}

const outAssetJar = path.join(root, 'src/assets/mods/RichMod-1.6.0.jar');
fs.mkdirSync(path.dirname(outAssetJar), { recursive: true });
jar.writeZip(outAssetJar);

// Also update already-installed copy in 1.21.1-Fabric if present
const installedCopy = path.join(process.env.APPDATA || '', '.richlauncher', 'instances', '1.21.1-Fabric', 'mods', 'RichMod-1.6.0.jar');
if (fs.existsSync(path.dirname(installedCopy))) {
  fs.copyFileSync(outAssetJar, installedCopy);
  console.log('[OK] Обновлён установленный RichMod-1.6.0.jar в 1.21.1-Fabric!');
}

fs.rmSync(buildTmp, { recursive: true, force: true });
console.log('[OK] RichMod-1.6.0.jar пересобран с живым Fabric HUD и картой мира на M!');