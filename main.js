/**
 * 蓝鲸银河下载门户 main.js
 * 职责仅两件：
 *   1. 根据 UA 检测访问者平台，推荐对应客户端（hero 主按钮 + 卡片角标）
 *   2. 拦截占位下载链接（#TODO-*）的点击，toast 提示「安装包即将上架」
 * 无框架、无依赖，语法保守（ES2017）。
 */
(function () {
  "use strict";

  /* ======================================================================
   * 下载地址与版本号配置（唯一事实源）
   * 部署时由运维将 url 替换为实际安装包归档地址（如对象存储/CDN 地址），
   * 并同步更新 version。url 保持 #TODO-<platform> 占位时，点击会被拦截
   * 并弹出「安装包即将上架」提示。
   * ====================================================================== */
  var DOWNLOADS = {
    windows: { name: "Windows", version: "v1.0.0", url: "#TODO-windows" },
    macos:   { name: "macOS",   version: "v1.0.0", url: "#TODO-macos" },
    android: { name: "Android", version: "v1.0.0", url: "#TODO-android" },
    ios:     { name: "iOS",     version: "—",      url: "#TODO-ios" },
    linux:   { name: "Linux",   version: "v1.0.0", url: "#TODO-linux" }
  };

  var PLACEHOLDER_PREFIX = "#TODO-";
  var TOAST_TEXT = "安装包即将上架，敬请期待";
  var TOAST_DURATION = 2600;

  /** 根据 UA 推断平台，返回 DOWNLOADS 的 key；无法判断时返回 null。 */
  function detectPlatform() {
    var ua = (navigator && navigator.userAgent) || "";
    if (/windows/i.test(ua)) return "windows";
    // Android UA 含 "Linux"，iOS UA 含 "like Mac OS X"，须先于二者判断
    if (/android/i.test(ua)) return "android";
    if (/iphone|ipad|ipod/i.test(ua)) return "ios";
    if (/macintosh|mac os x/i.test(ua)) return "macos";
    if (/linux/i.test(ua)) return "linux";
    return null;
  }

  /** 应用平台推荐：更新 hero 主按钮、检测提示文案，并给对应卡片加推荐角标。 */
  function applyRecommendation(platform) {
    var entry = DOWNLOADS[platform];
    if (!entry) return;

    var heroBtn = document.getElementById("hero-download");
    if (heroBtn) {
      heroBtn.textContent = "下载 " + entry.name + " 版";
      heroBtn.setAttribute("href", entry.url);
    }

    var detectTip = document.getElementById("hero-detect");
    if (detectTip) {
      detectTip.textContent = "已为你检测当前设备：" + entry.name + " · " + entry.version;
      detectTip.hidden = false;
    }

    var cards = document.querySelectorAll(".download-card[data-platform='" + platform + "']");
    for (var i = 0; i < cards.length; i++) {
      cards[i].classList.add("is-recommended");
      var badge = document.createElement("span");
      badge.className = "recommend-badge";
      badge.textContent = "为你推荐";
      cards[i].appendChild(badge);
    }
  }

  /** 用 DOWNLOADS 配置回填各卡片的下载链接与版本号。 */
  function hydrateCards() {
    var platform;
    for (platform in DOWNLOADS) {
      if (!Object.prototype.hasOwnProperty.call(DOWNLOADS, platform)) continue;
      var entry = DOWNLOADS[platform];
      var card = document.querySelector(".download-card[data-platform='" + platform + "']");
      if (!card) continue;

      var btn = card.querySelector(".download-btn");
      if (btn) btn.setAttribute("href", entry.url);

      var versionEl = card.querySelector("[data-version]");
      if (versionEl) versionEl.textContent = entry.version;
    }
  }

  var toastTimer = null;

  function showToast(message) {
    var toast = document.getElementById("toast");
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add("is-visible");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toast.classList.remove("is-visible");
    }, TOAST_DURATION);
  }

  /** 全局拦截占位链接（href 以 #TODO- 开头）点击，改为 toast 提示。 */
  function bindPlaceholderIntercept() {
    document.addEventListener("click", function (event) {
      var node = event.target;
      while (node && node !== document && !(node.tagName && node.tagName.toLowerCase() === "a")) {
        node = node.parentNode;
      }
      if (!node || !node.getAttribute) return;
      var href = node.getAttribute("href") || "";
      if (href.indexOf(PLACEHOLDER_PREFIX) === 0) {
        event.preventDefault();
        showToast(TOAST_TEXT);
      }
    });
  }

  function init() {
    hydrateCards();
    var platform = detectPlatform();
    if (platform) applyRecommendation(platform);
    bindPlaceholderIntercept();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
