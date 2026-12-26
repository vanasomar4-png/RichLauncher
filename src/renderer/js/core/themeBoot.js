(function () {
  try {
    var raw = localStorage.getItem('rl_theme_cache_v1');
    if (raw) {
      var cache = JSON.parse(raw);
      var root = document.documentElement;
      if (cache.vars) {
        var keys = Object.keys(cache.vars);
        for (var i = 0; i < keys.length; i++) {
          root.style.setProperty(keys[i], cache.vars[keys[i]]);
        }
      }
      if (cache.motion) root.dataset.motion = cache.motion;
      if (cache.tooltips) root.dataset.tooltips = cache.tooltips;
      var extraCss = '';
      if (cache.bgImage) {
        extraCss += '.app-background{background-image:url("' + cache.bgImage.replace(/"/g, '\\"') + '") !important;}';
      }
      if (cache.grassBig) {
        extraCss += '.play-bar__icon,.build-row__icon{content:url("' + cache.grassBig + '");}';
      }
      if (extraCss) {
        var style = document.createElement('style');
        style.id = 'rl-boot-bg';
        style.textContent = extraCss;
        document.head.appendChild(style);
      }
      window.__RL_BOOT_IMAGES__ = cache;
    }
  } catch (e) {}
})();