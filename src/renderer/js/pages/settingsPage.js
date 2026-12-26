import { api } from '../services/api.js';
import { h, icon } from '../core/dom.js';
import { errorMessage, formatGigabytes } from '../core/format.js';
import { store } from '../state/appStore.js';
import { saveSettings } from '../state/actions.js';
import { toast } from '../components/toast.js';
import { createSegmented, createToggle } from '../components/controls.js';
import { confirmDialog } from '../components/modal.js';
import { applyAppearance, applyBackgroundImage, THEME_PRESETS } from '../core/appearance.js';

const RAM_STEP_MB = 256;
const MIN_RAM_MB = 512;

const APPEARANCE_DEFAULTS = {
  accentPreset: 'emerald',
  accentColor: '#a8f0d0',
  customBackground: false,
  backgroundDim: 0,
  backgroundBlur: 0,
  uiScale: 100,
  cornerStyle: 'normal',
  motion: 'full',
  parallax: true,
  tooltips: true,
};

const START_PAGES = [
  { value: 'home', label: 'Главная' },
  { value: 'builds', label: 'Сборки' },
  { value: 'mods', label: 'Моды и ресурсы' },
  { value: 'friends', label: 'Друзья' },
  { value: 'skin', label: 'Скин' },
  { value: 'java', label: 'Java' },
  { value: 'settings', label: 'Настройки' },
];

/** A labelled slider row. `onInput` runs while dragging (live preview), `onChange` when released (save). */
function createSlider({ min, max, step, format, onInput, onChange, label }) {
  const input = h('input', { class: 'range', type: 'range', min: String(min), max: String(max), step: String(step), 'aria-label': label });
  const value = h('span', { class: 'ram-value slider-value' });
  function paint() {
    const current = Number(input.value);
    value.textContent = format(current);
    input.style.setProperty('--range-fill', `${((current - min) / (max - min)) * 100}%`);
  }
  input.addEventListener('input', () => {
    paint();
    onInput?.(Number(input.value));
  });
  input.addEventListener('change', () => onChange?.(Number(input.value)));
  return {
    element: h('div', { class: 'settings-row' }, h('div', { style: { flex: '1' } }, input), value),
    set(next) {
      input.value = String(next);
      paint();
    },
  };
}

/** A card with a title, a description and any content below. */
function card(title, description, ...children) {
  return h(
    'div',
    { class: 'surface settings-card' },
    title ? h('div', null, h('div', { class: 'settings-card__title' }, title), description ? h('div', { class: 'settings-card__desc' }, description) : null) : null,
    ...children,
  );
}

/** A row with a title and description on the left and a control on the right. */
function row(title, description, control) {
  return h('div', { class: 'settings-row' }, h('div', { class: 'settings-row__text' }, h('span', { class: 'settings-card__title' }, title), description ? h('span', { class: 'settings-card__desc' }, description) : null), control);
}

