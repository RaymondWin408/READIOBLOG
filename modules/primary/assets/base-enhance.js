/* ============================================================
   主基地局部增强脚本：昵称下方两句文字交替打字机
   第一句 → 停留 → 逐字删除 → 第二句 → 停留 → 逐字删除 → 循环
   - 首屏静态 HTML 已是第一句完整文字，JS 未加载也不会空白
   - prefers-reduced-motion: reduce 时直接保持静态第一句
   - 读屏读的是 .visually-hidden 里的两句完整文本，动效层 aria-hidden
   - 两句用 .is-cn 切换中文字体/颜色/字号，容器固定高度不跳动
   删除本文件（以及 index 里对应 <script>）即可关闭动效
   ============================================================ */
(function () {
  var CONFIG = {
    typeSpeed: 85,      // 每字打出间隔（ms）
    holdTime: 2400,     // 打满后停留
    deleteSpeed: 42,    // 每字删除间隔（ms）
    betweenTime: 760    // 删空后到下一句开始
  };

  var reduceQuery = window.matchMedia
    ? window.matchMedia("(prefers-reduced-motion: reduce)")
    : { matches: false };

  function parseTexts(box) {
    var attr = box.getAttribute("data-type-texts");
    if (attr) {
      try {
        var arr = JSON.parse(attr);
        if (Array.isArray(arr)) {
          return arr.filter(function (s) { return typeof s === "string" && s.length; });
        }
      } catch (e) {}
    }
    var single = box.getAttribute("data-type-text");
    return single ? [single] : [];
  }

  function init() {
    var box = document.querySelector("[data-typewriter]");
    if (!box) return;

    var texts = parseTexts(box);
    var line = box.querySelector(".tw-text");
    if (!texts.length || !line) return;

    /* 减少动态：维持静态完整第一句，光标保持隐藏 */
    if (reduceQuery.matches) {
      box.classList.remove("is-typing", "is-cn");
      line.textContent = texts[0];
      return;
    }

    var idx = 0;          // 当前句索引
    var text = texts[0];
    var visible = "";
    var timer = null;
    var stopped = false;
    var mode = "type";    // type → hold → delete → gap → type ...

    box.classList.add("is-typing");

    function syncStyle() {
      if (idx === 1) box.classList.add("is-cn");
      else box.classList.remove("is-cn");
    }
    syncStyle();

    function tick() {
      if (stopped) return;

      if (mode === "type") {
        if (visible.length < text.length) {
          visible = text.slice(0, visible.length + 1);
          line.textContent = visible;
          timer = setTimeout(tick, CONFIG.typeSpeed);
        } else {
          mode = "hold";
          timer = setTimeout(tick, CONFIG.holdTime);
        }
        return;
      }

      if (mode === "hold") {
        mode = "delete";
        timer = setTimeout(tick, CONFIG.deleteSpeed);
        return;
      }

      if (mode === "delete") {
        if (visible.length > 0) {
          visible = text.slice(0, visible.length - 1);
          line.textContent = visible;
          timer = setTimeout(tick, CONFIG.deleteSpeed);
        } else {
          idx = (idx + 1) % texts.length;
          text = texts[idx];
          visible = "";
          syncStyle();
          mode = "type";
          timer = setTimeout(tick, CONFIG.betweenTime);
        }
        return;
      }
    }

    /* 停止动画并还原成完整第一句（用于切换到减少动态） */
    function stop() {
      stopped = true;
      if (timer) clearTimeout(timer);
      box.classList.remove("is-typing", "is-cn");
      line.textContent = texts[0];
    }

    function onReduceChange(e) {
      if (e.matches) {
        stop();
      } else {
        stopped = false;
        idx = 0;
        text = texts[0];
        visible = "";
        syncStyle();
        box.classList.add("is-typing");
        line.textContent = "";
        tick();
      }
    }

    if (reduceQuery.addEventListener) {
      reduceQuery.addEventListener("change", onReduceChange);
    } else if (reduceQuery.addListener) {
      reduceQuery.addListener(onReduceChange);
    }

    /* 首屏先清空再开始逐字打出；清空后容器靠 min-height 占位 */
    visible = "";
    line.textContent = "";
    tick();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
