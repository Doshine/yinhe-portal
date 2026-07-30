/**
 * 蓝鲸银河下载门户 main.js
 * 职责：
 *   1. 加载下载 manifest（portal/manifest.json，发版管线产出；当前为手工维护过渡版），
 *      渲染版本号 / 包体积，缺失平台降级隐藏对应卡片；
 *   2. 根据 UA 检测访问者平台，推荐对应客户端（hero 主按钮 + 卡片角标）；
 *   3. 架构选择器（分段控件）切换各卡下载目标；
 *   4. 下载按钮六态状态机：默认 / hover / 按压 / 准备下载 / 校验中 / 失败重试，
 *      状态迁移由 setBtnState 单一函数驱动（WS4-4）；
 *   5. 拦截占位下载链接（#TODO-*）的点击，toast 提示「安装包即将上架」；
 *   6. 安装引导平台 Tab 切换（含方向键导航）（P2-E）；
 *   7. FAQ 四类过滤 chips 与单项展开（P2-E）；
 *   8. Hero 标题行遮罩揭示与全站分区渐入（IntersectionObserver，各触发一次）（P2-E）。
 * 无框架、无依赖，语法保守（ES2017）。
 */
(function () {
  "use strict";

  /* ======================================================================
   * 下载 manifest（WS4-3）
   * 唯一事实源为 portal/manifest.json（发版时由 release 脚本写入真实
   * url / sha256 / size）。此处内嵌一份同构回退副本：manifest.json 缺失、
   * 404 或 file:// 直开 fetch 失败时使用，保证页面功能不退化。
   * url 保持 #TODO-<platform>-<arch> 占位时，点击被拦截并提示即将上架。
   * ====================================================================== */
  var FALLBACK_MANIFEST = {
    platforms: {
      windows: { name: "Windows", version: "准备发布", defaultArch: "x64", arches: {
        x64: { url: "#TODO-windows-x64", sha256: "", size: null },
        x86: { url: "#TODO-windows-x86", sha256: "", size: null }
      } },
      macos: { name: "macOS", version: "准备发布", defaultArch: "arm64", arches: {
        arm64: { url: "#TODO-macos-arm64", sha256: "", size: null },
        x64: { url: "#TODO-macos-x64", sha256: "", size: null }
      } },
      linux: { name: "Linux", version: "准备发布", defaultArch: "x64", arches: {
        x64: { url: "#TODO-linux-x64", sha256: "", size: null },
        arm64: { url: "#TODO-linux-arm64", sha256: "", size: null }
      } },
      android: { name: "Android", version: "准备发布", defaultArch: "arm64", arches: {
        arm64: { url: "#TODO-android-arm64", sha256: "", size: null },
        armv7: { url: "#TODO-android-armv7", sha256: "", size: null }
      } },
      ios: { name: "iOS", version: "—", disabled: true, defaultArch: null, arches: {} }
    },
    enterprise: {
      offline: { name: "离线安装包（全平台）", version: "准备发布", url: "#TODO-enterprise-offline", sha256: "", size: null },
      msi: { name: "MSI 批量部署包", version: "准备发布", url: "#TODO-enterprise-msi", sha256: "", size: null },
      docs: { name: "批量部署说明", version: "", url: "#TODO-enterprise-docs", sha256: "", size: null }
    }
  };

  var MANIFEST = FALLBACK_MANIFEST;

  var PLACEHOLDER_PREFIX = "#TODO-";
  var TOAST_TEXT = "安装包即将上架，敬请期待";
  var TOAST_DURATION = 2600;

  /* 下载按钮六态（WS4-4）：hover / 按压由 CSS :hover/:active 表达，
     其余四态由 data-state 表达，迁移只允许经 setBtnState。 */
  var BTN_STATE = {
    IDLE: "idle",             // 默认
    PREPARING: "preparing",   // 准备下载
    VERIFYING: "verifying",   // 校验中
    ERROR: "error"            // 失败重试
  };

  /** 状态机唯一入口：切换按钮 data-state、aria-busy 与文案。 */
  function setBtnState(btn, state, label) {
    btn.setAttribute("data-state", state);
    btn.setAttribute(
      "aria-busy",
      state === BTN_STATE.PREPARING || state === BTN_STATE.VERIFYING ? "true" : "false"
    );
    var labelEl = btn.querySelector(".btn-label");
    if (labelEl && label) labelEl.textContent = label;
  }

  function isPlaceholder(url) {
    return !url || url.indexOf(PLACEHOLDER_PREFIX) === 0;
  }

  function hasPublishedArch(platform) {
    var p = MANIFEST.platforms && MANIFEST.platforms[platform];
    if (!p || !p.arches) return false;
    var keys = Object.keys(p.arches);
    for (var i = 0; i < keys.length; i++) {
      if (!isPlaceholder(p.arches[keys[i]] && p.arches[keys[i]].url)) return true;
    }
    return false;
  }

  /** 取某平台某架构的 manifest 条目；不存在返回 null。 */
  function getArchEntry(platform, arch) {
    var p = MANIFEST.platforms && MANIFEST.platforms[platform];
    if (!p || !p.arches) return null;
    var entry = p.arches[arch];
    if (!entry) return null;
    return { url: entry.url, sha256: entry.sha256, size: entry.size, platform: platform, arch: arch };
  }

  /** 字节数格式化为人类可读体积；无数据返回空串（对应标注位自动隐藏）。 */
  function formatSize(bytes) {
    if (!bytes || bytes <= 0) return "";
    if (bytes >= 1048576) return (bytes / 1048576).toFixed(1) + " MB";
    if (bytes >= 1024) return Math.round(bytes / 1024) + " KB";
    return bytes + " B";
  }

  /** 根据 UA 推断平台，返回 manifest platforms 的 key；无法判断时返回 null。 */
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
    var entry = MANIFEST.platforms && MANIFEST.platforms[platform];
    if (!entry) return;

    var heroBtn = document.getElementById("hero-download");
    var detectTip = document.getElementById("hero-detect");

    if (entry.disabled) {
      // 平台筹备中（iOS）：hero 不指向下载，改为引导查看全部平台
      if (heroBtn) {
        heroBtn.textContent = "查看全部平台";
        heroBtn.setAttribute("href", "#downloads");
      }
      if (detectTip) {
        detectTip.textContent = "已为你检测当前设备：" + entry.name + " · 客户端筹备中，敬请期待";
        detectTip.hidden = false;
      }
      return;
    }

    var archEntry = getArchEntry(platform, entry.defaultArch);
    var published = archEntry && !isPlaceholder(archEntry.url);
    if (heroBtn) {
      heroBtn.textContent = published ? ("下载 " + entry.name + " 版") : "查看发布进度";
      heroBtn.setAttribute("href", published ? archEntry.url : "#downloads");
    }

    if (detectTip) {
      detectTip.textContent = published
        ? ("已为你检测当前设备：" + entry.name + " · " + entry.version)
        : ("已为你检测当前设备：" + entry.name + " · 客户端正在准备发布");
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

  /** 同步单张卡片的下载目标：按钮 href / 体积标注 / 状态复位。 */
  function syncCardDownload(card) {
    var platform = card.getAttribute("data-platform");
    var p = MANIFEST.platforms && MANIFEST.platforms[platform];
    if (!p || p.disabled) return;

    var activeOpt = card.querySelector(".arch-option.is-active");
    var arch = activeOpt ? activeOpt.getAttribute("data-arch") : p.defaultArch;
    var entry = getArchEntry(platform, arch);
    var btn = card.querySelector(".download-btn");
    var sizeEl = card.querySelector("[data-size]");

    if (btn) {
      var available = entry && !isPlaceholder(entry.url);
      btn.setAttribute("href", available ? entry.url : "#downloads");
      if (!btn.dataset.idleLabel) {
        var labelEl = btn.querySelector(".btn-label");
        btn.dataset.idleLabel = labelEl ? labelEl.textContent : btn.textContent;
      }
      btn.classList.toggle("btn-disabled", !available);
      btn.setAttribute("aria-disabled", available ? "false" : "true");
      // 未发布制品直接呈现不可用状态，避免“可下载”假入口。
      setBtnState(btn, BTN_STATE.IDLE, available ? btn.dataset.idleLabel : "准备发布");
    }
    if (sizeEl) sizeEl.textContent = entry ? formatSize(entry.size) : "";

    // SHA-256 与「如何验证」（设计稿 §6.2）：只有真的有摘要时才显示。
    // 没有摘要就什么都不写——摆一个空的「SHA-256:」比不摆更让人不放心。
    var hashEl = card.querySelector("[data-hash]");
    if (hashEl) {
      var sha = entry && entry.sha256 ? String(entry.sha256).trim() : "";
      if (sha) {
        hashEl.hidden = false;
        hashEl.textContent = "";
        var code = document.createElement("code");
        code.className = "hash-value";
        code.textContent = sha;
        code.setAttribute("title", "SHA-256: " + sha);
        var link = document.createElement("a");
        link.className = "hash-howto";
        link.href = "#faq-q-verify";
        link.textContent = "如何验证";
        hashEl.appendChild(document.createTextNode("SHA-256 "));
        hashEl.appendChild(code);
        hashEl.appendChild(document.createTextNode(" · "));
        hashEl.appendChild(link);
      } else {
        hashEl.hidden = true;
        hashEl.textContent = "";
      }
    }
  }

  /* ----------------------------------------------------------------------
   * 首屏可信条（设计稿 §6.2）
   * 版本与发布日期取 manifest；签名主体在 manifest 里没有对应字段之前，
   * 如实显示「未签名 · 未公证」，不留空、不含糊。
   * -------------------------------------------------------------------- */
  function hydrateTrust() {
    var meta = MANIFEST._meta || {};
    var platforms = MANIFEST.platforms || {};
    function set(key, text) {
      var el = document.querySelector('[data-trust="' + key + '"]');
      if (el && text) el.textContent = text;
    }
    // 取任意一个已发布平台的版本号作为当前稳定版本
    var version = "";
    var names = [];
    for (var k in platforms) {
      if (!Object.prototype.hasOwnProperty.call(platforms, k)) continue;
      var p = platforms[k];
      if (p.disabled) continue;
      if (!version && p.version) version = p.version;
      if (p.name) names.push(p.name);
    }
    set("version", version || "准备发布");
    set("date", meta.updatedAt || "—");
    set("signing", meta.signing || "当前版本未签名 · 未公证");
    if (names.length) set("platforms", names.join(" · "));
  }

  /** 用 manifest 回填各卡片：版本号、架构选项可用性、下载目标；缺失平台整卡隐藏。 */
  function hydrateCards() {
    var platforms = MANIFEST.platforms || {};
    var cards = document.querySelectorAll(".download-card[data-platform]");
    for (var i = 0; i < cards.length; i++) {
      var card = cards[i];
      var platform = card.getAttribute("data-platform");
      var p = platforms[platform];

      // manifest 缺失对应平台：降级隐藏，不留空格占位卡（WS4-3 验收）
      if (!p) {
        card.hidden = true;
        continue;
      }

      var versionEl = card.querySelector("[data-version]");
      var published = hasPublishedArch(platform);
      if (versionEl) versionEl.textContent = published ? p.version : "准备发布";
      card.classList.toggle("is-unavailable", !published && !p.disabled);

      // 架构选项与 manifest 对齐：manifest 没有的架构隐藏对应选项
      var options = card.querySelectorAll(".arch-option");
      var firstVisible = null;
      for (var j = 0; j < options.length; j++) {
        var arch = options[j].getAttribute("data-arch");
        var available = !!(p.arches && p.arches[arch]);
        options[j].hidden = !available;
        if (available && !firstVisible) firstVisible = options[j];
      }
      // 激活默认架构；默认架构不可用时落到第一个可用项
      if (firstVisible) {
        var target = card.querySelector(".arch-option[data-arch='" + p.defaultArch + "']:not([hidden])") || firstVisible;
        for (var k = 0; k < options.length; k++) {
          var active = options[k] === target;
          options[k].classList.toggle("is-active", active);
          options[k].setAttribute("aria-checked", active ? "true" : "false");
        }
      }

      syncCardDownload(card);
    }
  }

  /** 企业部署分区：manifest.enterprise 注入真实链接（占位则保持 #TODO 由拦截器提示）。 */
  function hydrateEnterprise() {
    var ent = MANIFEST.enterprise || {};
    var links = document.querySelectorAll("[data-enterprise]");
    for (var i = 0; i < links.length; i++) {
      var key = links[i].getAttribute("data-enterprise");
      if (ent[key] && ent[key].url && !isPlaceholder(ent[key].url)) {
        links[i].setAttribute("href", ent[key].url);
        links[i].classList.remove("btn-disabled");
        links[i].setAttribute("aria-disabled", "false");
      } else {
        links[i].setAttribute("href", "#enterprise");
        links[i].classList.add("btn-disabled");
        links[i].setAttribute("aria-disabled", "true");
      }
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

  /** ArrayBuffer → 小写 hex 字符串。 */
  function toHex(buffer) {
    var bytes = new Uint8Array(buffer);
    var out = [];
    for (var i = 0; i < bytes.length; i++) {
      out.push((bytes[i] >>> 4).toString(16));
      out.push((bytes[i] & 15).toString(16));
    }
    return out.join("");
  }

  /** 从 url 推断下载文件名；推断失败回退到 平台-架构 组合名。 */
  function filenameOf(entry) {
    var clean = String(entry.url || "").split(/[?#]/)[0];
    var last = clean.substring(clean.lastIndexOf("/") + 1);
    if (last && last.indexOf(".") > 0) return last;
    return "lanjing-yinhe-" + entry.platform + "-" + entry.arch;
  }

  /** 已取回的文件落盘：Blob 对象 URL + 临时锚点触发浏览器下载。 */
  function triggerSave(entry, buffer) {
    var blob = new Blob([buffer]);
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.setAttribute("download", filenameOf(entry));
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
  }

  /**
   * 下载主流程（状态机驱动）：
   *   默认 → 准备下载 →（可校验时）校验中 → 默认（toast 反馈）
   *                ↘ HTTP 错误 / 校验失败 / 断网 → 失败重试（点击重跑本流程）
   *   跨域或 file:// 受限导致无法预取时，降级为浏览器直链下载（无法预校验）。
   */
  function startDownload(btn, platform, arch) {
    var entry = getArchEntry(platform, arch);
    if (!entry || isPlaceholder(entry.url)) {
      showToast(TOAST_TEXT);
      return;
    }

    setBtnState(btn, BTN_STATE.PREPARING, "准备下载…");

    fetch(entry.url, { credentials: "omit" }).then(function (res) {
      if (!res.ok) throw { kind: "http", status: res.status };
      return res.arrayBuffer();
    }).then(function (buffer) {
      // 校验：manifest 提供 sha256 且 SubtleCrypto 可用时执行，否则降级跳过
      if (entry.sha256 && window.crypto && window.crypto.subtle && window.crypto.subtle.digest) {
        setBtnState(btn, BTN_STATE.VERIFYING, "校验中…");
        return window.crypto.subtle.digest("SHA-256", buffer).then(function (digest) {
          if (toHex(digest) !== String(entry.sha256).toLowerCase()) throw { kind: "sha" };
          triggerSave(entry, buffer);
          setBtnState(btn, BTN_STATE.IDLE, btn.dataset.idleLabel);
          showToast("下载完成，SHA-256 校验通过");
        });
      }
      triggerSave(entry, buffer);
      setBtnState(btn, BTN_STATE.IDLE, btn.dataset.idleLabel);
      showToast(entry.sha256 ? "下载完成（当前环境不支持校验）" : "下载完成");
    }).catch(function (err) {
      // HTTP 错误 / 校验失败 / 断网 → 失败重试态
      if ((err && err.kind) || (navigator && navigator.onLine === false)) {
        setBtnState(btn, BTN_STATE.ERROR, "下载失败 · 点击重试");
        return;
      }
      // 其余（跨域、file:// 协议受限）→ 降级直链下载，交给浏览器
      var a = document.createElement("a");
      a.href = entry.url;
      a.setAttribute("download", filenameOf(entry));
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setBtnState(btn, BTN_STATE.IDLE, btn.dataset.idleLabel);
      showToast("已开始下载（无法预校验）");
    });
  }

  /** 下载按钮点击：状态机入口；占位链接与禁用卡走 toast。 */
  function bindDownloadButtons() {
    var btns = document.querySelectorAll(".download-btn");
    for (var i = 0; i < btns.length; i++) {
      (function (btn) {
        var labelEl = btn.querySelector(".btn-label");
        btn.dataset.idleLabel = labelEl ? labelEl.textContent : btn.textContent;
        setBtnState(btn, BTN_STATE.IDLE, btn.dataset.idleLabel);

        btn.addEventListener("click", function (event) {
          event.preventDefault();
          event.stopPropagation();
          var state = btn.getAttribute("data-state");
          if (state === BTN_STATE.PREPARING || state === BTN_STATE.VERIFYING) return;
          if (btn.classList.contains("btn-disabled")) {
            showToast(TOAST_TEXT);
            return;
          }
          // 失败重试态与默认态共用同一起点
          var card = btn.parentNode;
          while (card && !(card.classList && card.classList.contains("download-card"))) {
            card = card.parentNode;
          }
          var platform = btn.getAttribute("data-platform");
          var p = MANIFEST.platforms && MANIFEST.platforms[platform];
          var activeOpt = card ? card.querySelector(".arch-option.is-active") : null;
          var arch = activeOpt ? activeOpt.getAttribute("data-arch") : (p && p.defaultArch);
          startDownload(btn, platform, arch);
        });
      })(btns[i]);
    }
  }

  /** 架构选择器：分段控件切换（role=radiogroup/radio），同步下载目标。 */
  function bindArchSelectors() {
    document.addEventListener("click", function (event) {
      var opt = event.target;
      while (opt && opt !== document && !(opt.classList && opt.classList.contains("arch-option"))) {
        opt = opt.parentNode;
      }
      if (!opt || !opt.classList) return;

      var group = opt.parentNode;
      var options = group.querySelectorAll(".arch-option");
      for (var i = 0; i < options.length; i++) {
        var active = options[i] === opt;
        options[i].classList.toggle("is-active", active);
        options[i].setAttribute("aria-checked", active ? "true" : "false");
      }

      var card = group.parentNode;
      while (card && !(card.classList && card.classList.contains("download-card"))) {
        card = card.parentNode;
      }
      if (card) syncCardDownload(card);
    });
  }

  /** 全局拦截占位链接（href 以 #TODO- 开头）点击，改为 toast 提示。 */
  function bindPlaceholderIntercept() {
    document.addEventListener("click", function (event) {
      var node = event.target;
      while (node && node !== document && !(node.tagName && node.tagName.toLowerCase() === "a")) {
        node = node.parentNode;
      }
      if (!node || !node.getAttribute) return;
      if (node.classList && node.classList.contains("download-btn")) return; // 由状态机处理
      var href = node.getAttribute("href") || "";
      if (href.indexOf(PLACEHOLDER_PREFIX) === 0) {
        event.preventDefault();
        showToast(TOAST_TEXT);
      }
    });
  }

  /** 加载 manifest.json；任何失败（缺失/404/file://）回退到内嵌副本。 */
  function loadManifest() {
    if (!window.fetch) return Promise.resolve(FALLBACK_MANIFEST);
    return fetch("manifest.json", { cache: "no-cache" }).then(function (res) {
      if (!res.ok) throw new Error("manifest http " + res.status);
      return res.json();
    }).then(function (json) {
      if (!json || !json.platforms) return FALLBACK_MANIFEST;
      return json;
    }).catch(function () {
      return FALLBACK_MANIFEST;
    });
  }

  /* ======================================================================
   * P2-E：安装引导平台 Tab 切换（页面级下划线 Tab，role=tablist/tab/tabpanel）
   * ====================================================================== */
  function initGuideTabs() {
    var tabs = document.querySelectorAll(".guide-tab");
    if (!tabs.length) return;

    function activate(tab, moveFocus) {
      for (var i = 0; i < tabs.length; i++) {
        var t = tabs[i];
        var on = t === tab;
        t.classList.toggle("is-active", on);
        t.setAttribute("aria-selected", on ? "true" : "false");
        t.tabIndex = on ? 0 : -1;
        var panel = document.getElementById(t.getAttribute("aria-controls"));
        if (panel) {
          panel.hidden = !on;
          panel.classList.toggle("is-active", on);
        }
      }
      if (moveFocus) tab.focus();
    }

    for (var i = 0; i < tabs.length; i++) {
      (function (tab, index) {
        tab.addEventListener("click", function () { activate(tab, false); });
        tab.addEventListener("keydown", function (event) {
          var next = null;
          if (event.key === "ArrowRight") next = tabs[(index + 1) % tabs.length];
          else if (event.key === "ArrowLeft") next = tabs[(index - 1 + tabs.length) % tabs.length];
          else if (event.key === "Home") next = tabs[0];
          else if (event.key === "End") next = tabs[tabs.length - 1];
          if (next) {
            event.preventDefault();
            activate(next, true);
          }
        });
      })(tabs[i], i);
    }
  }

  /* ======================================================================
   * P2-E：FAQ 四类过滤 chips + 单项展开（200ms 高度动画由 CSS 承担）
   * ====================================================================== */
  function initFaq() {
    // 单项展开/收起
    var questions = document.querySelectorAll(".faq-q");
    for (var i = 0; i < questions.length; i++) {
      (function (btn) {
        btn.addEventListener("click", function () {
          var item = btn.parentNode;
          while (item && !(item.classList && item.classList.contains("faq-item"))) {
            item = item.parentNode;
          }
          if (!item) return;
          var open = item.getAttribute("data-open") === "true";
          item.setAttribute("data-open", open ? "false" : "true");
          btn.setAttribute("aria-expanded", open ? "false" : "true");
        });
      })(questions[i]);
    }

    // 类别过滤
    var chips = document.querySelectorAll(".faq-chip");
    var items = document.querySelectorAll(".faq-item");
    for (var j = 0; j < chips.length; j++) {
      (function (chip) {
        chip.addEventListener("click", function () {
          var filter = chip.getAttribute("data-filter");
          for (var k = 0; k < chips.length; k++) {
            var on = chips[k] === chip;
            chips[k].classList.toggle("is-active", on);
            chips[k].setAttribute("aria-pressed", on ? "true" : "false");
          }
          for (var m = 0; m < items.length; m++) {
            items[m].hidden = filter !== "all" && items[m].getAttribute("data-category") !== filter;
          }
        });
      })(chips[j]);
    }
  }

  /* ======================================================================
   * P2-E：渐入编排（IntersectionObserver，各触发一次）
   *   - Hero 标题行遮罩揭示（.hero-title → .is-revealed）
   *   - 全站分区渐入（[data-reveal] → .is-visible，错峰 ≤3 组）
   *   reduced-motion / 无 IO 支持时直接呈现终态。
   * ====================================================================== */
  function initReveals() {
    var reduced = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    var els = document.querySelectorAll("[data-reveal]");
    var title = document.querySelector(".hero-title");
    var i, g;

    // 错峰组：data-reveal-group 0/1/2 → 延迟 0/60/120ms（封顶第 3 组）
    for (i = 0; i < els.length; i++) {
      g = parseInt(els[i].getAttribute("data-reveal-group") || "0", 10);
      if (isNaN(g) || g < 0) g = 0;
      if (g > 2) g = 2;
      if (g > 0) els[i].style.setProperty("--reveal-delay", (g * 60) + "ms");
    }

    if (reduced || !("IntersectionObserver" in window)) {
      for (i = 0; i < els.length; i++) els[i].classList.add("is-visible");
      if (title) title.classList.add("is-revealed");
      return;
    }

    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -8% 0px" });
    for (i = 0; i < els.length; i++) io.observe(els[i]);

    if (title) {
      var titleObserver = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            title.classList.add("is-revealed");
            titleObserver.disconnect();
          }
        });
      }, { threshold: 0.3 });
      titleObserver.observe(title);
    }
  }

  function init() {
    // 与 manifest 无关的 UI 先行初始化，避免网络慢时阻塞交互与渐入
    initGuideTabs();
    initFaq();
    initReveals();

    loadManifest().then(function (manifest) {
      MANIFEST = manifest;
      hydrateCards();
      hydrateTrust();
      hydrateEnterprise();
      bindDownloadButtons();
      bindArchSelectors();
      var platform = detectPlatform();
      if (platform) applyRecommendation(platform);
      bindPlaceholderIntercept();
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