/** Settings page: Game, Appearance and Launcher. Every change is saved immediately; text fields save on blur. */
export function createSettingsPage() {
  const element = h('section', { class: 'page', 'aria-label': 'Настройки' });
  let activeTab = 'game';

  // ---------- Game ----------
  const ramValue = h('span', { class: 'ram-value' });
  const ramSlider = h('input', { class: 'range', type: 'range', min: String(MIN_RAM_MB), step: String(RAM_STEP_MB), 'aria-label': 'Оперативная память' });
  const ramHint = h('span', { class: 'settings-card__desc' });
  const gameDirectoryInput = h('input', { class: 'input input--readonly', readonly: true, 'aria-label': 'Папка игры' });
  const javaModeText = h('span', { class: 'settings-card__desc' });
  const jvmArgsInput = h('textarea', { class: 'textarea', rows: '3', spellcheck: 'false', placeholder: '-XX:+UseG1GC -XX:MaxGCPauseMillis=50', 'aria-label': 'Дополнительные аргументы JVM' });
  const resetFolderButton = h('button', { class: 'btn btn--ghost btn--compact', type: 'button', onclick: resetGameDirectory }, 'Вернуть папку по умолчанию');
  const dataDirectoryText = h('span', { class: 'mono text-muted', style: { fontSize: '12px', overflowWrap: 'anywhere' } });

  const hideToggle = createToggle({ label: 'Скрывать лаунчер при запуске игры', checked: false, onChange: (value) => saveAndToast({ hideLauncherOnLaunch: value }) });
  const autoSyncOptionsToggle = createToggle({ label: 'Автоприменять эталон управления к новым сборкам', checked: true, onChange: (value) => saveAndToast({ autoSyncOptions: value }) });
  const masterOptionsInfo = h('span', { class: 'settings-card__desc' }, 'Эталон ещё не сохранён.');
  const closeToggle = createToggle({ label: 'Закрывать лаунчер при запуске игры', checked: false, onChange: (value) => saveAndToast({ closeLauncherOnLaunch: value }) });
  const fullscreenToggle = createToggle({ label: 'Запускать игру на весь экран', checked: false, onChange: (value) => saveAndToast({ gameFullscreen: value }) });
  const widthInput = h('input', { class: 'input input--number', type: 'number', min: '0', max: '7680', step: '10', placeholder: 'Авто', 'aria-label': 'Ширина окна игры' });
  const heightInput = h('input', { class: 'input input--number', type: 'number', min: '0', max: '4320', step: '10', placeholder: 'Авто', 'aria-label': 'Высота окна игры' });
  const javaModeControl = createSegmented({
    options: [
      { value: 'auto', label: 'Авто' },
      { value: 'custom', label: 'Вручную' },
    ],
    value: 'auto',
    onChange: (mode) => saveAndToast({ javaMode: mode }),
  });

  const backupToggle = createToggle({ label: 'Копии миров при запуске игры', checked: true, onChange: (value) => saveAndToast({ backupWorlds: value }) });
  const backupKeepSelect = h(
    'select',
    { class: 'input input--select', 'aria-label': 'Сколько копий хранить', onchange: (event) => saveAndToast({ backupKeep: Number(event.target.value) }) },
    [1, 3, 5, 10, 20].map((count) => h('option', { value: String(count) }, String(count))),
  );
  const gpuControl = createSegmented({
    options: [
      { value: 'windows', label: 'Как в Windows' },
      { value: 'power', label: 'Встроенная' },
      { value: 'high', label: 'Дискретная' },
    ],
    value: 'windows',
    onChange: (value) => saveAndToast({ gpuPreference: value }),
  });
  const gpuList = h('span', { class: 'settings-card__desc' }, 'Определяю видеокарты…');
  api.system
    .gpus()
    .then((gpus) => {
      gpuList.textContent = gpus.length > 0 ? `Найдено: ${gpus.map((gpu) => gpu.name).join(' · ')}` : 'Видеокарты не определены.';
    })
    .catch(() => {
      gpuList.textContent = 'Не удалось определить видеокарты.';
    });

  ramSlider.addEventListener('input', () => renderRam(Number(ramSlider.value)));
  ramSlider.addEventListener('change', () => saveAndToast({ ramMb: Number(ramSlider.value) }));
  jvmArgsInput.addEventListener('blur', () => {
    if (jvmArgsInput.value !== (store.get().settings?.extraJvmArgs ?? '')) {
      saveAndToast({ extraJvmArgs: jvmArgsInput.value });
    }
  });
  for (const [input, key] of [[widthInput, 'gameWidth'], [heightInput, 'gameHeight']]) {
    input.addEventListener('change', () => saveAndToast({ [key]: Math.max(0, Math.round(Number(input.value) || 0)) }));
  }

  function renderRam(megabytes) {
    ramValue.textContent = formatGigabytes(megabytes);
    const max = Number(ramSlider.max);
    ramSlider.style.setProperty('--range-fill', `${((megabytes - MIN_RAM_MB) / (max - MIN_RAM_MB)) * 100}%`);
    ramHint.textContent = `Выделено ${megabytes} МБ из ${max} МБ установленной памяти. Рекомендуется 4–8 ГБ.`;
  }

  // ---------- Appearance ----------
  const swatchButtons = new Map();
  const customColorInput = h('input', { class: 'swatch__picker', type: 'color', 'aria-label': 'Свой цвет акцента' });
  const customSwatch = h('label', { class: 'swatch swatch--custom', title: 'Свой цвет' }, customColorInput);
  const swatchRow = h(
    'div',
    { class: 'swatch-row' },
    THEME_PRESETS.map((preset) => {
      const button = h('button', { class: 'swatch', type: 'button', title: preset.label, 'aria-label': `Тема «${preset.label}»`, style: { '--swatch': preset.color }, onclick: () => saveAppearance({ accentPreset: preset.id }) });
      swatchButtons.set(preset.id, button);
      return h('div', { class: 'swatch-cell' }, button, h('span', { class: 'swatch-cell__label' }, preset.label));
    }),
    h('div', { class: 'swatch-cell' }, customSwatch, h('span', { class: 'swatch-cell__label' }, 'Свой')),
  );
  customColorInput.addEventListener('input', () => preview({ accentPreset: 'custom', accentColor: customColorInput.value }));
  customColorInput.addEventListener('change', () => saveAppearance({ accentPreset: 'custom', accentColor: customColorInput.value }));

  const dimSlider = createSlider({ min: 0, max: 80, step: 5, label: 'Затемнение фона', format: (v) => (v === 0 ? 'Нет' : `${v}%`), onInput: (v) => preview({ backgroundDim: v }), onChange: (v) => saveAppearance({ backgroundDim: v }) });
  const blurSlider = createSlider({ min: 0, max: 20, step: 1, label: 'Размытие фона', format: (v) => (v === 0 ? 'Нет' : `${v} px`), onInput: (v) => preview({ backgroundBlur: v }), onChange: (v) => saveAppearance({ backgroundBlur: v }) });
  const scaleSlider = createSlider({ min: 85, max: 125, step: 5, label: 'Масштаб интерфейса', format: (v) => `${v}%`, onChange: (v) => saveAppearance({ uiScale: v }) });
  const clearBackgroundButton = h('button', { class: 'btn btn--ghost btn--compact', type: 'button', onclick: clearBackground }, 'Вернуть стандартный фон');

  const cornerControl = createSegmented({
    options: [
      { value: 'sharp', label: 'Острые' },
      { value: 'normal', label: 'Обычные' },
      { value: 'round', label: 'Круглые' },
    ],
    value: 'normal',
    onChange: (value) => saveAppearance({ cornerStyle: value }),
  });
  const motionControl = createSegmented({
    options: [
      { value: 'full', label: 'Полная' },
      { value: 'reduced', label: 'Лёгкая' },
      { value: 'off', label: 'Без анимаций' },
    ],
    value: 'full',
    onChange: (value) => saveAppearance({ motion: value }),
  });
  const parallaxToggle = createToggle({ label: 'Параллакс фона', checked: true, onChange: (value) => saveAppearance({ parallax: value }) });
  const tooltipsToggle = createToggle({ label: 'Подсказки у иконок', checked: true, onChange: (value) => saveAppearance({ tooltips: value }) });

  // ---------- Launcher ----------
  const startupToggle = createToggle({ label: 'Запускать вместе с Windows', checked: false, onChange: (value) => saveAndToast({ launchOnStartup: value }) });
  const autoCheckToggle = createToggle({ label: 'Следить за новыми версиями', checked: true, onChange: (value) => saveAndToast({ autoCheckVersions: value }) });
  const startPageSelect = h(
    'select',
    { class: 'input input--select', 'aria-label': 'Стартовая страница', onchange: (event) => saveAndToast({ startPage: event.target.value }) },
    START_PAGES.map((page) => h('option', { value: page.value }, page.label)),
  );
  const versionText = h('span', { class: 'settings-card__desc' });

  async function saveAndToast(patch) {
    try {
      await saveSettings(patch);
      toast('Настройки сохранены', 'success', 2200);
    } catch (error) {
      toast(errorMessage(error), 'error');
    }
  }

  /** Shows the change at once, before it is saved (while a slider or the colour picker is being dragged). */
  function preview(patch) {
    applyAppearance({ ...store.get().settings, ...patch });
  }

  async function saveAppearance(patch) {
    preview(patch);
    await saveAndToast(patch);
  }

  async function pickBackground() {
    try {
      const dataUrl = await api.appearance.pickBackground();
      if (dataUrl) {
        applyBackgroundImage(dataUrl);
        await saveAndToast({ customBackground: true });
      }
    } catch (error) {
      toast(errorMessage(error), 'error');
    }
  }

  async function clearBackground() {
    try {
      await api.appearance.clearBackground();
      applyBackgroundImage(null);
      await saveAndToast({ customBackground: false });
    } catch (error) {
      toast(errorMessage(error), 'error');
    }
  }

  async function resetAppearance() {
    try {
      await api.appearance.clearBackground();
      applyBackgroundImage(null);
      await saveSettings(APPEARANCE_DEFAULTS);
      toast('Оформление сброшено', 'success');
    } catch (error) {
      toast(errorMessage(error), 'error');
    }
  }

  async function changeGameDirectory() {
    try {
      const folder = await api.app.pickDirectory('Выберите папку для игры');
      if (folder) {
        await saveAndToast({ gameDirectory: folder });
      }
    } catch (error) {
      toast(errorMessage(error), 'error');
    }
  }

  async function resetGameDirectory() {
    await saveAndToast({ gameDirectory: null });
  }

  async function openGameDirectory() {
    try {
      await api.app.openFolder(store.get().settings.gameDirectory);
    } catch (error) {
      toast(errorMessage(error), 'error');
    }
  }

  async function openDataDirectory() {
    try {
      await api.app.openFolder(store.get().info.dataDirectory);
    } catch (error) {
      toast(errorMessage(error), 'error');
    }
  }

  async function resetAll() {
    const confirmed = await confirmDialog({
      title: 'Сбросить все настройки?',
      message: 'Вернутся значения по умолчанию, в том числе оформление. Аккаунты и установленные сборки не удаляются.',
      confirmLabel: 'Сбросить',
      danger: true,
    });
    if (!confirmed) {
      return;
    }
    try {
      await api.appearance.clearBackground();
      applyBackgroundImage(null);
      store.set({ settings: await api.settings.reset() });
      toast('Настройки сброшены', 'success');
    } catch (error) {
      toast(errorMessage(error), 'error');
    }
  }

  function render() {
    const { settings, info } = store.get();
    if (!settings) {
      return;
    }
    // Game
    ramSlider.max = String(settings.maxRamMb);
    ramSlider.value = String(settings.ramMb);
    renderRam(settings.ramMb);
    gameDirectoryInput.value = settings.gameDirectory;
    resetFolderButton.disabled = settings.gameDirectory === settings.defaultGameDirectory;
    javaModeControl.setValue(settings.javaMode);
    javaModeText.textContent = settings.javaMode === 'custom' ? settings.javaPath || 'Путь не выбран. Укажите java.exe на вкладке Java.' : 'Лаунчер выбирает или скачивает Java автоматически.';
    if (document.activeElement !== jvmArgsInput) {
      jvmArgsInput.value = settings.extraJvmArgs;
    }
    hideToggle.querySelector('input').checked = settings.hideLauncherOnLaunch;
    autoSyncOptionsToggle.querySelector('input').checked = settings.autoSyncOptions !== false;
    api.app.masterOptionsStatus().then((st) => {
      masterOptionsInfo.textContent = st?.exists
        ? 'Эталон сохранён (' + st.linesCount + ' параметров). При создании новой сборки управление, FOV и яркость подставятся сами.'
        : 'Эталон ещё не сохранён. Настройте управление в одной сборке и нажмите «Сохранить как эталон».';
    }).catch(() => {});
    closeToggle.querySelector('input').checked = settings.closeLauncherOnLaunch;
    fullscreenToggle.querySelector('input').checked = settings.gameFullscreen;
    backupToggle.querySelector('input').checked = settings.backupWorlds;
    backupKeepSelect.value = String(settings.backupKeep);
    gpuControl.setValue(settings.gpuPreference);
    if (document.activeElement !== widthInput) {
      widthInput.value = settings.gameWidth > 0 ? String(settings.gameWidth) : '';
    }
    if (document.activeElement !== heightInput) {
      heightInput.value = settings.gameHeight > 0 ? String(settings.gameHeight) : '';
    }
    widthInput.disabled = settings.gameFullscreen;
    heightInput.disabled = settings.gameFullscreen;
    dataDirectoryText.textContent = info?.dataDirectory ?? '';

    // Appearance
    for (const [id, button] of swatchButtons) {
      button.classList.toggle('swatch--active', settings.accentPreset === id);
    }
    customSwatch.classList.toggle('swatch--active', settings.accentPreset === 'custom');
    customSwatch.style.setProperty('--swatch', settings.accentColor);
    customColorInput.value = settings.accentColor;
    dimSlider.set(settings.backgroundDim);
    blurSlider.set(settings.backgroundBlur);
    scaleSlider.set(settings.uiScale);
    clearBackgroundButton.disabled = !settings.customBackground;
    cornerControl.setValue(settings.cornerStyle);
    motionControl.setValue(settings.motion);
    parallaxToggle.querySelector('input').checked = settings.parallax;
    tooltipsToggle.querySelector('input').checked = settings.tooltips;

    // Launcher
    startupToggle.querySelector('input').checked = settings.launchOnStartup;
    autoCheckToggle.querySelector('input').checked = settings.autoCheckVersions;
    startPageSelect.value = settings.startPage;
    versionText.textContent = info ? `RichLauncher ${info.version}` : '';
  }

    // ---------- Performance Benchmark (FurMark-style 3D Scene) ----------
  const benchStatus = h('div', { class: 'settings-card__desc' }, 'Запускает 3D WebGL-сцену в реальном времени, проверяет однопоток CPU и запас ОЗУ.');
  const benchViewport = h('div', {
    style: {
      display: 'none', position: 'relative', width: '100%', height: '190px',
      borderRadius: '12px', overflow: 'hidden', border: '1px solid rgba(123, 240, 193, 0.25)',
      background: '#090d10', boxShadow: 'inset 0 0 24px rgba(0,0,0,0.8)',
    },
  });
  const benchHud = h('div', {
    style: {
      position: 'absolute', top: '10px', left: '12px', right: '12px',
      display: 'flex', justifyContent: 'space-between', pointerEvents: 'none',
      fontSize: '12px', fontWeight: '700', color: '#7BF0C1', textShadow: '0 2px 6px rgba(0,0,0,0.9)',
    },
  });
  const benchResultBox = h('div', { style: { display: 'none', padding: '10px 12px', borderRadius: '10px', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', fontSize: '13px', lineHeight: '1.5' } });
  const applyOptimalBtn = h('button', { class: 'btn btn--secondary btn--compact', type: 'button', style: { display: 'none' } }, 'Применить оптимальные настройки');
  const runBenchBtn = h('button', { class: 'btn btn--primary btn--compact', type: 'button' }, 'Запустить 3D-тест');

  let recommendedConfig = null;
  applyOptimalBtn.addEventListener('click', async () => {
    if (!recommendedConfig) return;
    await saveAndToast(recommendedConfig);
    applyOptimalBtn.style.display = 'none';
  });

  runBenchBtn.addEventListener('click', async () => {
    runBenchBtn.disabled = true;
    runBenchBtn.textContent = 'Идёт 3D-рендер (3 сек)…';
    applyOptimalBtn.style.display = 'none';
    benchResultBox.style.display = 'none';

    const cores = navigator.hardwareConcurrency || 4;
    const t0 = performance.now();
    let ops = 0;
    while (performance.now() - t0 < 350) {
      Math.sin(ops * 0.13) * Math.sqrt(ops + 17);
      ops++;
    }
    const singleCorePerf = Math.min(100, Math.round(ops / 45000));
    const cpuScore = Math.min(100, Math.round(singleCorePerf * 0.75 + Math.min(cores, 12) * 2.2));

    // Setup visible FurMark-like 3D WebGL viewport
    benchViewport.replaceChildren();
    const canvas = document.createElement('canvas');
    canvas.width = 1280; canvas.height = 720;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    benchViewport.append(canvas, benchHud);
    benchViewport.style.display = 'block';

    const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    let gpuName = 'Неизвестная GPU';
    let gpuFps = 20;

    if (gl) {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      if (dbg) {
        gpuName = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || gpuName).replace(/ANGLE \(|, Direct3D.*|\)/g, '').trim();
      }
      const vs = gl.createShader(gl.VERTEX_SHADER);
      gl.shaderSource(vs, 'attribute vec2 p; void main(){ gl_Position = vec4(p,0.0,1.0); }');
      gl.compileShader(vs);

      // Rotating 3D Raymarched Crystal + Energy Vortex shader
      const fs = gl.createShader(gl.FRAGMENT_SHADER);
      gl.shaderSource(fs, `
        precision highp float;
        uniform float uTime;
        uniform vec2 uRes;

        mat2 rot(float a){ float s=sin(a), c=cos(a); return mat2(c,-s,s,c); }

        float map(vec3 p){
          p.xz *= rot(uTime * 1.4);
          p.xy *= rot(uTime * 0.9);
          vec3 q = abs(p) - vec3(0.75);
          float box = length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0);
          float oct = (abs(p.x) + abs(p.y) + abs(p.z) - 1.25) * 0.577;
          return mix(box, oct, 0.5 + 0.5 * sin(uTime * 1.7));
        }

        void main(){
          vec2 uv = (gl_FragCoord.xy - 0.5 * uRes.xy) / uRes.y;
          vec3 ro = vec3(0.0, 0.0, -3.1);
          vec3 rd = normalize(vec3(uv, 1.15));
          float t = 0.0, glow = 0.0;
          for(int i = 0; i < 115; i++){
            vec3 p = ro + rd * t;
            float d = map(p);
            glow += 0.025 / (0.04 + abs(d));
            if(d < 0.004 || t > 7.0) break;
            t += d * 0.85;
          }
          vec3 col = vec3(0.05, 0.14, 0.12) + glow * vec3(0.18, 0.92, 0.68);
          if(t < 7.0){
            vec3 p = ro + rd * t;
            col += vec3(0.35, 1.0, 0.82) * (0.6 + 0.4 * sin(p.y * 8.0 + uTime * 4.0));
          }
          gl_FragColor = vec4(col * 0.65, 1.0);
        }
      `);
      gl.compileShader(fs);

      const prog = gl.createProgram();
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      gl.useProgram(prog);

      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(prog, 'p');
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

      const uTime = gl.getUniformLocation(prog, 'uTime');
      const uRes = gl.getUniformLocation(prog, 'uRes');
      gl.uniform2f(uRes, canvas.width, canvas.height);

      let frames = 0;
      const gStart = performance.now();
      await new Promise((resolve) => {
        function frame(now) {
          const elapsed = (now - gStart) / 1000;
          gl.uniform1f(uTime, elapsed);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
          frames++;
          if (frames % 5 === 0 && elapsed > 0.05) {
            const curFps = Math.round(frames / elapsed);
            benchHud.innerHTML = `<span>3D BENCHMARK • ${gpuName.slice(0, 32)}</span><span>FPS: ${curFps} • ${Math.min(100, Math.round((elapsed / 3) * 100))}%</span>`;
          }
          if (elapsed < 3.0) requestAnimationFrame(frame);
          else resolve();
        }
        requestAnimationFrame(frame);
      });
      gpuFps = Math.round(frames / ((performance.now() - gStart) / 1000));
    }

    const isWeakGpu = /R5 |R7 2|GT 7|GT 6|GT 2|HD Graphics|UHD Graphics|Vega 3|Vega 8/i.test(gpuName);
    let gpuScore = Math.min(100, Math.round((gpuFps / 60) * 100));
    if (isWeakGpu) gpuScore = Math.min(gpuScore, 36);

    const maxRam = Number(store.get().settings?.maxRamMb || 4096);
    const ramScore = maxRam >= 14000 ? 100 : maxRam >= 7500 ? 60 : 30;
    const totalScore = Math.min(100, Math.round(cpuScore * 0.35 + gpuScore * 0.45 + ramScore * 0.20));

    let tier = 'Средний ПК — комфортно 80–120 FPS с Sodium, лёгкие шейдеры';
    let recRam = Math.min(maxRam, 4096);
    if (totalScore >= 75 && gpuScore >= 70 && maxRam >= 12000) {
      tier = 'Мощный игровой ПК — потянет тяжёлые шейдеры и сборки (150+ FPS)';
      recRam = Math.min(maxRam, 6144);
    } else if (totalScore < 52 || gpuScore <= 40) {
      tier = 'Базовый / офисный ПК — лучше без шейдеров, с модами Sodium + Lithium + FerriteCore (60–100 FPS)';
      recRam = maxRam <= 8500 ? Math.min(maxRam, 3584) : Math.min(maxRam, 4096);
    }

    const recArgs = '-XX:+UseG1GC -XX:+ParallelRefProcEnabled -XX:MaxGCPauseMillis=50 -XX:+UnlockExperimentalVMOptions -XX:+DisableExplicitGC -XX:G1NewSizePercent=20 -XX:G1ReservePercent=20 -XX:InitiatingHeapOccupancyPercent=15';
    recommendedConfig = { ramMb: recRam, extraJvmArgs: recArgs };

    benchHud.innerHTML = `<span>3D BENCHMARK ЗАВЕРШЁН</span><span>AVG FPS: ${gpuFps}</span>`;
    benchResultBox.innerHTML = `
      <div><strong>Честная оценка системы: ${totalScore} / 100</strong></div>
      <div style="margin-top:2px;">${tier}</div>
      <div style="opacity:0.85;margin-top:5px;">CPU: ${cores} потоков (${cpuScore}/100) · 3D GPU: ${gpuFps} FPS (${gpuName}) · ОЗУ: ${formatGigabytes(maxRam)}</div>
      <div style="color:var(--accent, #7BF0C1);margin-top:5px;">Оптимально для твоего ПК: <strong>${formatGigabytes(recRam)} ОЗУ</strong> (оставляем запас для Windows) + флаги G1GC</div>
    `;
    benchResultBox.style.display = 'block';
    applyOptimalBtn.style.display = 'inline-flex';
    runBenchBtn.disabled = false;
    runBenchBtn.textContent = 'Пройти снова';
  });

  const benchCard = card(
    'Тест производительности ПК',
    '',
    benchStatus,
    benchViewport,
    benchResultBox,
    h('div', { class: 'settings-row', style: { gap: '8px', justifyContent: 'flex-start' } }, runBenchBtn, applyOptimalBtn),
  );
  const gamePanel = h(
    'div',
    { class: 'settings-stack' },
    card('Оперативная память', 'Сколько памяти получит Minecraft.', h('div', { class: 'settings-row' }, h('div', { style: { flex: '1' } }, ramSlider), ramValue), ramHint),
    benchCard,
    card(
      'Папка игры',
      'Здесь хранятся версии, библиотеки и ресурсы. Миры и настройки каждой сборки лежат отдельно, в папке instances. Существующие файлы не переносятся.',
      h(
        'div',
        { class: 'path-row' },
        gameDirectoryInput,
        h('button', { class: 'icon-button', type: 'button', title: 'Выбрать папку', 'aria-label': 'Выбрать папку', onclick: changeGameDirectory }, icon('folder')),
        h('button', { class: 'btn btn--ghost btn--compact', type: 'button', onclick: openGameDirectory }, 'Открыть'),
      ),
      h('div', null, resetFolderButton),
    ),
    card('', '', h('div', { class: 'settings-row' }, h('div', { class: 'settings-row__text' }, h('span', { class: 'settings-card__title' }, 'Java'), javaModeText), javaModeControl.element)),
    card(
      'Окно игры',
      'Размер окна Minecraft при запуске. Пустое поле означает стандартный размер игры.',
      row('Во весь экран', 'Игра открывается в полноэкранном режиме.', fullscreenToggle),
      h('div', { class: 'settings-row' }, h('div', { class: 'size-row' }, widthInput, h('span', { class: 'size-row__times' }, '×'), heightInput, h('span', { class: 'text-muted' }, 'пикселей'))),
    ),
    card(
      '',
      '',
      row('Поведение', 'Прятать лаунчер в трей, пока идёт игра, и открывать снова после выхода из неё.', hideToggle),
      row('Эталон управления (options.txt)', masterOptionsInfo, h(
        'div',
        { class: 'settings-row' },
        autoSyncOptionsToggle,
        h('button', {
          class: 'btn btn--secondary btn--compact',
          type: 'button',
          onclick: async () => {
            try {
              const st = await api.app.saveMasterOptions();
              masterOptionsInfo.textContent = 'Эталон сохранён (' + st.linesCount + ' параметров).';
              toast('Настройки управления текущей сборки сохранены как эталон!', 'success');
            } catch (e) { toast(errorMessage(e), 'error', 6000); }
          },
        }, 'Сохранить как эталон'),
        h('button', {
          class: 'btn btn--ghost btn--compact',
          type: 'button',
          onclick: async () => {
            try {
              await api.app.applyMasterOptions();
              toast('Эталон управления применён к текущей сборке!', 'success');
            } catch (e) { toast(errorMessage(e), 'error', 6000); }
          },
        }, 'Применить сейчас'),
      )),
      row('Резервная копия настроек (.richsettings)', 'Сохраните все настройки лаунчера, тему, RAM и эталон управления в один файл .richsettings или перенесите на другой ПК.', h(
        'div',
        { class: 'settings-row' },
        h('button', {
          class: 'btn btn--primary btn--compact',
          type: 'button',
          onclick: async () => {
            try {
              const res = await api.app.exportRichSettings();
              if (res) toast('Настройки сохранены в ' + res.filePath, 'success', 6000);
            } catch (e) { toast(errorMessage(e), 'error'); }
          },
        }, 'Экспорт .richsettings'),
        h('button', {
          class: 'btn btn--secondary btn--compact',
          type: 'button',
          onclick: async () => {
            try {
              const res = await api.app.importRichSettings();
              if (res) {
                await applySettings(res.settings);
                toast(res.restoredOptions ? 'Настройки лаунчера и эталон управления восстановлены!' : 'Настройки лаунчера восстановлены!', 'success', 6000);
              }
            } catch (e) { toast(errorMessage(e), 'error', 7000); }
          },
        }, 'Импорт .richsettings'),
      )),
    ),
    card(
      'Видеокарта для игры',
      'Лаунчер сообщает Windows, какую видеокарту использовать для игры: это то же самое, что «Параметры Windows → Дисплей → Графика». «Встроенная» экономит энергию, «Дискретная» даёт максимум FPS. «Как в Windows» ничего не меняет. Применяется при запуске игры. Проверить: в игре нажмите F3, видеокарта указана справа.',
      row('Видеокарта', '', gpuControl.element),
      gpuList,
    ),
    card(
      'Резервные копии миров',
      'Перед запуском игры лаунчер сохраняет в zip только те миры, которые изменились с прошлой копии. Восстановить мир можно кнопкой «Добавить мир из .zip» на вкладке «Миры».',
      row('Делать копии при запуске', '', backupToggle),
      row('Сколько копий хранить для каждого мира', '', backupKeepSelect),
    ),
    card('Дополнительные аргументы JVM', 'Добавляются перед запуском игры. Сохраняются при уходе из поля.', jvmArgsInput),
  );

  const appearancePanel = h(
    'div',
    { class: 'settings-stack', hidden: true },
    card('Цветовая тема', 'Акцентный цвет кнопок, рамок и подсветки. Тёмные поверхности подстраиваются под него.', swatchRow),
    card(
      'Фон',
      'Своя картинка (JPG, PNG или WebP до 12 МБ) или стандартная долина. Затемнение и размытие помогают читать текст на ярких картинках.',
      h('div', { class: 'settings-row' }, h('button', { class: 'btn btn--secondary btn--compact', type: 'button', onclick: pickBackground }, icon('folder'), 'Выбрать картинку'), clearBackgroundButton),
      row('Затемнение', '', h('span')),
      dimSlider.element,
      row('Размытие', '', h('span')),
      blurSlider.element,
    ),
    card(
      'Интерфейс',
      '',
      row('Масштаб интерфейса', 'Размер всего лаунчера. Если окно мало, оставьте 100% или меньше.', h('span')),
      scaleSlider.element,
      row('Скругление углов', '', cornerControl.element),
      row('Анимации', 'Лёгкая делает всё быстрее, без анимаций убирает движение совсем.', motionControl.element),
      row('Параллакс фона', 'Фон слегка двигается за мышкой.', parallaxToggle),
      row('Подсказки у иконок', 'Названия разделов при наведении на левую панель.', tooltipsToggle),
    ),
    h('div', null, h('button', { class: 'btn btn--secondary btn--compact', type: 'button', onclick: resetAppearance }, 'Сбросить оформление')),
  );

  const launcherPanel = h(
    'div',
    { class: 'settings-stack', hidden: true },
    card(
      'Запуск лаунчера',
      '',
      row('Запускать вместе с Windows', 'Лаунчер стартует свёрнутым в трей. Работает в собранной версии (.exe), а не при запуске из исходников.', startupToggle),
      row('Стартовая страница', 'Какой раздел открывается первым.', startPageSelect),
    ),
    card('Версии Minecraft', '', row('Следить за новыми версиями', 'Раз в 10 минут проверять, не вышел ли новый релиз или снапшот, и сообщать об этом. Учитываются типы версий, включённые на вкладке «Сборки».', autoCheckToggle)),
    card(
      'Данные лаунчера',
      'Настройки, аккаунты, журналы и загруженная Java.',
      dataDirectoryText,
      h(
        'div',
        { class: 'settings-row' },
        h('button', { class: 'btn btn--ghost btn--compact', type: 'button', onclick: openDataDirectory }, icon('folder'), 'Открыть папку данных'),
        h('button', { class: 'btn btn--secondary btn--compact btn--danger', type: 'button', onclick: resetAll }, 'Сбросить все настройки'),
      ),
    ),
    card('О лаунчере', '', versionText),
  );

  const panels = { game: gamePanel, appearance: appearancePanel, launcher: launcherPanel };
  const tabs = createSegmented({
    options: [
      { value: 'game', label: 'Игра' },
      { value: 'appearance', label: 'Внешний вид' },
      { value: 'launcher', label: 'Лаунчер' },
    ],
    value: activeTab,
    onChange: (value) => {
      activeTab = value;
      for (const [name, panel] of Object.entries(panels)) {
        panel.hidden = name !== activeTab;
      }
    },
  });

  element.append(
    h('header', { class: 'page-header' }, h('div', null, h('h1', { class: 'page-title' }, 'Настройки'), h('p', { class: 'page-subtitle' }, 'Изменения сохраняются автоматически.')), tabs.element),
    gamePanel,
    appearancePanel,
    launcherPanel,
  );

  store.subscribe(['settings', 'info'], render);
  render();

  return { element, onShow: render };
}
