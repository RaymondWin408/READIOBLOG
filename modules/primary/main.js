/* ==========================================================================
   READIO · main.js
   --------------------------------------------------------------------------
   结构复刻自 liveout.cn（WordPress + Argon 主题）；交互与视觉为本项目的升级层。
   Argon 的原始结构提示散落在 styles.css 与各 HTML 的注释里，对照表见 README。

   模块
   01. 运行环境与工具
   02. 主题（redblue / light / system）
   03. 平滑滚动（Lenis + ScrollTrigger）
   04. 底层：Kali 龙（SVG 注入，红蓝渐变）
   05. 底层：海面粒子与涟漪（Canvas，红蓝双色）
   06. 视口入场
   07. 打字机
   08. 分类 / 标签筛选
   09. 文章渲染与评论区
   10. CD 唱片（五图轮换 + 滚动旋转 + 3D Tilt + 红蓝偏光）
   11. 表单演示、Toast、年份
   12. 启动
   ========================================================================== */

(function () {
  "use strict";

  /* 01. 运行环境 ----------------------------------------------------------- */
  var root = document.documentElement;
  var mqReduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  var reduceMotion = mqReduce.matches;
  var hasGSAP = typeof window.gsap !== "undefined";
  var hasST = hasGSAP && typeof window.ScrollTrigger !== "undefined";
  var canAnimate = hasGSAP && hasST && !reduceMotion;

  if (hasST) {
    gsap.registerPlugin(ScrollTrigger);
    gsap.defaults({ overwrite: "auto" });
  }

  var $ = function (sel, ctx) { return (ctx || document).querySelector(sel); };
  var $$ = function (sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); };

  function cssVar(name) {
    return getComputedStyle(root).getPropertyValue(name).trim();
  }

  /* 02. 主题：站点锁定「暗色赛博深海」，不再提供主题切换 --------------- */
  var themeListeners = [];   // 留给粒子：主题不再变，但保留这个钩子
  /* 03. 平滑滚动 ----------------------------------------------------------- */
  var lenis = null;
  var aboutSpin = null;   // initVinyl 暴露给 initChapters：按章节切换转唱片

  function initSmooth() {
    if (reduceMotion || typeof window.Lenis === "undefined") return;

    lenis = new Lenis({
      duration: 1.1,                 // 阻尼区间 1.0–1.2，超过就开始拖沓
      easing: function (t) { return Math.min(1, 1.001 - Math.pow(2, -10 * t)); },
      smoothWheel: true,
      wheelMultiplier: 1,
      touchMultiplier: 1.4,
      syncTouch: false               // 触屏保留原生滚动，优先帧率
    });

    if (hasST) {
      lenis.on("scroll", ScrollTrigger.update);
      gsap.ticker.add(function (time) { lenis.raf(time * 1000); });
      gsap.ticker.lagSmoothing(0);
    } else {
      var raf = function (t) { lenis.raf(t); requestAnimationFrame(raf); };
      requestAnimationFrame(raf);
    }

    document.addEventListener("click", function (e) {
      var link = e.target.closest('a[href^="#"]');
      if (!link) return;
      if (link.hasAttribute("data-face")) return;   // A/B 翻面自己处理
      var id = link.getAttribute("href");
      if (!id || id === "#") return;
      var target = document.querySelector(id);
      if (!target) return;
      e.preventDefault();
      lenis.scrollTo(target, { offset: -76, duration: 1.05 });
      if (history.replaceState) history.replaceState(null, "", id);
    });
  }

  /* 04. Kali 中国龙 --------------------------------------------------------
     内联 SVG 注入：颜色走 CSS 变量，主题切换时自动换色。
     全部装饰层 pointer-events: none（在 CSS 里），不挡任何可点击元素。
     ----------------------------------------------------------------------- */
  /* 04. 反置 Kali：用从壁纸里抠出的白龙剪影，CSS 水平镜像 -----------------
     assets/img/kali-dragon-neon.png = 白龙 alpha + 红→紫→蓝渐变着色。
     镜像写在 CSS：.bg__dragon img { transform: scaleX(-1) }，头朝左。
     ----------------------------------------------------------------------- */
  var KALI_IMG = "./assets/img/kali-dragon-neon.png";

  function initDragon() {
    $$(".bg__dragon").forEach(function (host) {
      if (host.querySelector("img")) return;
      var img = document.createElement("img");
      img.src = KALI_IMG;
      img.alt = "";
      img.decoding = "async";
      img.setAttribute("aria-hidden", "true");
      img.className = "bg__dragon-img";
      host.appendChild(img);
    });
  }
  /* 05. 海面粒子（红蓝对抗） ------------------------------------------------
     红蓝两种粒子共存于一张画布：近距离互斥，松手后慢慢归位。
     鼠标 / 手指移动会在轨迹上激起涟漪并把粒子推开；点击再补一次爆发。
     桌面 <= 96 个，移动 <= 42 个；reduced-motion 下只画一帧静态。
     ----------------------------------------------------------------------- */
  function initParticles() {
    var canvas = $(".bg__particles");
    if (!canvas) return;

    var ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = 0, h = 0;
    var isMobile = window.matchMedia("(max-width: 720px)").matches;
    var MAX = isMobile ? 30 : 64;

    var dots = [];
    var waves = [];
    var raf = null;
    var lastTime = 0;
    var palette = {
      red: [255, 110, 140],
      blue: [110, 150, 255],
      violet: [176, 107, 255]
    };
    var alphaBase = 0.75;

    // 指针位置（用于排斥）与轨迹记录（用于抛涟漪）
    var pointer = { x: -9999, y: -9999, active: false };
    var trail = { x: 0, y: 0, has: false };
    var trailFlip = 0;

    function hexToRgb(hex) {
      if (!hex) return null;
      var v = String(hex).trim().replace("#", "");
      if (v.length === 3) v = v[0] + v[0] + v[1] + v[1] + v[2] + v[2];
      var n = parseInt(v, 16);
      if (isNaN(n)) return null;
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }

    function rgba(c, a) {
      return "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + a.toFixed(3) + ")";
    }

    function readColors() {
      palette.red = hexToRgb(cssVar("--red")) || palette.red;
      palette.blue = hexToRgb(cssVar("--blue")) || palette.blue;
      palette.violet = hexToRgb(cssVar("--violet")) || palette.violet;
      alphaBase = parseFloat(cssVar("--particle-alpha")) || 0.72;
    }

    function resize() {
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      seed();
    }

    function seed() {
      dots = [];
      var count = Math.min(MAX, Math.round((w * h) / 15500));
      for (var i = 0; i < count; i++) {
        dots.push({
          x: Math.random() * w,
          y: Math.random() * h,
          vx: (Math.random() - 0.5) * 0.14,
          vy: (Math.random() - 0.5) * 0.14,
          r: Math.random() * 1.7 + 0.5,
          phase: Math.random() * Math.PI * 2,
          speed: 0.0004 + Math.random() * 0.0009,
          tint: Math.random() < 0.5 ? "red" : "blue",
          temp: 0
        });
      }
    }

    function frame(t) {
      if (!lastTime) lastTime = t;
      var dt = Math.min(48, t - lastTime);
      lastTime = t;

      /* 拖尾：不清空全屏，用 destination-out 逐帧衰减已有像素，留下轻微残影；
         不会把底色刷暗，背后的照片 / 龙纹层保持通透 */
      ctx.globalCompositeOperation = "destination-out";
      ctx.fillStyle = "rgba(0, 0, 0, 0.18)";
      ctx.fillRect(0, 0, w, h);
      /* 叠加发光：lighter 合成比 shadowBlur 省得多，光感更强 */
      ctx.globalCompositeOperation = "lighter";

      // 连线：同色用本色，红蓝之间用紫——「对抗」也是「交融」
      ctx.lineWidth = 0.6;
      for (var i = 0; i < dots.length; i++) {
        var a = dots[i];
        for (var j = i + 1; j < dots.length; j++) {
          var b = dots[j];
          var dx0 = a.x - b.x, dy0 = a.y - b.y;
          var d2 = dx0 * dx0 + dy0 * dy0;
          if (d2 < 13000) {
            var same = a.tint === b.tint;
            var o = (1 - d2 / 13000) * (same ? 0.13 : 0.09);
            ctx.strokeStyle = rgba(same ? palette[a.tint] : palette.violet, o);
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }
      }

      var R = 170;
      for (var k = 0; k < dots.length; k++) {
        var p = dots[k];

        // 指针排斥：越近推得越狠，离开后阻尼回稳
        if (pointer.active) {
          var dx = p.x - pointer.x, dy = p.y - pointer.y;
          var dist = Math.sqrt(dx * dx + dy * dy) || 1;
          if (dist < R) {
            var force = (1 - dist / R) * 0.62;
            p.vx += (dx / dist) * force;
            p.vy += (dy / dist) * force;
            p.temp = Math.min(1, p.temp + 0.08);
          }
        }
        p.vx *= 0.982;
        p.vy *= 0.982;
        p.temp *= 0.94;

        p.x += p.vx * dt * 0.06;
        p.y += p.vy * dt * 0.06;
        if (p.x < -12) p.x = w + 12;
        if (p.x > w + 12) p.x = -12;
        if (p.y < -12) p.y = h + 12;
        if (p.y > h + 12) p.y = -12;

        var tw = 0.45 + 0.55 * Math.sin(p.phase + t * p.speed);
        var alpha = Math.min(1, alphaBase * tw * (1 + p.temp * 0.9));
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r + p.temp * 0.9, 0, Math.PI * 2);
        ctx.fillStyle = rgba(palette[p.tint], alpha);
        ctx.fill();

        // 被推开时带一点同色拖尾
        if (p.temp > 0.35) {
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - p.vx * 6, p.y - p.vy * 6);
          ctx.strokeStyle = rgba(palette[p.tint], 0.18 * p.temp);
          ctx.lineWidth = p.r * 0.8;
          ctx.stroke();
        }
      }

      // 涟漪：红蓝交替，向外扩散时同时变淡
      for (var m = waves.length - 1; m >= 0; m--) {
        var wv = waves[m];
        wv.r += (wv.max - wv.r) * 0.055;
        wv.life -= 0.011;
        if (wv.life <= 0) { waves.splice(m, 1); continue; }
        ctx.beginPath();
        ctx.arc(wv.x, wv.y, wv.r, 0, Math.PI * 2);
        ctx.strokeStyle = rgba(palette[wv.tint], wv.life * 0.4);
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      ctx.globalCompositeOperation = "source-over";
      raf = requestAnimationFrame(frame);
    }

    function ripples(x, y, strength) {
      var tint = trailFlip++ % 3 === 0 ? "violet" : (trailFlip % 2 ? "red" : "blue");
      waves.push({
        x: x, y: y, r: 3,
        max: (strength || 1) * (74 + Math.random() * 46),
        life: strength > 1 ? 1 : 0.78,
        tint: tint
      });
      if (waves.length > 16) waves.splice(0, waves.length - 16);
    }

    function burst(x, y) {
      ripples(x, y, 1.7);
      var n = 12;
      for (var i = 0; i < n; i++) {
        var ang = (Math.PI * 2 * i) / n + Math.random() * 0.4;
        var sp = 0.45 + Math.random() * 0.55;
        dots.push({
          x: x, y: y,
          vx: Math.cos(ang) * sp,
          vy: Math.sin(ang) * sp,
          r: Math.random() * 1.4 + 0.6,
          phase: Math.random() * 6.28,
          speed: 0.002,
          tint: i % 2 ? "blue" : "red",
          temp: 1
        });
      }
      if (dots.length > MAX * 1.8) dots.splice(0, dots.length - MAX * 1.8);
    }

    function start() {
      if (raf) return;
      lastTime = 0;
      raf = requestAnimationFrame(frame);
    }
    function stop() {
      if (raf) cancelAnimationFrame(raf);
      raf = null;
    }

    readColors();
    resize();

    if (reduceMotion) {
      // 静态一帧：保留红蓝点阵，但完全不动
      ctx.clearRect(0, 0, w, h);
      dots.forEach(function (p) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = rgba(palette[p.tint], alphaBase * 0.65);
        ctx.fill();
      });
      return;
    }

    start();

    var resizeTimer = null;
    window.addEventListener("resize", function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () { readColors(); resize(); }, 180);
    });

    // 移动 / 滑动：粒子被推开，并在轨迹上抛涟漪。原生事件先攒帧，每帧最多算一次，避免高频重绘
    var idleTimer = null;
    var movePending = false, moveEvt = null;
    function moveApply() {
      movePending = false;
      if (!moveEvt) return;
      var e = moveEvt;
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.active = true;
      clearTimeout(idleTimer);
      idleTimer = setTimeout(function () { pointer.active = false; }, 780);

      var dx = trail.has ? e.clientX - trail.x : 999;
      var dy = trail.has ? e.clientY - trail.y : 999;
      if (!trail.has || dx * dx + dy * dy > 90 * 90) {
        ripples(e.clientX, e.clientY, 0.75);
        trail.x = e.clientX;
        trail.y = e.clientY;
        trail.has = true;
      }
    }
    window.addEventListener("pointermove", function (e) {
      moveEvt = e;
      if (movePending) return;
      movePending = true;
      requestAnimationFrame(moveApply);
    }, { passive: true });

    window.addEventListener("pointerleave", function () {
      pointer.active = false;
    }, { passive: true });

    window.addEventListener("pointerdown", function (e) {
      if (e.target.closest("input, textarea, button, select, a")) return;
      burst(e.clientX, e.clientY);
    }, { passive: true });

    window.addEventListener("blur", function () { pointer.active = false; });

    document.addEventListener("visibilitychange", function () {
      if (document.hidden) stop(); else start();
    });

    themeListeners.push(function () { readColors(); });
  }

  /* 06. 视口入场 ----------------------------------------------------------- */
  function initReveals() {
    var items = $$(".reveal");
    if (!items.length) return;

    if (!canAnimate) {
      items.forEach(function (el) { el.classList.add("reveal--static"); });
      return;
    }

    ScrollTrigger.batch(items, {
      start: "top 92%",
      once: true,
      onEnter: function (batch) {
        gsap.to(batch, {
          opacity: 1,
          y: 0,
          duration: 0.7,
          ease: "power2.out",
          stagger: 0.08,
          overwrite: true
        });
      }
    });
  }

  /* 07. 打字机 ------------------------------------------------------------- */
  function initTyping() {
    var el = $("[data-typing]");
    if (!el) return;

    var lines;
    try { lines = JSON.parse(el.getAttribute("data-typing")); } catch (err) { lines = null; }
    if (!lines || !lines.length) return;

    var caret = document.createElement("span");
    caret.className = "caret";
    caret.setAttribute("aria-hidden", "true");
    var textNode = document.createTextNode("");
    el.textContent = "";
    el.appendChild(textNode);
    el.appendChild(caret);

    if (reduceMotion) {
      textNode.nodeValue = lines[0];
      return;
    }

    var li = 0, ci = 0, deleting = false;

    function tick() {
      var line = lines[li];
      if (!deleting) {
        ci++;
        textNode.nodeValue = line.slice(0, ci);
        if (ci === line.length) {
          deleting = true;
          setTimeout(tick, 2200);
          return;
        }
        setTimeout(tick, 62 + Math.random() * 46);
      } else {
        ci--;
        textNode.nodeValue = line.slice(0, ci);
        if (ci === 0) {
          deleting = false;
          li = (li + 1) % lines.length;
          setTimeout(tick, 360);
          return;
        }
        setTimeout(tick, 26);
      }
    }
    setTimeout(tick, 420);
  }

  /* 08. 分类 / 标签筛选 ---------------------------------------------------- */
  function initFilters() {
    var bar = $("[data-filters]");
    if (!bar) return;

    var cards = $$(".post-card[data-cat]");
    var counter = $("[data-count]");
    var empty = $("[data-empty]");
    var state = { cat: "all", tag: "all" };

    // 侧边栏的「分类 / 标签」链接带 ?cat= ?tag= 进来，这里接住
    var params = new URLSearchParams(window.location.search);
    var initCat = params.get("cat");
    var initTag = params.get("tag");
    if (initCat) state.cat = initCat;
    if (initTag) state.tag = initTag;

    function syncPressed() {
      $$("[data-filter]", bar).forEach(function (b) {
        var type = b.getAttribute("data-filter");
        b.setAttribute("aria-pressed", String(b.getAttribute("data-value") === state[type]));
      });
    }

    function apply() {
      var shown = 0;
      cards.forEach(function (card) {
        var tags = (card.getAttribute("data-tags") || "").split("|");
        var okCat = state.cat === "all" || card.getAttribute("data-cat") === state.cat;
        var okTag = state.tag === "all" || tags.indexOf(state.tag) > -1;
        var visible = okCat && okTag;
        card.hidden = !visible;
        if (visible) shown++;
      });
      if (counter) counter.textContent = shown;
      if (empty) empty.hidden = shown !== 0;

      if (canAnimate && shown) {
        gsap.fromTo(
          cards.filter(function (c) { return !c.hidden; }),
          { opacity: 0, y: 12 },
          { opacity: 1, y: 0, duration: 0.4, ease: "power2.out", stagger: 0.035, overwrite: true }
        );
      }
      if (hasST) ScrollTrigger.refresh();
    }

    bar.addEventListener("click", function (e) {
      var btn = e.target.closest("[data-filter]");
      if (!btn) return;
      var type = btn.getAttribute("data-filter");     // cat | tag
      var value = btn.getAttribute("data-value");

      var group = $$('[data-filter="' + type + '"]', bar);
      group.forEach(function (b) { b.setAttribute("aria-pressed", String(b === btn)); });
      state[type] = value;
      apply();
    });

    syncPressed();
    apply();
  }

  /* 09. 文章数据与渲染 ------------------------------------------------------ */
  var POSTS = [
    {
      id: "raii",
      title: "RAII 不是「用类包一下」：C++ 资源管理的三个层次",
      excerpt: "很多人把 RAII 讲成「析构函数里 delete」。真正让它成立的，是所有权、异常安全与移动语义这三件事恰好咬合在一起。",
      date: "2026-12-03",
      cat: "C++",
      tags: ["C++", "内存", "RAII"],
      cover: "assets/img/cover-radius",
      coverAlt: "深灰表面上的圆角框与圆，示意对象边界",
      mode: "bg",
      comments: [
        { name: "阿岚", time: "12 月 3 日 22:14", text: "第三层「移动之后源对象仍然合法」这点太容易被忽略，我司代码里有一半的坑都在这。", reply: "对，写 operator= 的时候先想「我动完它还能不能用」。" },
        { name: "Nox", time: "12 月 4 日 09:02", text: "请问 scoped_lock 同时锁两个 mutex 算不算 RAII 的典型？" },
        { name: "半山", time: "12 月 4 日 15:40", text: "建议补一段 unique_ptr 自定义 deleter 的例子，用 C 接口时很实用。" }
      ],
      body: `
        <p>「RAII」这三个字母在面试里出现的频率高到有点失真。多数回答停在「构造函数获取资源、析构函数释放资源」，再补一句「所以不用手动 delete」。这话没错，但它只描述了形状，没有解释为什么这套机制能在真实代码里扛住异常。</p>

        <h2>第一层：作用域即生命周期</h2>
        <p>RAII 真正依赖的是语言的一条硬保证：栈对象的析构一定会发生。正常返回会发生，抛出异常也会发生，提前 return 同样会发生。于是「资源什么时候释放」这个问题，被翻译成了「变量什么时候离开作用域」。</p>
        <pre><code>void write_log(const std::string&amp; path) {
    std::ofstream out(path);        // 构造：拿到文件句柄
    out &lt;&lt; "start\\n";
    if (some_check()) return;       // 提前返回，out 照样析构
    out &lt;&lt; "done\\n";
}                                   // 析构：句柄关闭</code></pre>
        <p>这段代码里没有 try / catch，也没有 close。不是因为写得随意，而是因为不需要——编译器替你插入了清理点。</p>

        <h2>第二层：所有权要能说清楚</h2>
        <p>写多了会发现，真正难的不是「释放」，而是「谁来释放」。两个对象都以为自己拥有同一块内存，析构两次就是崩溃；谁都不敢释放，就是泄漏。RAII 的价值在于它把所有权变成了类型的一部分：</p>
        <ul>
          <li><code>std::unique_ptr</code>：独占，不能拷贝，只能移动。</li>
          <li><code>std::shared_ptr</code>：共享，引用计数归零才释放。</li>
          <li><code>std::weak_ptr</code>：观察，不参与所有权，用来打断循环引用。</li>
        </ul>
        <p>当你需要在一行注释里解释「这个指针归谁」时，通常说明类型选错了。</p>

        <h2>第三层：异常安全与移动语义</h2>
        <p>析构函数默认是 noexcept 的，这一点很关键：栈展开过程中如果析构再抛异常，程序会直接 terminate。所以析构里只做「不会失败」的清理，日志、重试、回调统统拿出去。</p>
        <p>另一半是移动。一个被移动过的对象仍然必须处于「可以析构、可以赋值」的合法状态，否则容器扩容时的一次 move 就会踩到空指针。这条约束写起来枯燥，却是标准库所有容器能安全工作的前提。</p>

        <h2>一个常被写错的例子</h2>
        <p>下面这段「自己管理锁」的代码，看起来很像 RAII，其实不是：</p>
        <pre><code>class LockGuard {
public:
    explicit LockGuard(std::mutex&amp; m) : m_(m) { m_.lock(); }
    ~LockGuard() { m_.unlock(); }        // 拷贝构造还在，灾难
private:
    std::mutex&amp; m_;
};</code></pre>
        <p>它漏掉了拷贝控制。一旦被按值传递，两个 guard 持同一把锁，析构两次 unlock，行为未定义。标准库的写法是把拷贝构造和拷贝赋值 delete 掉，或者直接用 <code>std::lock_guard</code>。</p>

        <blockquote>RAII 不是一种技巧，而是一种「让错误无法被写出来」的设计习惯。</blockquote>

        <p>下次写一个资源包装类时，可以按顺序问自己四句话：谁拥有它、能不能拷贝、移动之后源对象是否合法、析构会不会抛。四句都能答上来，这个类大概就站得住了。</p>
      `
    },
    {
      id: "systemd",
      title: "从零写一个 systemd service：把脚本变成服务",
      excerpt: "一个能跑起来的脚本和一个可靠的服务之间，差的是重启策略、日志归属和启动顺序。用三十分钟把这三件事补齐。",
      date: "2026-11-27",
      cat: "技术",
      tags: ["Linux", "systemd", "运维"],
      cover: "assets/img/cover-ctf",
      coverAlt: "深色背景上的节点与连线，示意服务依赖",
      mode: "bg",
      comments: [
        { name: "鹿鸣", time: "11 月 27 日 20:31", text: "RestartSec 和 StartLimitIntervalSec 的配合一直没搞明白，这下清楚了。" },
        { name: "十七", time: "11 月 28 日 10:12", text: "补充一点：User= 之后记得 WorkingDirectory 也要给，不然相对路径会炸。" }
      ],
      body: `
        <p>「我写了个脚本，怎么让它开机自启？」这个问题有一半的答案是 crontab，另一半是 systemd。前者简单，但没有重启策略、没有日志归属、也没有依赖顺序。真要当服务用，还是得写 unit。</p>

        <h2>先看一个最小可用的 unit</h2>
        <p>把它放到 <code>/etc/systemd/system/readio-agent.service</code>：</p>
        <pre><code>[Unit]
Description=READIO agent
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=reado
WorkingDirectory=/opt/readio
ExecStart=/opt/readio/bin/agent --config /etc/readio/agent.toml
Restart=on-failure
RestartSec=3
Environment=READIO_LOG=info

[Install]
WantedBy=multi-user.target</code></pre>
        <p>三行就能跑，但每一行都在解决一个具体问题。</p>

        <h2>Type 选错，日志就丢</h2>
        <p><code>Type=simple</code> 表示「ExecStart 一执行就算启动完成」。如果你的程序会 fork 到后台，就要用 <code>forking</code>，否则 systemd 会以为进程立刻退出了，然后按失败处理，反复重启。</p>
        <p>反过来，如果程序是前台常驻的（Go、Node、Python 的多数写法），就老老实实 <code>simple</code>，不要加 <code>&amp;</code>，也不要自己 daemonize。让 systemd 管进程，程序只管干活。</p>

        <h2>重启策略要配上限</h2>
        <p><code>Restart=on-failure</code> 只是开始。如果配置写错导致每次启动都失败，你会得到一个每三秒重启一次、把日志刷爆的服务。加两行限制：</p>
        <pre><code>StartLimitIntervalSec=60
StartLimitBurst=5</code></pre>
        <p>意思是 60 秒内最多重启 5 次，超过就进入 failed 状态，等人来看。这比无限重启体面得多。</p>

        <h2>日志：交给 journald</h2>
        <p>不要在脚本里自己 <code>&gt;&gt; app.log</code> 再配 logrotate。程序的 stdout / stderr 直接由 journald 接管：</p>
        <pre><code>journalctl -u readio-agent -f          # 实时
journalctl -u readio-agent --since "1 hour ago"
journalctl -u readio-agent -p err      # 只看错误</code></pre>
        <p>要落盘成文件也行，<code>StandardOutput=append:/var/log/reado/agent.log</code>，但轮转仍然建议交给 journald 的 <code>SystemMaxUse</code>。</p>

        <h2>改完 unit 的三步</h2>
        <ul>
          <li><code>systemctl daemon-reload</code>：unit 文件改了必须重载。</li>
          <li><code>systemctl enable --now readio-agent</code>：开机自启 + 立即启动。</li>
          <li><code>systemctl status readio-agent</code>：看 Active 与最近日志，别只看 exit code。</li>
        </ul>

        <blockquote>脚本关心「这一次跑通」，服务关心「下一次也能跑通」。</blockquote>

        <p>最后提醒一句：<code>User=</code> 之后，文件权限、相对路径、环境变量都会变。很多「本地能跑、服务起不来」的问题，都是这三件事之一。</p>
      `
    },
    {
      id: "mqtt",
      title: "用 MQTT 把一块开发板接进家里：从 topic 设计开始",
      excerpt: " broker 装好只是第一步。topic 怎么分层、QoS 怎么选、断线之后谁补状态，才是真正决定这套东西能不能长期跑下去的部分。",
      date: "2026-11-19",
      cat: "IoT",
      tags: ["IoT", "MQTT", "ESP32"],
      cover: "assets/img/cover-scroll",
      coverAlt: "叠放的半透明圆角层，示意 topic 的层级",
      mode: "cover",
      comments: [
        { name: "半山", time: "11 月 19 日 21:08", text: "retained 消息那一段很关键，我用它存温湿度最新值，订阅方一连上就有数据。" },
        { name: "Nox", time: "11 月 20 日 08:55", text: "想请教下 topic 里带设备 MAC 好不好？我总担心换板子要改配置。" }
      ],
      body: `
        <p>把 ESP32 连上家里的 Wi-Fi、往 broker 发一条温度，这件事一个下午就能做完。但要让它在半年后还稳定工作，得先把 topic 设计好。</p>

        <h2>topic 是接口，不是文件名</h2>
        <p>我见过最常见的写法是把所有信息塞进一个长字符串：<code>home/room1/sensor/temp/esp32-a4cf12/2026-11-19</code>。能跑，但没法用通配符批量订阅，也说不清谁是设备、谁是数据。</p>
        <p>比较稳的分层是四段：</p>
        <pre><code>home/{room}/{device}/{kind}
home/livingroom/thermo-01/state
home/livingroom/thermo-01/cmd
home/balcony/valve-02/state</code></pre>
        <p>这样 <code>home/+/+/state</code> 就能一次拿到全屋状态，<code>home/livingroom/#</code> 能拿到一个房间的全部消息。</p>

        <h2>QoS 不是越高越好</h2>
        <ul>
          <li><strong>QoS 0</strong>：发完就忘。适合高频传感器数据，丢一条无所谓。</li>
          <li><strong>QoS 1</strong>：至少一次，可能重复。适合控制指令，但要保证处理端幂等。</li>
          <li><strong>QoS 2</strong>：恰好一次，握手多、开销大。家用场景基本用不上。</li>
        </ul>
        <p>我的选择是：状态上报 QoS 0，控制指令 QoS 1，并且给每条指令带上一个自增序号，重复收到就直接丢弃。</p>

        <h2>retained：让新订阅者立刻有数据</h2>
        <p>把 <code>state</code> 主题设成 retained，broker 会保留最后一条消息。手机 App 一打开就连上，立刻能看到当前温度，而不用等下一次上报。这个细节对体验的影响，比换一块更快的板子大得多。</p>

        <h2>断线之后，谁负责补状态</h2>
        <p>设备掉线是常态，不是异常。我的做法是三层：</p>
        <ul>
          <li>设备端用 LWT（遗嘱消息）声明离线：连接时注册 <code>home/+/state</code> 的 offline 载荷，断线后 broker 自动代发。</li>
          <li>服务端维护一个「最后更新时间」，超过 3 分钟没更新就标灰，而不是标成 0。</li>
          <li>重连后设备立刻上报一次完整状态，不依赖增量。</li>
        </ul>

        <h2>一点安全上的常识</h2>
        <p>broker 不要裸奔在公网。至少做到：只开 8883（TLS），每个设备一套独立账号，ACL 限制到自己的 topic 前缀。家用路由器上把 1883 映射出去，等于把自己家的开关交给扫描器。</p>

        <blockquote>物联网的难点从来不是「连上」，而是「断了之后还能自愈」。</blockquote>

        <p>下一步我准备把这条链路接进 Home Assistant，用 MQTT discovery 自动生成实体，省掉手写配置的麻烦。</p>
      `
    },
    {
      id: "volatile",
      title: "volatile 治不了并发：一个嵌入式的真实坑",
      excerpt: "编译器优化掉一个「看起来没变」的循环，是新手最容易被吓到的一课。但 volatile 只解决可见性的一半，另一半要靠原子与内存序。",
      date: "2026-11-08",
      cat: "嵌入式",
      tags: ["嵌入式", "并发", "C"],
      cover: "assets/img/cover-less",
      coverAlt: "大片留白与一个蓝点，示意被优化掉的循环",
      mode: "cover",
      comments: [
        { name: "阿岚", time: "11 月 8 日 19:22", text: "「volatile 不提供原子性」这句应该印在每个开发板的丝印上。" },
        { name: "鹿鸣", time: "11 月 9 日 11:03", text: "用 C11 的 atomic_flag 重写了一遍，确实比 volatile 干净很多。" },
        { name: "十七", time: "11 月 10 日 09:47", text: "中断里改变量那一节能再展开讲讲吗？" }
      ],
      body: `
        <p>那天的现象很怪：板子上的 LED 应该在按键按下后点亮，实际却毫无反应。加了一句串口打印，又正常了。删掉打印，又坏。典型的优化问题。</p>

        <h2>编译器没有错</h2>
        <p>代码大致是这样：</p>
        <pre><code>int flag = 0;

void EXTI_IRQHandler(void) { flag = 1; }

int main(void) {
    while (!flag) { }
    led_on();
}</code></pre>
        <p>在 <code>-O2</code> 下，编译器看到 <code>flag</code> 在循环里没有被修改，于是把它提到寄存器里只读一次。循环变成 <code>while (1)</code>，中断改的是内存，寄存器里的副本永远不变。</p>

        <h2>volatile 修的是「读」，不是「原子」</h2>
        <p>给 <code>flag</code> 加上 <code>volatile</code>，循环会每次都去内存取值，现象消失。于是很多人记下一条口诀：「中断里改的变量要加 volatile」。这句话不算错，但只覆盖了一小半。</p>
        <p><code>volatile</code> 保证的是：每次访问都真实发生，顺序不被重排。它<strong>不保证</strong>：</p>
        <ul>
          <li>读-改-写是一个原子操作；</li>
          <li>多核之间的缓存一致性；</li>
          <li>和其他变量的相对顺序（在弱内存模型上）。</li>
        </ul>

        <h2>一个更危险的例子</h2>
        <pre><code>volatile int counter = 0;

void task_a(void) { counter++; }   // 读、加、写，三步
void task_b(void) { counter++; }</code></pre>
        <p>两个任务各跑一万次，最后的 counter 很可能小于两万。因为 <code>counter++</code> 在机器层面是 load / add / store，中间可以被切走。加 <code>volatile</code> 完全不管用，这里需要的是原子类型或临界区。</p>

        <h2>比较稳的三条规矩</h2>
        <ul>
          <li><strong>单字节标志位</strong>：中断与主循环之间，<code>volatile</code> + 单写单读通常够用。</li>
          <li><strong>计数器、队列、状态机</strong>：用 C11 的 <code>atomic_int</code> / <code>atomic_flag</code>，或者关中断的临界区。</li>
          <li><strong>多核共享</strong>：先想清楚内存序，再谈 volatile。</li>
        </ul>

        <h2>调试习惯</h2>
        <p>遇到「加了打印就好」的问题，先怀疑优化，而不是怀疑硬件。看反汇编比换板子快：<code>arm-none-eabi-objdump -d</code>，找到那个循环，看看条件判断还在不在。</p>

        <blockquote>volatile 是给「编译器」看的，不是给「CPU」看的。</blockquote>

        <p>把这句记住，能省掉很多个在深夜怀疑人生的时刻。</p>
      `
    },
    {
      id: "keyboard",
      title: "键盘、台灯与一杯茶：我的桌面仪式",
      excerpt: "换键盘不会让人变强，但它会让「坐下来开始工作」这件事变得容易一点。记录一下我现在桌上的东西，以及为什么留下它们。",
      date: "2026-10-29",
      cat: "生活",
      tags: ["生活", "桌面"],
      cover: "assets/img/cover-coffee",
      coverAlt: "暗背景中的咖啡杯与热气",
      mode: "cover",
      comments: [
        { name: "鹿鸣", time: "10 月 29 日 23:11", text: "「桌面上只留当下要用的东西」这条我准备抄走。" },
        { name: "半山", time: "10 月 30 日 14:20", text: "同款台灯，暖光确实比冷光更适合晚上写字。" }
      ],
      body: `
        <p>我的桌子不大，一米二，靠窗。左边一盏台灯，中间一块键盘，右边永远放着一只杯子。就这些。</p>

        <h2>键盘：安静比手感重要</h2>
        <p>用过一段时间的青轴，爽了两周，然后被自己吵到。现在是一把 65% 的静音红轴，没有小键盘，方向键挤在右下角。少掉的那一块桌面空间，比多出来的按键有用。</p>
        <p>键帽是浅灰配深灰，没有 RGB。不是因为不喜欢，而是晚上写东西时，颜色会抢注意力。</p>

        <h2>台灯：唯一不能省的东西</h2>
        <p>房间的主灯是白光，写字的时候太亮。台灯换成 3000K 的暖光，只照亮键盘和纸面，屏幕的亮度反而可以调低。眼睛累不累，很大程度取决于环境光和屏幕的对比，而不是屏幕本身。</p>

        <h2>杯子：一个强制休息的计时器</h2>
        <p>茶泡上，写完一段就喝一口。一杯见底，差不多该起来走两步。比起番茄钟，这个办法更物理，也更难作弊。</p>

        <h2>桌面上的三条规矩</h2>
        <ul>
          <li>只留当下要用的东西。数据线、旧板子、快递盒，全部进抽屉。</li>
          <li>屏幕垫高到视线平行。颈椎比效率重要。</li>
          <li>每天结束前清空一次桌面，第二天坐下就能开始。</li>
        </ul>

        <blockquote>仪式感不是为了让工作变神圣，是为了让「开始」这件事变得没有阻力。</blockquote>

        <p>写完这篇，茶也凉了。去续一杯。</p>
      `
    },
    {
      id: "debug",
      title: "调试的耐心：从 printf 到 gdb",
      excerpt: "printf 不是笨办法，乱加 printf 才是。把「在哪打、打什么、打完删不删」想清楚，它依然是性价比最高的手段。",
      date: "2026-10-15",
      cat: "技术",
      tags: ["调试", "gdb", "工具"],
      cover: "assets/img/cover-reading",
      coverAlt: "层叠的纸张，示意日志与断点",
      mode: "cover",
      comments: [
        { name: "Nox", time: "10 月 15 日 18:40", text: "「先复现，再缩小范围」这八个字值一整个调试课。" },
        { name: "阿岚", time: "10 月 16 日 10:05", text: "watchpoint 那段很有用，之前只知道 break。" }
      ],
      body: `
        <p>我见过两种极端：一种人遇到问题就加 printf，加到文件里全是打印；另一种人坚持只用 gdb，觉得打印是原始人的做法。两种都不太对。</p>

        <h2>先复现，再缩小范围</h2>
        <p>调试最贵的不是找原因，是找一个稳定的复现路径。能稳定复现，问题就已经解决了一半。我的习惯是先记下三件事：什么操作、什么环境、失败的概率。有了这三样，才谈得上二分。</p>
        <p>缩小范围的办法很朴素：把系统切成两半，看问题在哪一半。注释掉一半代码、换一个输入、绕过某一层——每切一次，范围小一半。</p>

        <h2>printf 的正确用法</h2>
        <pre><code>fprintf(stderr, "[%s:%d] fd=%d ret=%d errno=%d\\n",
        __FILE__, __LINE__, fd, ret, errno);</code></pre>
        <ul>
          <li>打到 stderr，别跟正常输出混在一起。</li>
          <li>带上文件、行号、errno，这三个信息能省掉一轮猜测。</li>
          <li>用宏包一层，方便统一关掉：<code>#define DBG(...) do { if (dbg_on) fprintf(stderr, __VA_ARGS__); } while (0)</code></li>
        </ul>
        <p>嵌入式场景下没有 stderr，就退化到串口或 RTT，思路一样。</p>

        <h2>gdb：把「猜」变成「看」</h2>
        <p>能上 gdb 的时候，尽量上。最常用的其实只有五个命令：</p>
        <pre><code>gdb ./app
(gdb) run
(gdb) bt              # 看调用栈
(gdb) frame 2         # 切到第 2 帧
(gdb) print *ptr      # 看数据
(gdb) watch counter   # 变量被改写时停下</code></pre>
        <p><code>watch</code> 尤其好用：一个变量莫名其妙变了值，与其全文搜索，不如让它自己报警。</p>

        <h2>core dump 是礼物</h2>
        <p>线上崩溃时，如果留下了 core 文件，等于现场被封存了。打开方式：</p>
        <pre><code>gdb ./app core.12345
(gdb) bt full</code></pre>
        <p>记得确认编译时带了 <code>-g</code>，且符号文件与线上二进制一致。否则栈里全是地址，等于没有。</p>

        <h2>最后一步：写下来</h2>
        <p>修完不要立刻关窗口。花三分钟写清楚：现象、原因、改法、怎么验证。下次遇到同类问题，这份记录比搜索引擎快。</p>

        <blockquote>调试能力的分水岭，不是会用多少工具，而是愿不愿意按顺序想。</blockquote>
      `
    }
  ];

  window.READIO_POSTS = POSTS;

  function fmtDate(iso) {
    var p = iso.split("-");
    return p[0] + " 年 " + parseInt(p[1], 10) + " 月 " + parseInt(p[2], 10) + " 日";
  }

  function findPost(id) {
    for (var i = 0; i < POSTS.length; i++) if (POSTS[i].id === id) return { post: POSTS[i], index: i };
    return null;
  }

  function commentNode(c) {
    var wrap = document.createElement("div");
    wrap.className = "comment";

    var av = document.createElement("span");
    av.className = "comment__avatar";
    av.setAttribute("aria-hidden", "true");
    av.textContent = (c.name || "?").slice(0, 1).toUpperCase();

    var body = document.createElement("div");

    var head = document.createElement("div");
    head.className = "comment__head";
    var name = document.createElement("span");
    name.className = "comment__name";
    name.textContent = c.name;
    var time = document.createElement("span");
    time.className = "comment__time";
    time.textContent = c.time;
    head.appendChild(name);
    head.appendChild(time);

    var text = document.createElement("p");
    text.className = "comment__text";
    text.textContent = c.text;

    body.appendChild(head);
    body.appendChild(text);

    if (c.reply) {
      var rep = document.createElement("p");
      rep.className = "comment__reply";
      rep.textContent = "READIO 回复：" + c.reply;
      body.appendChild(rep);
    }

    wrap.appendChild(av);
    wrap.appendChild(body);
    return wrap;
  }

  function renderPost() {
    var host = $("#post-body");
    if (!host) return;

    var id = new URLSearchParams(window.location.search).get("id");
    var found = findPost(id) || { post: POSTS[0], index: 0 };
    var post = found.post;

    document.title = post.title + " · READIO";

    var set = function (sel, text) {
      var el = $(sel);
      if (el) el.textContent = text;
    };

    set("#post-title", post.title);
    set("#post-excerpt", post.excerpt);
    set("#post-cat", post.cat);
    set("#post-comments-count", post.comments.length + " 条评论");
    set("#comments-count", post.comments.length + " 条");

    var time = $("#post-date");
    if (time) {
      time.setAttribute("datetime", post.date);
      time.textContent = fmtDate(post.date);
    }

    var desc = $('meta[name="description"]');
    if (desc) desc.setAttribute("content", post.excerpt);

    host.innerHTML = post.body;

    var list = $("#comment-list");
    if (list) {
      list.textContent = "";
      post.comments.forEach(function (c) { list.appendChild(commentNode(c)); });
    }

    var prev = POSTS[found.index - 1];
    var next = POSTS[found.index + 1];

    function fillPager(sel, target, emptyText) {
      var el = $(sel);
      if (!el) return;
      var title = $(".pager__title", el);
      if (!target) {
        el.setAttribute("href", "index.html");
        if (title) title.textContent = emptyText;
        return;
      }
      el.setAttribute("href", "post.html?id=" + encodeURIComponent(target.id));
      if (title) title.textContent = target.title;
    }
    fillPager("#pager-prev", prev, "已经是第一篇了");
    fillPager("#pager-next", next, "已经是最新一篇");
  }

  /* 10. CD 唱片 ------------------------------------------------------------ */
  function initDisc() {
    var disc = $("#disc");
    if (!disc) return;

    var stage = disc.closest(".disc-stage");
    var spin = $(".disc__spin", disc);

    // 五张封面随机轮换：淡入 + 轻微旋转切入。reduced-motion 下保持第一张不动。
    var covers = $$(".disc__cover", disc);
    if (covers.length > 1 && !reduceMotion) {
      var coverIdx = 0;
      setInterval(function () {
        if (document.hidden) return;
        covers[coverIdx].classList.remove("is-active");
        // 随机跳到另一张，避免总是 1→2→3 的顺序感
        var next = coverIdx;
        while (next === coverIdx) next = Math.floor(Math.random() * covers.length);
        coverIdx = next;
        covers[coverIdx].classList.add("is-active");
      }, 4600);
    }

    // 滚动进度绑定旋转（scrub：滚动停下，唱片就停）
    if (canAnimate) {
      gsap.to(disc, {
        rotation: 8,
        ease: "none",
        scrollTrigger: {
          trigger: stage,
          start: "top bottom",
          end: "bottom top",
          scrub: 1
        }
      });
    }

    // 悬停 3D Tilt + 金属反光跟随指针（触屏与 reduced-motion 跳过）
    var fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    if (!fine || reduceMotion) return;

    var rx = gsap.quickTo(disc, "rotationX", { duration: 0.5, ease: "power3.out" });
    var ry = gsap.quickTo(disc, "rotationY", { duration: 0.5, ease: "power3.out" });

    stage.addEventListener("pointermove", function (e) {
      var r = stage.getBoundingClientRect();
      var px = (e.clientX - r.left) / r.width;
      var py = (e.clientY - r.top) / r.height;
      rx((0.5 - py) * 16);
      ry((px - 0.5) * 16);
      disc.style.setProperty("--mx", (px * 100).toFixed(1) + "%");
      disc.style.setProperty("--my", (py * 100).toFixed(1) + "%");
    });

    stage.addEventListener("pointerleave", function () {
      rx(0);
      ry(0);
      disc.style.setProperty("--mx", "32%");
      disc.style.setProperty("--my", "22%");
    });

    if (spin) spin.style.animationPlayState = "running";
  }

  /* 10b. A-SIDE 唱片页 ----------------------------------------------------- */
  /* Kali 双龙：离子化解体 / 合体 ---------------------------------------
     用 PNG 的 alpha 采样出粒子目标点；指针落到龙身上时粒子向外飞散，
     指针离开后按弹簧+阻尼回位，回位完成后把画布让回给实体图片。 */
  function initKaliIons() {
    var boxes = $$(".kali-dragon[data-ion]");
    if (!boxes.length) return;

    var fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    var narrow = window.matchMedia("(max-width: 900px)").matches;
    if (!fine || narrow || reduceMotion) return;
    if (!window.requestAnimationFrame) return;

    var MAX_PARTS = 8600;

    function mix(a, b, t) { return Math.round(a + (b - a) * t); }

    function tint(t, warm) {
      t = Math.max(0, Math.min(1, t));
      if (warm) {                       // 红龙：红 → 品红 → 紫
        var k = t * 0.82;
        return "rgb(" + mix(255, 178, k) + "," + mix(66, 104, k) + "," + mix(96, 255, k) + ")";
      }
      var k2 = t;                       // 蓝龙：紫 → 蓝
      return "rgb(" + mix(158, 56, k2) + "," + mix(104, 124, k2) + "," + mix(255, 255, k2) + ")";
    }

    var layers = [];

    function b64ToBytes(s) {
      var bin = window.atob(s);
      var n = bin.length;
      var u = new Uint8Array(n);
      for (var i = 0; i < n; i++) u[i] = bin.charCodeAt(i);
      return u;
    }

    // 采样完成（无论来自像素还是预烘焙）后统一切换到粒子态
    function activate(L, box, parts, mask, cols, rows) {
      L.parts = parts;
      L.mask = mask;
      L.cols = cols;
      L.rows = rows;
      L.ready = true;
      box.setAttribute("data-ion-ready", "1");
      // 实体图让位给粒子：默认就是「量子态」，常态微浮动
      box.classList.add("is-live");
      L.state = "float";
      ensureLoop(L);
    }

    boxes.forEach(function (box) {
      var canvas = $(".kali-ion", box);
      var src = canvas && canvas.getAttribute("data-ion-src");
      if (!canvas || !src)
        return;
      var ctx = canvas.getContext("2d");
      if (!ctx) return;

      var layer = {
        box: box, canvas: canvas, ctx: ctx,
        W: canvas.width, H: canvas.height,
        parts: [], mask: null, cols: 0, rows: 0,
        state: "idle", raf: 0, last: 0, ready: false, mirrored: box.classList.contains("kali-dragon--r")
      };
      layers.push(layer);

      // 优先用预烘焙坐标（assets/ion/kali-ion.js）：
      // file:// 直接双击时 canvas 取色会被判跨域污染，之前会静默退回静态图，
      // 换成脚本里的坐标后，双击打开也能立刻看到粒子龙。
      var baked = (window.__KALI_ION__ || {})[box.getAttribute("data-ion")];
      if (baked && baked.w === layer.W && baked.h === layer.H && window.atob) {
        buildBaked(layer, box, baked);
      } else {
        var img = new Image();
        img.decoding = "async";
        img.onload = function () { build(layer, img); };
        img.src = src;
      }

      function build(L, im) {
        var sw = 208;
        var sh = Math.max(1, Math.round(sw * L.H / L.W));
        var off = document.createElement("canvas");
        off.width = sw; off.height = sh;
        var octx = off.getContext("2d");
        octx.drawImage(im, 0, 0, sw, sh);

        var data;
        try { data = octx.getImageData(0, 0, sw, sh).data; }
        catch (err) { return; }

        var cols = 92;
        var rows = Math.max(1, Math.round(cols * L.H / L.W));
        var mask = new Uint8Array(cols * rows);
        var hits = 0, x, y, a, i;
        var minX = sw, maxX = 0;
        for (y = 0; y < sh; y++) {
          for (x = 0; x < sw; x++) {
            a = data[((y * sw + x) << 2) + 3];
            if (a > 46) hits++;
            if (a > 60) { if (x < minX) minX = x; if (x > maxX) maxX = x; }
            if (a > 96) {
              var mx = Math.min(cols - 1, Math.floor(x / sw * cols));
              var my = Math.min(rows - 1, Math.floor(y / sh * rows));
              mask[my * cols + mx] = 1;
            }
          }
        }
        var step = Math.max(1, Math.ceil(Math.sqrt(hits / MAX_PARTS)));
        var parts = [];
        var warm = box.getAttribute("data-ion") === "red";
        var span = Math.max(1, maxX - minX);

        for (y = 0; y < sh; y += step) {
          for (x = 0; x < sw; x += step) {
            a = data[((y * sw + x) << 2) + 3];
            if (a <= 60) continue;
            var px = x / sw * L.W;
            var py = y / sh * L.H;
            parts.push({
              hx: px, hy: py, x: px, y: py, vx: 0, vy: 0,
              r: 1.55 + Math.random() * 1.7,
              al: 0.5 + Math.random() * 0.45,
              col: tint((x - minX) / span, warm),
              // 浮动参数：两条不同频率的正弦叠加，避免整片同步平移
              amp: 1.1 + Math.random() * 1.9,
              f1: 0.55 + Math.random() * 0.7,
              f2: 1.5 + Math.random() * 1.6,
              ph: Math.random() * Math.PI * 2,
              ph2: Math.random() * Math.PI * 2
            });
          }
        }

        activate(L, box, parts, mask, cols, rows);
      }

      // 走预烘焙坐标：不碰 getImageData，file:// 也能用
      function buildBaked(L, box, baked) {
        var mask = new Uint8Array(baked.cols * baked.rows);
        var mb = b64ToBytes(baked.mask);
        for (var i = 0; i < mask.length; i++) mask[i] = (mb[i >> 3] >> (i & 7)) & 1;

        var pb = b64ToBytes(baked.pts);
        var u16 = new Uint16Array(pb.buffer, pb.byteOffset, pb.length >> 1);
        var warm = box.getAttribute("data-ion") === "red";
        var parts = [];

        for (var k = 0; k < u16.length; k += 2) {
          var px = u16[k] / 10;
          var py = u16[k + 1] / 10;
          parts.push({
            hx: px, hy: py, x: px, y: py, vx: 0, vy: 0,
            r: 1.75 + Math.random() * 1.9,
            al: 0.52 + Math.random() * 0.44,
            col: tint((px / L.W * 208 - baked.minX) / baked.span, warm),
            amp: 1.1 + Math.random() * 1.9,
            f1: 0.55 + Math.random() * 0.7,
            f2: 1.5 + Math.random() * 1.6,
            ph: Math.random() * Math.PI * 2,
            ph2: Math.random() * Math.PI * 2
          });
        }

        activate(L, box, parts, mask, baked.cols, baked.rows);
      }

    });

    if (!layers.length) return;

    function hitTest(L, cx, cy) {
      if (!L.ready) return false;
      var r = L.box.getBoundingClientRect();
      if (!r.width || cx < r.left || cx > r.right || cy < r.top || cy > r.bottom) return false;
      var lx = (cx - r.left) / r.width;
      if (L.mirrored) lx = 1 - lx;
      var ly = (cy - r.top) / r.height;
      var mx = Math.min(L.cols - 1, Math.max(0, Math.floor(lx * L.cols)));
      var my = Math.min(L.rows - 1, Math.max(0, Math.floor(ly * L.rows)));
      for (var dy = -1; dy <= 1; dy++) {
        for (var dx = -1; dx <= 1; dx++) {
          var X = mx + dx, Y = my + dy;
          if (X < 0 || Y < 0 || X >= L.cols || Y >= L.rows) continue;
          if (L.mask[Y * L.cols + X]) return true;
        }
      }
      return false;
    }

    function ensureLoop(L) {
      if (L.raf) return;
      L.last = 0;
      L.raf = requestAnimationFrame(function (t) { tick(L, t); });
    }

    /* 粒子运动方程（每帧，dt 为秒；p 位置、v 速度、h 目标位）
       ---------------------------------------------------------------
       浮动态 float（默认态，主体本身就是粒子）：
         p.x = h.x + A·sin(ω1·t + φ)  + 0.45A·sin(ω2·t + φ2)
         p.y = h.y + A·cos(0.86ω1·t + φ) + 0.40A·cos(1.07ω2·t + φ2)
         α   = α0·(0.82 + 0.18·sin(1.6t + φ2))       ← 呼吸式明暗
       解体 dissolve：
         v ← (v + 径向冲量)·e^(-1.2·dt)，p ← p + v·dt，越界轻反弹
       合体 return：
         F = k·(h − p)（弹簧），v ← (v + F·dt)·μ，p ← p + v·dt
         k = 46（刚度，比解体更快收回）、μ = 0.84（阻尼）；邻域 1.1px 内吸附归位
       --------------------------------------------------------------- */
    function tick(L, now) {
      L.raf = 0;
      if (document.hidden) { L.raf = requestAnimationFrame(function (t) { tick(L, t); }); return; }

      var mode = L.state;
      // 浮动态 ~40fps：两条龙常驻近 1.7 万粒子，稍微省一点
      if (mode === "float" && L.lastDraw && now - L.lastDraw < 23) {
        L.raf = requestAnimationFrame(function (t) { tick(L, t); });
        return;
      }
      L.lastDraw = now;

      var dt = L.last ? Math.min(0.05, (now - L.last) / 1000) : 0.016;
      L.last = now;
      var tSec = now * 0.001;
      var ctx = L.ctx;
      var parts = L.parts;
      var i, p, dx, dy, alpha;

      ctx.clearRect(0, 0, L.W, L.H);
      ctx.globalCompositeOperation = "lighter";

      var settled = 0;
      var returning = mode === "return";

      for (i = 0; i < parts.length; i++) {
        p = parts[i];
        alpha = p.al;

        if (mode === "float") {
          p.x = p.hx + Math.sin(tSec * p.f1 + p.ph) * p.amp +
                Math.sin(tSec * p.f2 + p.ph2) * p.amp * 0.45;
          p.y = p.hy + Math.cos(tSec * p.f1 * 0.86 + p.ph) * p.amp * 0.9 +
                Math.cos(tSec * p.f2 * 1.07 + p.ph2) * p.amp * 0.4;
          p.vx = 0; p.vy = 0;
          alpha = p.al * (0.82 + 0.18 * Math.sin(tSec * 1.6 + p.ph2));
        } else if (returning) {
          dx = p.hx - p.x;
          dy = p.hy - p.y;
          p.vx += dx * 46 * dt;
          p.vy += dy * 46 * dt;
          p.vx *= 0.84;
          p.vy *= 0.84;
          p.x += p.vx * dt * 14;
          p.y += p.vy * dt * 14;
          if (Math.abs(dx) < 1.1 && Math.abs(dy) < 1.1) {
            p.x = p.hx; p.y = p.hy; p.vx = 0; p.vy = 0; settled++;
          }
        } else {
          p.vx *= 0.992;
          p.vy *= 0.992;
          p.vx += Math.sin((p.y + now * 0.035) * 0.018) * 46 * dt;
          p.vy += Math.cos((p.x + now * 0.03) * 0.018) * 46 * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          if (p.x < 14) { p.x = 14; p.vx = Math.abs(p.vx) * 0.35; }
          if (p.x > L.W - 14) { p.x = L.W - 14; p.vx = -Math.abs(p.vx) * 0.35; }
          if (p.y < 14) { p.y = 14; p.vy = Math.abs(p.vy) * 0.35; }
          if (p.y > L.H - 14) { p.y = L.H - 14; p.vy = -Math.abs(p.vy) * 0.35; }
        }

        // 边缘渐隐：避免粒子在画布边界上切出一条硬边
        var ex = Math.min(p.x, L.W - p.x);
        var ey = Math.min(p.y, L.H - p.y);
        var edge = Math.max(0, Math.min(1, Math.min(ex, ey) / 64));
        ctx.fillStyle = p.col;
        ctx.globalAlpha = alpha * 0.22 * edge;
        ctx.fillRect(p.x - p.r, p.y - p.r, p.r * 3, p.r * 3);
        ctx.globalAlpha = alpha * edge;
        ctx.fillRect(p.x, p.y, p.r, p.r);
      }
      ctx.globalAlpha = 1;

      if (returning && settled > parts.length * 0.9) {
        settle(L);
        return;
      }
      L.raf = requestAnimationFrame(function (t) { tick(L, t); });
    }

    // 收回完成 → 平滑接回漂浮态（不闪、不停帧）
    function settle(L) {
      L.state = "float";
      L.box.classList.remove("is-ion");
      L.box.classList.add("is-forming");
      setTimeout(function () { L.box.classList.remove("is-forming"); }, 360);
      L.lastDraw = 0;
    }    function dissolve(L, cx, cy) {
      if (!L.ready || L.state === "dissolve") return;
      L.state = "dissolve";
      L.box.classList.add("is-ion");
      L.box.classList.remove("is-forming");

      var r = L.box.getBoundingClientRect();
      var ox = ((cx - r.left) / (r.width || 1)) * L.W;
      var oy = ((cy - r.top) / (r.height || 1)) * L.H;
      if (L.mirrored) ox = L.W - ox;

      L.parts.forEach(function (p) {
        var ddx = p.x - ox;
        var ddy = p.y - oy;
        var d = Math.sqrt(ddx * ddx + ddy * ddy) || 1;
        var sp = 130 + Math.random() * 360;
        p.vx = ddx / d * sp + (Math.random() - 0.5) * 160;
        p.vy = ddy / d * sp + (Math.random() - 0.5) * 160;
      });
      ensureLoop(L);
    }

    function reform(L) {
      if (!L.ready || L.state !== "dissolve") return;
      L.state = "return";
      ensureLoop(L);
    }

    var pending = false;
    var lastEvt = null;

    function evaluate() {
      pending = false;
      if (!lastEvt) return;
      var cx = lastEvt.clientX;
      var cy = lastEvt.clientY;
      var any = false;
      layers.forEach(function (L) {
        var hit = hitTest(L, cx, cy);
        if (hit) { any = true; if (L.state !== "dissolve") dissolve(L, cx, cy); }
        else if (L.state === "dissolve") reform(L);
      });
      document.documentElement.classList.toggle("is-ion-hit", any);
    }

    document.addEventListener("pointermove", function (e) {
      lastEvt = e;
      if (!pending) { pending = true; requestAnimationFrame(evaluate); }
    }, { passive: true });

    document.addEventListener("pointerleave", function () {
      layers.forEach(function (L) { reform(L); });
    });

    window.addEventListener("blur", function () {
      layers.forEach(function (L) { reform(L); });
    });
  }

  /* 首页：量子场（全屏 canvas，红蓝双龙共用一套物理）
     ------------------------------------------------------------------
     状态机  float（常态）→ dissolve（解体）→ return（缓慢合体）→ float
       float   ：p.x = hx + A·sin(ω1·t+φ) + 0.45A·sin(ω2·t+φ2)，y 轴用 cos；
                 同一条龙内近邻（<30px）画极淡灰白连线，线随浮动实时变化。
       dissolve：v ← (v + 径向冲量 + 鼠标斥力)·e^(-1.1·dt)，p ← p + v·dt；
                 粒子两两做等质量弹性碰撞（法向分离 + 0.58 恢复系数），撞到视口边缘轻反弹。
       return  ：F = k·(h − p)，k = 11（比解体慢一个量级）、μ = 0.905，1.2px 内吸附；
                 收齐 92% 后回到 float。
     解体后 2.2–3.0s 自动进入 return（不因鼠标微动就立刻合体）。
     ------------------------------------------------------------------ */
  function initIonField() {
    // Logo 模式：首页改由 #logoIon 那一层按官方 Kali Logo 一比一重绘，
    // 老的烘焙粒子场整段让位（触发机制在那一层重新实现，见 index.html 尾部脚本）
    if (window.__LOGO_ION_MODE__) return;
    var field = $(".ion-field");
    var boxes = $$(".kali-dragon[data-ion]");
    if (!field || !boxes.length) return;

    var fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    var narrow = window.matchMedia("(max-width: 900px)").matches;
    if (reduceMotion || !window.requestAnimationFrame) return;

    /* 设备分档：弱机不「一刀切关掉」，少撒粒子照样跑，形态不变、只少几成密度。
       2 = 桌面正常 / 1 = 触屏或小内存少核 / 0 = 窄屏手机 */
    var cores = navigator.hardwareConcurrency || 4;
    var mem = navigator.deviceMemory || 4;
    var tier = narrow ? 0 : ((!fine || cores <= 4 || mem < 4) ? 1 : 2);
    var keep = tier === 2 ? 0.34 : (tier === 1 ? 0.24 : 0.13);

    var ctx = field.getContext("2d");
    if (!ctx) return;

    // 高分屏不必拉到 2x：1.5x 时粒子已经是「一颗一颗」的，填充率省掉一大半
    var dpr = Math.min(window.innerWidth > 1280 ? 1.5 : 2, window.devicePixelRatio || 1);
    if (tier === 0) dpr = Math.min(dpr, 1.25);   // 手机上再压一档，保住帧率
    var VW = 1, VH = 1;
    var dragons = [];
    var SPRITES = 10;
    var raf = 0, lastDraw = 0, lastTick = 0;
    var pointer = { x: -9999, y: -9999, has: false };
    var reArmTimer = 0;

    function mix(a, b, t) { return Math.round(a + (b - a) * t); }

    // 红龙：红 → 品红 → 紫；蓝龙：紫 → 蓝
    function tintRGB(t, warm) {
      t = Math.max(0, Math.min(1, t));
      if (warm) {
        var k = t * 0.82;
        return [mix(255, 178, k), mix(66, 104, k), mix(96, 255, k)];
      }
      return [mix(158, 56, t), mix(104, 124, t), 255];
    }

    function sprite(c) {
      var s = 24;
      var cv = document.createElement("canvas");
      cv.width = s; cv.height = s;
      var g = cv.getContext("2d");
      var grd = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      var rgb = c[0] + "," + c[1] + "," + c[2];
      grd.addColorStop(0, "rgba(" + rgb + ",0.92)");
      grd.addColorStop(0.16, "rgba(" + rgb + ",0.62)");
      grd.addColorStop(0.34, "rgba(" + rgb + ",0.18)");
      grd.addColorStop(0.66, "rgba(" + rgb + ",0.05)");
      grd.addColorStop(1, "rgba(" + rgb + ",0)");
      g.fillStyle = grd;
      g.beginPath();
      g.arc(s / 2, s / 2, s / 2, 0, Math.PI * 2);
      g.fill();
      return cv;
    }

    function b64ToBytes(s) {
      var bin = window.atob(s);
      var n = bin.length;
      var u = new Uint8Array(n);
      for (var i = 0; i < n; i++) u[i] = bin.charCodeAt(i);
      return u;
    }

    // 以 baked 的 92×67 掩码为底，向外膨胀 2 格 —— 命中范围比看起来大一圈
    function buildMask(baked) {
      var cols = baked.cols, rows = baked.rows;
      var raw = new Uint8Array(cols * rows);
      var mb = b64ToBytes(baked.mask);
      for (var i = 0; i < raw.length; i++) raw[i] = (mb[i >> 3] >> (i & 7)) & 1;

      var out = new Uint8Array(cols * rows);
      var R = 2;
      for (var y = 0; y < rows; y++) {
        for (var x = 0; x < cols; x++) {
          if (!raw[y * cols + x]) continue;
          for (var dy = -R; dy <= R; dy++) {
            for (var dx = -R; dx <= R; dx++) {
              var X = x + dx, Y = y + dy;
              if (X < 0 || Y < 0 || X >= cols || Y >= rows) continue;
              out[Y * cols + X] = 1;
            }
          }
        }
      }
      return { mask: out, cols: cols, rows: rows };
    }

    function loadDragon(box) {
      var key = box.getAttribute("data-ion");
      var B = (window.__KALI_ION__ || {})[key];
      if (!B || !window.atob) return null;

      var D = {
        box: box,
        warm: key === "red",
        mirrored: box.classList.contains("kali-dragon--r"),
        parts: [],
        cols: B.cols, rows: B.rows,
        mask: null,
        sprites: [],
        state: "float",
        until: 0,
        rect: null,
        armed: true,
        born: 0,
        cx: 0, cy: 0,
        phase: Math.random() * 6.283
      };

      var m = buildMask(B);
      D.mask = m.mask;

      for (var i = 0; i < SPRITES; i++) D.sprites.push(sprite(tintRGB(i / (SPRITES - 1), D.warm)));

      var pb = b64ToBytes(B.pts);
      var u16 = new Uint16Array(pb.buffer, pb.byteOffset, pb.length >> 1);
      var span = Math.max(1, B.span);

      for (var k = 0; k < u16.length; k += 2) {
        // 随机抽稀：烘焙点太密，全画会糊成实心条，抽稀后才是「一颗一颗」的量子点。
        // keep 按机器性能给，弱机上先保住帧率（见 initIonField 顶部的 KEEP 计算）
        if (Math.random() > keep) continue;
        var gx = u16[k] / 10;
        var gy = u16[k + 1] / 10;
        var t = ((gx / 884 * 208) - B.minX) / span;
        var bi = Math.max(0, Math.min(SPRITES - 1, Math.round(t * (SPRITES - 1))));
        var rgb = tintRGB(bi / (SPRITES - 1), D.warm);
        D.parts.push({
          gx: gx, gy: gy, hx: 0, hy: 0, x: 0, y: 0, vx: 0, vy: 0,
          size: 2.1 + Math.random() * 1.0,
          al: 0.34 + Math.random() * 0.22,
          bi: bi,
          rgb: rgb,
          css: "rgb(" + rgb[0] + "," + rgb[1] + "," + rgb[2] + ")",
          amp: 1.0 + Math.random() * 1.4,
          wph: gx * 0.014 + gy * 0.021,
          dirx: 0, diry: 0,
          lag: Math.random() * 0.75,
          rt: 0,
          f1: 0.5 + Math.random() * 0.8,
          f2: 1.4 + Math.random() * 1.8,
          ph: Math.random() * Math.PI * 2,
          ph2: Math.random() * Math.PI * 2
        });
      }

      // 按色板桶排序：绘制时 fillStyle 只需每桶切一次（原来是每粒拼一次字符串）
      D.parts.sort(function (a, b) { return a.bi - b.bi; });
      D.seg = null;
      D.segN = 0;

      return D;
    }

    boxes.forEach(function (box) {
      var D = loadDragon(box);
      if (D) {
        dragons.push(D);
        box.classList.add("is-live");
      }
    });

    if (!dragons.length) return;

    function resize() {
      VW = Math.max(1, window.innerWidth);
      VH = Math.max(1, window.innerHeight);
      field.width = Math.round(VW * dpr);
      field.height = Math.round(VH * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      measure();
    }

    // 把每颗粒子的 home 换算到视口坐标（跟随窗口变化 / 龙的呼吸缩放）
    // 性能点：rect 没变就直接跳过 —— 以前每帧给几千颗粒子重算一遍 home，
    // 现在是「窗口变了才量」，一帧就省掉上万次乘加和对象写入。
    function measure() {
      dragons.forEach(function (D) {
        var r = D.box.getBoundingClientRect();
        var o = D.rect;
        if (o && r.left === o.left && r.top === o.top &&
            r.width === o.width && r.height === o.height) return;
        D.rect = r;
        if (!r.width) return;
        D.cx = r.left + r.width / 2;
        D.cy = r.top + r.height / 2;
        var kx = r.width / 884, ky = r.height / 642;
        for (var i = 0; i < D.parts.length; i++) {
          var p = D.parts[i];
          var lx = D.mirrored ? (884 - p.gx) : p.gx;
          p.hx = r.left + lx * kx;
          p.hy = r.top + p.gy * ky;
          if (D.state === "float") { p.x = p.hx; p.y = p.hy; }
        }
      });
    }

    function hit(D, cx, cy) {
      var r = D.rect;
      if (!r || !r.width) return false;
      var pad = r.width * 0.06;
      if (cx < r.left - pad || cx > r.right + pad || cy < r.top - pad || cy > r.bottom + pad) return false;
      var lx = (cx - r.left) / r.width;
      if (D.mirrored) lx = 1 - lx;
      var ly = (cy - r.top) / r.height;
      var mx = Math.min(D.cols - 1, Math.max(0, Math.floor(lx * D.cols)));
      var my = Math.min(D.rows - 1, Math.max(0, Math.floor(ly * D.rows)));
      for (var dy = -1; dy <= 1; dy++) {
        for (var dx = -1; dx <= 1; dx++) {
          var X = mx + dx, Y = my + dy;
          if (X < 0 || Y < 0 || X >= D.cols || Y >= D.rows) continue;
          if (D.mask[Y * D.cols + X]) return true;
        }
      }
      return false;
    }

    function dissolve(D, cx, cy) {
      D.state = "dissolve";
      D.armed = false;
      document.documentElement.classList.add("is-ion-scattered");
      D.born = performance.now();
      clearTimeout(D._armT);
      D.until = D.born + 2200 + Math.random() * 800;
      var ox = cx, oy = cy;
      if (ox < 0) { ox = D.rect.left + D.rect.width / 2; oy = D.rect.top + D.rect.height / 2; }

      for (var i = 0; i < D.parts.length; i++) {
        var p = D.parts[i];
        var dx = p.x - ox, dy = p.y - oy;
        var d = Math.sqrt(dx * dx + dy * dy) || 1;
        // 随机方向为主 + 一点「被撞开」的外向偏置：解体后铺满整屏，而不是单向冲向左上角
        // 规整的径向冲量：同一方向的粒子一起走，靠距离决定速度（近快远慢），只留一点点抖动
        // 爆发式解体：近处稍慢、远处更快，整体是「炸开」的，不再缓缓飘散
        var sp = 880 + 1500 * (0.30 + 0.70 * Math.min(1, d / 460)) + Math.random() * 260;
        p.dirx = dx / d;
        p.diry = dy / d;
        p.vx = p.dirx * sp + (Math.random() - 0.5) * 26;
        p.vy = p.diry * sp + (Math.random() - 0.5) * 26;
      }
      ensureLoop();
    }

    function reform(D, fast) {
      if (D.state !== "dissolve") return;
      D.state = "return";
      for (var i = 0; i < D.parts.length; i++) {
        var p = D.parts[i];
        p.rt = 0;
        p.bx = p.x; p.by = p.y;
        var dist = Math.sqrt((p.hx - p.x) * (p.hx - p.x) + (p.hy - p.y) * (p.hy - p.y));
        // 控制点落在「解体时飞出去的反方向」上：先沿原路往回拉，再弯回原位
        var dx = p.dirx || 0, dy = p.diry || 0;
        var dl = Math.sqrt(dx * dx + dy * dy) || 1;
        // 点击合体是「被吸回去」：弯曲量更小、几乎走直线，像被引力直接拽回家
        var bend = fast ? 0.22 : 0.46;
        p.cx = p.bx - dx / dl * dist * bend;
        p.cy = p.by - dy / dl * dist * bend;
        p.dur = fast ? (0.28 + Math.random() * 0.12) : (0.42 + Math.random() * 0.30);
        p.lag2 = fast ? Math.random() * 0.07 : Math.random() * 0.12;
      }
      D.fast = !!fast;
      ensureLoop();
    }

    function ensureLoop() {
      if (raf) return;
      lastTick = 0;
      raf = requestAnimationFrame(frame);
    }

    /* ---- 碰撞：24px 网格 + 链表，等质量弹性碰撞 ---- */
    var cell = 26;
    var gw = 0, gh = 0, head = null, next = null;

    function buildGrid(all) {
      gw = Math.max(1, Math.ceil(VW / cell));
      gh = Math.max(1, Math.ceil(VH / cell));
      var n = gw * gh;
      if (!head || head.length !== n) head = new Int32Array(n);
      if (!next || next.length !== all.length) next = new Int32Array(all.length);
      head.fill(-1);
      for (var i = 0; i < all.length; i++) {
        var p = all[i];
        var cx = Math.min(gw - 1, Math.max(0, (p.x / cell) | 0));
        var cy = Math.min(gh - 1, Math.max(0, (p.y / cell) | 0));
        var c = cy * gw + cx;
        next[i] = head[c];
        head[c] = i;
      }
    }

    function collide(all) {
      buildGrid(all);
      for (var i = 0; i < all.length; i++) {
        var a = all[i];
        var cx = Math.min(gw - 1, Math.max(0, (a.x / cell) | 0));
        var cy = Math.min(gh - 1, Math.max(0, (a.y / cell) | 0));
        for (var oy = 0; oy <= 1; oy++) {
          for (var ox = -1; ox <= 1; ox++) {
            if (oy === 0 && ox < 0) continue;
            if (oy === 0 && ox === 0) { /* 同格从 next 开始 */ }
            var X = cx + ox, Y = cy + oy;
            if (X < 0 || Y < 0 || X >= gw || Y >= gh) continue;
            var j = head[Y * gw + X];
            while (j !== -1) {
              if (j > i) {
                var b = all[j];
                var dx = b.x - a.x, dy = b.y - a.y;
                var d2 = dx * dx + dy * dy;
                var rad = 5.2;
                if (d2 > 0.0001 && d2 < rad * rad) {
                  var d = Math.sqrt(d2);
                  var nx = dx / d, ny = dy / d;
                  var overlap = (rad - d) * 0.5;
                  a.x -= nx * overlap; a.y -= ny * overlap;
                  b.x += nx * overlap; b.y += ny * overlap;
                  var rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
                  if (rel < 0) {
                    var imp = -(1.58) * rel * 0.5;   // (1+e)/2，e=0.58
                    a.vx -= imp * nx; a.vy -= imp * ny;
                    b.vx += imp * nx; b.vy += imp * ny;
                  }
                }
              }
              j = next[j];
            }
          }
        }
      }
    }

    var all = [];
    function collect() {
      all.length = 0;
      for (var d = 0; d < dragons.length; d++) {
        var ps = dragons[d].parts;
        for (var i = 0; i < ps.length; i++) all.push(ps[i]);
      }
      return all;
    }

    /* ---- 连线：30px 网格的近邻 ----
       网格重建 + 近邻搜索是这一层最贵的部分：改成隔帧重建线段表，
       每帧只把表里的线段描一遍（连线本来就是流动的，隔帧看不出来）。 */
    var lHead = null, lNext = null, lw = 0, lh = 0;
    function updateLinks(D) {
      if (tier === 0) return;   // 手机上直接不要连线层
      var ps = D.parts, n = ps.length, LC = 30;
      lw = Math.max(1, Math.ceil(VW / LC));
      lh = Math.max(1, Math.ceil(VH / LC));
      var cells = lw * lh;
      if (!lHead || lHead.length !== cells) lHead = new Int32Array(cells);
      if (!lNext || lNext.length !== n) lNext = new Int32Array(n);
      lHead.fill(-1);
      var i, c, cx, cy;
      for (i = 0; i < n; i++) {
        var pp = ps[i];
        cx = Math.min(lw - 1, Math.max(0, (pp.x / LC) | 0));
        cy = Math.min(lh - 1, Math.max(0, (pp.y / LC) | 0));
        c = cy * lw + cx;
        lNext[i] = lHead[c];
        lHead[c] = i;
      }
      if (!D.seg || D.seg.length < n * 8) D.seg = new Float32Array(n * 8);
      var seg = D.seg, m = 0;
      for (i = 0; i < n; i++) {
        var A = ps[i];
        cx = Math.min(lw - 1, Math.max(0, (A.x / LC) | 0));
        cy = Math.min(lh - 1, Math.max(0, (A.y / LC) | 0));
        for (var oy = 0; oy <= 1; oy++) {
          for (var ox = -1; ox <= 1; ox++) {
            if (oy === 0 && ox <= 0) continue;
            var X = cx + ox, Y = cy + oy;
            if (X < 0 || Y < 0 || X >= lw || Y >= lh) continue;
            var j = lHead[Y * lw + X];
            while (j !== -1) {
              if (j > i) {
                var B = ps[j];
                var dx = B.x - A.x, dy = B.y - A.y;
                if (dx < LC && dx > -LC && dy < LC && dy > -LC && dx * dx + dy * dy < LC * LC) {
                  if (m + 4 <= seg.length) {
                    seg[m++] = A.x; seg[m++] = A.y; seg[m++] = B.x; seg[m++] = B.y;
                  }
                }
              }
              j = lNext[j];
            }
          }
        }
      }
      D.segN = m;
    }

    function strokeSegs(D) {
      var seg = D.seg, n = D.segN || 0;
      if (!n) return;
      ctx.beginPath();
      for (var i = 0; i < n; i += 4) {
        ctx.moveTo(seg[i], seg[i + 1]);
        ctx.lineTo(seg[i + 2], seg[i + 3]);
      }
      ctx.strokeStyle = "rgba(202,214,238,0.085)";
      ctx.lineWidth = 0.75;
      ctx.stroke();
    }

    /* 帧率自适应：慢下来先砍光晕层，再降连线刷新频率。
       解体 / 合体的轨迹和时长一点不动，只是少画几层雾。 */
    var perf = { ema: 16, low: false, tick: 0 };

    function frame(now) {
      raf = 0;
      if (document.hidden) { raf = requestAnimationFrame(frame); return; }

      var raw = lastTick ? (now - lastTick) : 16;
      var dt = Math.min(0.05, raw / 1000);
      lastTick = now;

      // 32fps：4000+ 粒子 + 连线 + 碰撞，这档最稳
      if (lastDraw && now - lastDraw < 30) { raf = requestAnimationFrame(frame); return; }
      perf.ema += (Math.min(60, raw) - perf.ema) * 0.08;
      if (perf.ema > 40) perf.low = true;
      else if (perf.ema < 27) perf.low = false;
      lastDraw = now;
      perf.tick++;

      var tSec = now * 0.001;
      measure();

      // 关键：lighter 模式下 clearRect 是无效的，必须先切回 source-over 再清
      ctx.globalCompositeOperation = "source-over";
      ctx.clearRect(0, 0, VW, VH);
      ctx.globalCompositeOperation = "lighter";

      var dissolving = false;
      for (var d = 0; d < dragons.length; d++) {
        var D = dragons[d];

        if (D.state === "float") {
          // 以龙的中心为圆心做 0.7% 的整体呼吸缩放（像胸腔起伏）
          var bc = 1 + Math.sin(tSec * 0.85 + D.phase) * 0.007;
          for (var i = 0; i < D.parts.length; i++) {
            var p = D.parts[i];
            // 整片同相位的行波：相位只由位置决定，所以整条龙像被水波推着轻轻起伏
            var ph = p.wph + tSec * 0.85;
            // 湍流：两条异频正弦相乘，相位绑在原图坐标上 → 局部持续微动，但整体形态不散
            var tb = Math.sin(tSec * 2.2 + p.ph + p.gx * 0.045) *
                     Math.cos(tSec * 1.35 + p.gy * 0.04 + p.ph2 * 0.4);
            var bx = p.hx + (p.hx - D.cx) * (bc - 1);
            var by = p.hy + (p.hy - D.cy) * (bc - 1);
            p.x = bx + Math.sin(ph) * p.amp + tb * 1.5;
            p.y = by + Math.cos(ph * 0.82 + 0.6) * p.amp * 0.8 + tb * 1.1;
            p.vx = 0; p.vy = 0;
          }
          if ((perf.tick & 1) === 0) updateLinks(D);
          strokeSegs(D);
        } else if (D.state === "return") {
          // 缓慢合体：沿解体原路（二次贝塞尔）错峰归位，smoothstep 让中段匀速、首尾轻缓
          var settled = 0;
          for (var m = 0; m < D.parts.length; m++) {
            var q = D.parts[m];
            q.rt += dt;
            var u = (q.rt - q.lag2) / q.dur;
            if (u <= 0) {
              q.x += q.vx * dt * 0.55;
              q.y += q.vy * dt * 0.55;
              q.vx *= 0.972; q.vy *= 0.972;
            } else if (u < 1) {
              // 合体两档缓动：点击召回用 easeOutQuint（一上来就猛冲、末端被死死吸住），
              // 普通回位用 easeOutCubic，末段更软一点
              var ic = 1 - u;
              var e = D.fast ? 1 - Math.pow(2, -10 * u) : 1 - ic * ic * ic;
              var iu = 1 - e;
              q.x = iu * iu * q.bx + 2 * iu * e * q.cx + e * e * q.hx;
              q.y = iu * iu * q.by + 2 * iu * e * q.cy + e * e * q.hy;
            } else {
              q.x = q.hx; q.y = q.hy;
              settled++;
            }
          }
          if ((perf.tick & 1) === 0) updateLinks(D);
          strokeSegs(D);
          if (settled > D.parts.length * 0.94) {
            D.state = "float";
            D.armed = false;
            var allHome = true;
            for (var z = 0; z < dragons.length; z++) {
              if (dragons[z].state !== "float") allHome = false;
            }
            if (allHome) document.documentElement.classList.remove("is-ion-scattered");
          }
        } else {
          dissolving = true;
          for (var n = 0; n < D.parts.length; n++) {
            var r0 = D.parts[n];
            r0.vx *= 0.9955;
            r0.vy *= 0.9955;
            // 游离态：速度掉到几乎静止时补一点慢速乱流，粒子像沉在气流里缓缓漂，
            // 而不是「冻」在屏幕上等点击（点击之前一直保持这个状态）
            var sp2 = r0.vx * r0.vx + r0.vy * r0.vy;
            if (sp2 < 900) {
              var dr = tSec * 0.55 + r0.ph;
              r0.vx += Math.cos(dr + r0.gy * 0.012) * 6.5 * dt;
              r0.vy += Math.sin(dr * 1.27 + r0.gx * 0.01) * 5.5 * dt;
            }
            // 鼠标斥力：光标附近 140px 内的粒子被推开
            if (pointer.has) {
              var mx = r0.x - pointer.x, my = r0.y - pointer.y;
              var md2 = mx * mx + my * my;
              if (md2 < 19600) {
                var md = Math.sqrt(md2) || 1;
                var f = (1 - md / 140) * 520;
                r0.vx += mx / md * f * dt;
                r0.vy += my / md * f * dt;
              }
            }
            r0.x += r0.vx * dt;
            r0.y += r0.vy * dt;
            // 边缘软推力：靠边越近被推回来越快，避免粒子堆在屏幕四边
            var pad = 80;
            if (r0.x < pad) r0.vx += (pad - r0.x) * 3.2 * dt;
            if (r0.x > VW - pad) r0.vx -= (r0.x - (VW - pad)) * 3.2 * dt;
            if (r0.y < pad) r0.vy += (pad - r0.y) * 3.2 * dt;
            if (r0.y > VH - pad) r0.vy -= (r0.y - (VH - pad)) * 3.2 * dt;
            if (r0.x < 4) { r0.x = 4; r0.vx = Math.abs(r0.vx) * 0.32; }
            if (r0.x > VW - 4) { r0.x = VW - 4; r0.vx = -Math.abs(r0.vx) * 0.32; }
            if (r0.y < 4) { r0.y = 4; r0.vy = Math.abs(r0.vy) * 0.32; }
            if (r0.y > VH - 4) { r0.y = VH - 4; r0.vy = -Math.abs(r0.vy) * 0.32; }
          }
        }
      }

      // 碰撞隔帧算：可见差异几乎没有，开销直接减半
      if (dissolving && (perf.tick & 1) === 0) collide(collect());

      // 画点：一层极淡的彩色光晕（给质感）+ 一粒锐利的小方点（给锐度）
      for (var dd = 0; dd < dragons.length; dd++) {
        var DD = dragons[dd];
        var alphaScale = DD.state === "float" ? 1 : 0.95;
        var ps2 = DD.parts;

        // 光晕层：隔一粒画一粒（alpha 补回来），drawImage 次数直接减半
        if (!perf.low && tier > 0) {
          for (var h = ps2.length - 1; h >= 0; h -= 2) {
            var pg = ps2[h];
            var hs = pg.size * 3.4;
            ctx.globalAlpha = pg.al * 0.15 * alphaScale;
            ctx.drawImage(DD.sprites[pg.bi], (pg.x - hs / 2) | 0, (pg.y - hs / 2) | 0, hs | 0, hs | 0);
          }
        }

        // 实心小点：粒子按色板桶排过序，fillStyle 从「每粒拼一次字符串」降到「每桶一次」
        // （比的是颜色串本身的值，龙角那几粒自带浅色，不会被打回桶色）
        var cur = "";
        for (var k = 0; k < ps2.length; k++) {
          var pt = ps2[k];
          if (pt.css !== cur) { cur = pt.css; ctx.fillStyle = cur; }
          var s2 = pt.size;
          ctx.globalAlpha = pt.al * alphaScale;
          ctx.fillRect(pt.x - s2 / 2, pt.y - s2 / 2, s2, s2);
        }
      }
      ctx.globalAlpha = 1;

      raf = requestAnimationFrame(frame);
    }

    // 鼠标：悬停落到龙身上就解体；解体后**不再自动合体**，一直保持游离，
    // 直到用户在龙身有效范围里点了一下，才被引力拽回去
    function onMove(e) {
      pointer.x = e.clientX; pointer.y = e.clientY; pointer.has = true;
      var any = false;
      var i, D;

      for (i = 0; i < dragons.length; i++) {
        if (hit(dragons[i], e.clientX, e.clientY)) { any = true; break; }
      }

      // 双龙是一体：碰到任意一条，两条一起从光标处炸开
      if (any) {
        for (i = 0; i < dragons.length; i++) {
          D = dragons[i];
          if (D.state === "float" && D.armed) dissolve(D, e.clientX, e.clientY);
        }
      } else {
        // 离开龙身：只是重新上膛（下次再扫过来还能再炸），绝不自动合体
        for (i = 0; i < dragons.length; i++) {
          D = dragons[i];
          if (D.state === "float" && !D.armed) {
            clearTimeout(D._armT);
            D._armT = setTimeout(function (d) { return function () { d.armed = true; }; }(D), 240);
          }
        }
      }

      document.documentElement.classList.toggle("is-ion-hit", any);
    }

    // 点击才算「合体指令」：命中区按原图轮廓算，粒子飞出去多远都能点得回来
    function onClick(e) {
      if (e.button !== undefined && e.button !== 0) return;
      var any = false;
      for (var i = 0; i < dragons.length; i++) {
        if (hit(dragons[i], e.clientX, e.clientY)) { any = true; break; }
      }
      // 点空白处不响应 —— 合体必须点在龙身上
      if (!any) return;
      for (var j = 0; j < dragons.length; j++) {
        if (dragons[j].state === "dissolve") reform(dragons[j], true);
      }
    }

    document.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("click", onClick);
    document.addEventListener("pointerleave", function () {
      pointer.has = false;
      pointer.x = -9999; pointer.y = -9999;
      document.documentElement.classList.remove("is-ion-hit");
    });
    window.addEventListener("resize", resize);
    window.addEventListener("blur", function () { pointer.has = false; });

    resize();
    measure();
    ensureLoop();
  }


  /* About 爱心：两颗 mini Kali 拼成一颗心 ----------------------------------
     - 左上红 Kali、右上蓝 Kali（镜像、各自内旋约 15°），缩成心形的两瓣；
     - 心形轮廓用中性冷白细点勾一圈，内部撒极淡的点补足形状，远处也认得出是心；
     - 所有点都来自 assets/ion/kali-ion.js 的预烘坐标，不读图片像素 → file:// 也能跑；
     - 常态只画一帧（静态），hover 解体、移开缓慢合体。
     -------------------------------------------------------------------- */
  function initHeartIons() {
    var canvas = $("[data-heart]");
    if (!canvas || !window.__KALI_ION__ || !window.atob) return;
    var host = canvas.parentNode;
    var ctx = canvas.getContext("2d");
    if (!ctx) return;

    var fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    var narrow = window.matchMedia("(max-width: 900px)").matches;
    if (reduceMotion) return;
    var interactive = fine && !narrow;

    var W = canvas.width;
    var H = canvas.height;
    /* 高分屏缩放：位图按 dpr 放大，再用 ctx.scale 归一，避免 Retina 上被 CSS 拉伸发虚 */
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var parts = [], links = [], eyes = [];
    var mask = null, cols = 0, rows = 0;
    var state = "idle", raf = 0, last = 0, ready = false;

    /* 双龙点云：从参考图逐像素扫出来的（base64 uint16 归一化坐标），
       结构就是图里那套双线/螺旋，这里不重算形状，只映射位置。 */
    window.__HEART_CLOUD__ = window.__HEART_CLOUD__ || { aspect: 1.7041, red: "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", blue: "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" };

    /* 圆珠贴图：偏心高光 + 边缘衰减，红蓝各一张；每帧只 drawImage，不做逐粒子渐变 */
    var BEAD = (function () {
      var out = {};
      [["red", "255,64,92", "255,176,190"], ["blue", "58,124,255", "168,202,255"]].forEach(function (cfg) {
        var S2 = 32, cv = document.createElement("canvas");
        cv.width = cv.height = S2;
        var g2 = cv.getContext("2d");
        var rg = g2.createRadialGradient(S2 * 0.63, S2 * 0.60, S2 * 0.04, S2 * 0.5, S2 * 0.5, S2 * 0.48);
        rg.addColorStop(0, "rgba(255,255,255,0.96)");
        rg.addColorStop(0.16, "rgba(" + cfg[2] + ",0.96)");
        rg.addColorStop(0.44, "rgba(" + cfg[1] + ",0.90)");
        rg.addColorStop(0.80, "rgba(" + cfg[1] + ",0.30)");
        rg.addColorStop(1, "rgba(" + cfg[1] + ",0)");
        g2.fillStyle = rg;
        g2.fillRect(0, 0, S2, S2);
        out[cfg[0]] = cv;
      });
      return out;
    })();

    // 经典心形线：x = 16sin³t，y = 13cos t − 5cos2t − 2cos3t − cos4t
    function heartXY(t, w, h) {
      /* 自动等比铺满：x 跨 32 个单位；y 从 +12.3（两瓣顶）到 −17（心尖），跨 29.3，纵向中点是 −2.35。
         取横竖都装得下的那个 s，再把中心对到画布中线，心就整颗在里面，四边都留一点气。 */
      var s = Math.min(w * 0.92 / 32, h * 0.92 / 29.3);
      var x = 16 * Math.pow(Math.sin(t), 3);
      var y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
      return [w / 2 + x * s, h / 2 - (y + 2.35) * s];
    }

    function heartPath(c, w, h) {
      c.beginPath();
      for (var i = 0; i <= 240; i++) {
        var pt = heartXY(i / 240 * Math.PI * 2, w, h);
        if (i === 0) c.moveTo(pt[0], pt[1]); else c.lineTo(pt[0], pt[1]);
      }
      c.closePath();
    }

    function warm(t) {
      // 红 Kali：红 → 品红
      return [Math.round(255 + (186 - 255) * t), Math.round(72 + (96 - 72) * t), Math.round(104 + (255 - 104) * t)];
    }
    function cool(t) {
      // 蓝 Kali：紫 → 蓝
      return [Math.round(150 + (62 - 150) * t), Math.round(108 + (124 - 108) * t), 255];
    }

    function b64ToBytes(s) {
      var bin = window.atob(s);
      var n = bin.length;
      var u = new Uint8Array(n);
      for (var i = 0; i < n; i++) u[i] = bin.charCodeAt(i);
      return u;
    }

    function build() {
      var probe = document.createElement("canvas");
      probe.width = W; probe.height = H;
      var pc = probe.getContext("2d");
      heartPath(pc, W, H);
      var path = new Path2D();
      for (var i = 0; i <= 240; i++) {
        var hp = heartXY(i / 240 * Math.PI * 2, W, H);
        if (i === 0) path.moveTo(hp[0], hp[1]); else path.lineTo(hp[0], hp[1]);
      }
      path.closePath();

      function inside(x, y) {
        if (x < 2 || y < 2 || x > W - 2 || y > H - 2) return false;
        return pc.isPointInPath(path, x, y);
      }

      parts = [];
      links = [];

      // 1) 心形轮廓：中性冷白，细密但不亮
      var N = 600;
      for (var k = 0; k < N; k++) {
        var t = k / N * Math.PI * 2;
        var p0 = heartXY(t, W, H);
        var p1 = heartXY(t + 0.004, W, H);
        var seg = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
        var n = Math.max(1, Math.round(seg / 2.6));
        for (var j = 0; j < n; j++) {
          var f = j / n;
          var x = p0[0] + (p1[0] - p0[0]) * f + (Math.random() - 0.5) * 1.6;
          var y = p0[1] + (p1[1] - p0[1]) * f + (Math.random() - 0.5) * 1.6;
          parts.push({
            hx: x, hy: y, x: x, y: y, vx: 0, vy: 0,
            r: 0.9 + Math.random() * 0.9,
            al: 0.20 + Math.random() * 0.16,
            rt: 0,
            col: [208, 220, 240],
            linky: false
          });
        }
      }

      // 2) 内部双龙：点云直接从参考图里扫出来（每条龙的双线/螺旋结构本来就在像素里），
      //    这里只做等比摆放，不再靠旋转+镜像去凑形状。
      var HC = window.__HEART_CLOUD__;
      var hcv = HC ? { aspect: HC.aspect, red: HC.red, blue: HC.blue } : null;
      var hs = Math.min(W * 0.92 / 32, H * 0.92 / 29.3);   // 与 heartXY 同一个比例
      var hcw = 32 * hs * 0.945;                            // 双龙整体占心宽的 92%
      var hch = hcw / (hcv ? hcv.aspect : 1.37);
      var hcx = W * 0.5, hcy = H * 0.5 + H * 0.032;   // 略低于心中心，给尾巴留出往下收的空间
      var headX = { red: -1e9, blue: 1e9 }, headY = { red: 0, blue: 0 };
      eyes = [];

      function pushCloud(key, colFn, isRed) {
        if (!hcv) return;
        var raw = b64ToBytes(hcv[key]);
        var u16 = new Uint16Array(raw.buffer, raw.byteOffset, raw.length >> 1);
        for (var m = 0; m < u16.length; m += 2) {
          var nx = u16[m] / 65535, ny = u16[m + 1] / 65535;
          if (Math.abs(nx - 0.5) < 0.022 && ny < 0.075) continue;   // 凹口处残留的两小段描边，扔掉
          var px2 = hcx + (nx - 0.5) * hcw;
          var py2 = hcy + (ny - 0.5) * hch;
          if (!inside(px2, py2)) continue;
          /* 头：红龙在内侧（x 最大）、蓝龙在内侧（x 最小） */
          if (isRed ? px2 > headX.red : px2 < headX.blue) {
            headX[key] = px2; headY[key] = py2;
          }
          parts.push({
            hx: px2, hy: py2, x: px2, y: py2, vx: 0, vy: 0,
            r: 0.76 + Math.random() * 0.64,
            al: 0.50 + Math.random() * 0.38,          // 珠子的明暗差：同一串里有亮有暗才有体积
            col: colFn(nx),
            bk: key,                                   // 画的时候用对应颜色的圆珠贴图
            linky: true
          });
        }
      }
      pushCloud("red", warm, true);
      pushCloud("blue", cool, false);

      /* 眼：落在两条龙内侧的吻部后面一点（参考图里就是那道斜着的留白缝） */
      if (hcv && headX.red > -1e8) {
        eyes.push({
          x: headX.red - W * 0.048, y: headY.red - H * 0.029,
          ang: 0.34, s: W * 0.0096, rgb: [122, 206, 255]
        });
        eyes.push({
          x: headX.blue + W * 0.048, y: headY.blue - H * 0.029,
          ang: -0.34, s: W * 0.0096, rgb: [255, 84, 118]
        });
      }

      window.__HEART_EYES__ = eyes;   // 调试用：眼睛落点

      /* 眼窝：把眼周围一圈珠子清掉，让眼落在一块干净的留白里（不然会埋在珠串中看不出来） */
      var socketR = W * 0.0185;
      for (var e7 = 0; e7 < eyes.length; e7++) {
        var ee7 = eyes[e7];
        for (var m7 = parts.length - 1; m7 >= 0; m7--) {
          var pp7 = parts[m7];
          if (!pp7.linky) continue;
          if (Math.hypot(pp7.hx - ee7.x, pp7.hy - ee7.y) < socketR) parts.splice(m7, 1);
        }
      }

      // 3) 内部补点：极淡，别让下半颗心空掉
      for (var q = 0; q < 800; q++) {
        var rx2 = Math.random() * W, ry2 = Math.random() * H;
        if (!inside(rx2, ry2)) continue;
        parts.push({
          hx: rx2, hy: ry2, x: rx2, y: ry2, vx: 0, vy: 0,
          r: 0.6 + Math.random() * 0.7,
          al: 0.05 + Math.random() * 0.07,
          col: [190, 205, 232],
          linky: false
        });
      }

      // 4) mini Kali 内部连线（静态一次算好，合体时随粒子一起回来）
      var idx = [];
      for (var w2 = 0; w2 < parts.length; w2++) if (parts[w2].linky) idx.push(w2);
      var cellS = 9;
      var grid2 = {};
      idx.forEach(function (id, n) {
        var p = parts[id];
        var gx = (p.hx / cellS) | 0, gy = (p.hy / cellS) | 0;
        var key = gx + "," + gy;
        (grid2[key] || (grid2[key] = [])).push(id);
      });
      idx.forEach(function (id) {
        var p = parts[id];
        var gx = (p.hx / cellS) | 0, gy = (p.hy / cellS) | 0;
        for (var oy = 0; oy <= 1; oy++) {
          for (var ox = -1; ox <= 1; ox++) {
            if (oy === 0 && ox <= 0) continue;
            var arr = grid2[(gx + ox) + "," + (gy + oy)];
            if (!arr) continue;
            for (var z = 0; z < arr.length; z++) {
              var jd = arr[z];
              if (jd <= id) continue;
              var b = parts[jd];
              if (Math.hypot(b.hx - p.hx, b.hy - p.hy) < 8.2) links.push([id, jd]);
            }
          }
        }
      });
      if (links.length > 7000) links.length = 7000;

      // 5) 命中掩码（含 1 格膨胀）
      // 命中区：整颗心都算（含极淡的补点），再向外膨胀 1 格，hover 时不用「瞄准」
      cols = 96;
      rows = Math.max(1, Math.round(cols * H / W));
      var raw2 = new Uint8Array(cols * rows);
      parts.forEach(function (p) {
        var mx = Math.min(cols - 1, Math.max(0, Math.floor(p.hx / W * cols)));
        var my = Math.min(rows - 1, Math.max(0, Math.floor(p.hy / H * rows)));
        raw2[my * cols + mx] = 1;
      });
      var m2 = new Uint8Array(cols * rows);
      for (var yy = 0; yy < rows; yy++) {
        for (var xx = 0; xx < cols; xx++) {
          if (!raw2[yy * cols + xx]) continue;
          for (var dy = -1; dy <= 1; dy++) {
            for (var dx = -1; dx <= 1; dx++) {
              var X = xx + dx, Y = yy + dy;
              if (X < 0 || Y < 0 || X >= cols || Y >= rows) continue;
              m2[Y * cols + X] = 1;
            }
          }
        }
      }
      mask = m2;

      ready = true;
      state = "idle";
      paint();
    }

    // 画单个粒子：龙珠走贴图、轮廓/补点走小方点（抽出复用，避免重复代码）
    function drawDot(p) {
      var ex = Math.min(p.x, W - p.x);
      var ey = Math.min(p.y, H - p.y);
      var edge = Math.max(0, Math.min(1, Math.min(ex, ey) / 46));
      /* 圆珠贴图：偏心高光 + 边缘衰减，叠在 lighter 里就有了「串珠」的体积 */
      if (p.bk && BEAD[p.bk]) {
        var rr = p.r * 2.5;
        ctx.globalAlpha = Math.min(1, p.al * edge) * 0.92;
        ctx.drawImage(BEAD[p.bk], p.x - rr, p.y - rr, rr * 2, rr * 2);
        return;
      }
      var c = p.col;
      ctx.fillStyle = "rgb(" + c[0] + "," + c[1] + "," + c[2] + ")";
      ctx.globalAlpha = p.al * 0.26 * edge;
      ctx.fillRect(p.x - p.r, p.y - p.r, p.r * 2.6, p.r * 2.6);
      ctx.globalAlpha = p.al * edge;
      ctx.fillRect(p.x, p.y, p.r, p.r);
    }

    function paint() {
      ctx.globalCompositeOperation = "source-over";
      ctx.clearRect(0, 0, W, H);
      ctx.globalCompositeOperation = "lighter";

      // 1) 心形轮廓 + 内部补点（非龙珠）：不裁剪，保证轮廓贴线完整
      for (var i = 0; i < parts.length; i++) {
        if (parts[i].bk) continue;
        drawDot(parts[i]);
      }
      ctx.globalAlpha = 1;

      // 2) 连线 + 红蓝双龙（龙珠）：裁剪到心形轮廓内，翅膀只衍生到边缘、不越界
      ctx.save();
      heartPath(ctx, W, H);
      ctx.clip();

      // 连线（只在原位附近画，解体时自动隐去）
      if (links.length) {
        var near = state === "idle" ? null : 14;
        ctx.beginPath();
        for (var l = 0; l < links.length; l++) {
          var a = parts[links[l][0]], b = parts[links[l][1]];
          if (near !== null) {
            if (Math.abs(a.x - a.hx) > near || Math.abs(a.y - a.hy) > near) continue;
            if (Math.abs(b.x - b.hx) > near || Math.abs(b.y - b.hy) > near) continue;
          }
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
        }
        ctx.strokeStyle = "rgba(206,218,240,0.085)";
        ctx.lineWidth = 0.7;
        ctx.stroke();
      }

      for (var j = 0; j < parts.length; j++) {
        if (!parts[j].bk) continue;
        drawDot(parts[j]);
      }
      ctx.globalAlpha = 1;
      ctx.restore();

      /* 眼：只在心形完整时画；和首页同一套「锐角刀片多边形」，无 glow，只有呼吸明暗 */
      if (state !== "idle" || !eyes.length) return;
      var now2 = performance.now() / 1000;
      for (var e2 = 0; e2 < eyes.length; e2++) {
        var ey = eyes[e2];
        var br = 0.5 + 0.5 * Math.sin(now2 * 1.12 - e2 * 2.6);
        var bb = Math.pow(br, 2.2);
        var rgb = ey.rgb;
        var ex1 = ey.s, ey1 = ey.s * 0.412;     // 半长 / 半厚，比例跟首页一致
        ctx.save();
        ctx.translate(ey.x, ey.y);
        ctx.rotate(ey.ang);
        /* 六点刀片：两头收尖、上下各一折，全是直线段 */
        ctx.beginPath();
        ctx.moveTo(ex1, 0);
        ctx.lineTo(ex1 * 0.16, -ey1);
        ctx.lineTo(-ex1 * 0.72, -ey1 * 0.52);
        ctx.lineTo(-ex1, 0);
        ctx.lineTo(-ex1 * 0.70, ey1 * 0.76);
        ctx.lineTo(ex1 * 0.16, ey1 * 0.94);
        ctx.closePath();
        /* 眼内一道冷金属明暗：上缘压暗、中段泛白、下缘回色 */
        var g2 = ctx.createLinearGradient(0, -ey1, 0, ey1);
        var a2 = 0.52 + 0.48 * bb;
        g2.addColorStop(0, "rgba(" + (rgb[0] * 0.62 | 0) + "," + (rgb[1] * 0.62 | 0) + "," + (rgb[2] * 0.62 | 0) + "," + (a2 * 0.62).toFixed(3) + ")");
        g2.addColorStop(0.40, "rgba(255,255,255," + (a2 * 0.88).toFixed(3) + ")");
        g2.addColorStop(0.62, "rgba(" + rgb[0] + "," + rgb[1] + "," + rgb[2] + "," + (a2 * 0.90).toFixed(3) + ")");
        g2.addColorStop(1, "rgba(" + rgb[0] + "," + rgb[1] + "," + rgb[2] + "," + (a2 * 0.34).toFixed(3) + ")");
        ctx.fillStyle = g2;
        ctx.fill();
        /* 0.9px 的薄边把棱角勾出来，不发光、不投影 */
        ctx.lineWidth = 0.9;
        ctx.strokeStyle = "rgba(" + (rgb[0] * 0.7 | 0) + "," + (rgb[1] * 0.7 | 0) + "," + (rgb[2] * 0.7 | 0) + "," + (0.30 * a2).toFixed(3) + ")";
        ctx.stroke();
        ctx.restore();
      }
    }

    function tick(now) {
      raf = 0;
      if (document.hidden) { raf = requestAnimationFrame(tick); return; }

      var dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
      last = now;
      var returning = state === "return";
      var settled = 0;

      for (var i = 0; i < parts.length; i++) {
        var p = parts[i];
        if (returning) {
          // 沿解体原路（二次贝塞尔）回来，比首页略快
          p.rt += dt;
          var u = (p.rt - p.lag2) / p.dur;
          if (u <= 0) {
            p.x += p.vx * dt * 0.5;
            p.y += p.vy * dt * 0.5;
            p.vx *= 0.96; p.vy *= 0.96;
          } else if (u < 1) {
            var e = u * u * (3 - 2 * u);
            var iu = 1 - e;
            p.x = iu * iu * p.bx + 2 * iu * e * p.cx + e * e * p.hx;
            p.y = iu * iu * p.by + 2 * iu * e * p.cy + e * e * p.hy;
          } else {
            p.x = p.hx; p.y = p.hy;
            settled++;
          }
        } else {
          p.vx *= 0.988; p.vy *= 0.988;
          p.vx += Math.sin((p.y + now * 0.03) * 0.02) * 26 * dt;
          p.vy += Math.cos((p.x + now * 0.026) * 0.02) * 26 * dt;
          p.x += p.vx * dt; p.y += p.vy * dt;
          if (p.x < 10) { p.x = 10; p.vx = Math.abs(p.vx) * 0.35; }
          if (p.x > W - 10) { p.x = W - 10; p.vx = -Math.abs(p.vx) * 0.35; }
          if (p.y < 10) { p.y = 10; p.vy = Math.abs(p.vy) * 0.35; }
          if (p.y > H - 10) { p.y = H - 10; p.vy = -Math.abs(p.vy) * 0.35; }
        }
      }

      paint();

      if (returning && settled > parts.length * 0.94) {
        state = "idle";
        paint();
        return;
      }
      raf = requestAnimationFrame(tick);
    }

    function hitTest(cx, cy) {
      if (!ready) return false;
      var r = host.getBoundingClientRect();
      if (!r.width || cx < r.left || cx > r.right || cy < r.top || cy > r.bottom) return false;
      var lx = (cx - r.left) / r.width;
      var ly = (cy - r.top) / r.height;
      var mx = Math.min(cols - 1, Math.max(0, Math.floor(lx * cols)));
      var my = Math.min(rows - 1, Math.max(0, Math.floor(ly * rows)));
      for (var dy = -1; dy <= 1; dy++) {
        for (var dx = -1; dx <= 1; dx++) {
          var X = mx + dx, Y = my + dy;
          if (X < 0 || Y < 0 || X >= cols || Y >= rows) continue;
          if (mask[Y * cols + X]) return true;
        }
      }
      return false;
    }

    function dissolve(cx, cy) {
      if (!ready || state !== "idle") return;
      state = "dissolve";
      host.classList.add("is-ion");
      var r = host.getBoundingClientRect();
      var ox = (cx - r.left) / (r.width || 1) * W;
      var oy = (cy - r.top) / (r.height || 1) * H;
      parts.forEach(function (p) {
        var ddx = p.x - ox, ddy = p.y - oy;
        var d = Math.sqrt(ddx * ddx + ddy * ddy) || 1;
        var sp = 70 + Math.random() * 200;
        p.dirx = ddx / d; p.diry = ddy / d;
        p.vx = p.dirx * sp;
        p.vy = p.diry * sp;
      });
      if (!raf) { last = 0; raf = requestAnimationFrame(tick); }
    }

    function reform() {
      if (!ready || state !== "dissolve") return;
      state = "return";
      host.classList.remove("is-ion");
      var now = performance.now();
      for (var i = 0; i < parts.length; i++) {
        var p = parts[i];
        p.rt = 0;
        p.bx = p.x; p.by = p.y;
        var dist = Math.sqrt((p.hx - p.x) * (p.hx - p.x) + (p.hy - p.y) * (p.hy - p.y));
        var dl = Math.sqrt(p.dirx * p.dirx + p.diry * p.diry) || 1;
        p.cx = p.bx - p.dirx / dl * dist * 0.5;
        p.cy = p.by - p.diry / dl * dist * 0.5;
        // 比首页快一档：整颗心约 0.7–0.9s 归位
        p.dur = 0.5 + Math.random() * 0.28;
        p.lag2 = Math.random() * 0.16;
      }
      if (!raf) { last = 0; raf = requestAnimationFrame(tick); }
    }

    build();
    if (!interactive) return;

    var pending = false, evt = null;
    document.addEventListener("pointermove", function (e) {
      evt = e;
      if (pending) return;
      pending = true;
      requestAnimationFrame(function () {
        pending = false;
        if (!evt) return;
        if (hitTest(evt.clientX, evt.clientY)) dissolve(evt.clientX, evt.clientY);
        else reform();
      });
    }, { passive: true });

    document.addEventListener("pointerleave", reform);
    window.addEventListener("blur", reform);
  }


  /* B 面：评论列表 / 分页 / 翻页转盘已移除，仅保留纯静态留言表单，无需初始化脚本 */
  function initBsidePage() {}

  function initVinyl() {
    var vinyl = $("#vinyl");
    if (!vinyl) return;

    var covers = $$(".vinyl__cover", vinyl);
    var idx = 0;
    if (covers.length > 1 && !reduceMotion) {
      setInterval(function () {
        if (document.hidden) return;
        covers[idx].classList.remove("is-active");
        // 随机跳到另一张，避免固定顺序
        var next = idx;
        while (next === idx) next = Math.floor(Math.random() * covers.length);
        idx = next;
        covers[idx].classList.add("is-active");
      }, 4600);
    }

    // CD：不再跟随页面滚动（About 是一屏一段，页面本身不滚）。
    // 改成「按章节自转」：每切一章绕唱片自身中心转 36°，点目录跳得越远转得越多、转速也越快。
    if (canAnimate) {
      gsap.set(vinyl, { scale: 1, rotation: 0 });
      var spin = { angle: 0 };
      aboutSpin = function (deg, dur, absolute) {
        spin.angle = absolute ? deg : spin.angle + deg;
        gsap.to(vinyl, {
          rotation: spin.angle,
          duration: dur || 0.6,
          ease: "power2.inOut",
          overwrite: "auto"
        });
      };
    }

    /* B 面留言板：在面板内滚动时，复用 A 面同一套 aboutSpin 转唱片。
       口径与 A 面完全一致 —— 每滚 140px 记「一章」= 72°，power2.inOut、0.45s，
       向下滚正转、向上滚逆转；面板换页/切面造成的 scrollTop 跳变直接吞掉。 */
    if (aboutSpin) {
      var panel = document.getElementById("bsidePanel");
      if (panel) {
        var STEP = 140;
        var acc = 0;
        var lastTop = panel.scrollTop;
        var resetT = 0;
        panel.addEventListener(
          "scroll",
          function () {
            var top = panel.scrollTop;
            var d = top - lastTop;
            lastTop = top;
            // 切面、翻页、首帧复位：位移异常大，不参与累积
            if (!document.body.classList.contains("is-bside") || Math.abs(d) > 400) {
              acc = 0;
              return;
            }
            acc += d;
            if (Math.abs(acc) < STEP) return;
            var steps = 0;
            while (Math.abs(acc) >= STEP && steps < 3) {
              var dir = acc > 0 ? 1 : -1;
              acc -= dir * STEP;
              aboutSpin(dir * 72, 0.45);
              steps++;
            }
            if (steps === 3) acc = 0;
            // 停手半秒就清掉余量，避免慢慢拖出一条长滚动后突然连转好几下
            clearTimeout(resetT);
            resetT = setTimeout(function () { acc = 0; }, 520);
          },
          { passive: true }
        );
      }
    }

    // 唱机定位由 CSS 固定比例（top/left 百分比）控制，不再用 JS 测量 rect 摆放，
    // 避免图片未加载/尺寸未定时算出偏移、刷新后位置漂移。
    // （保留上方 arm 的悬停落针/摇晃动画，仅作用于 transform，不影响定位）

    // 悬停 3D Tilt（触屏与 reduced-motion 跳过）
    // 外层 .vinyl-tilt 负责鼠标跟随的 3D 倾斜，内层 #vinyl 负责自转，两套 transform 互不干扰
    // 不依赖 gsap：用 rAF + 线性插值平滑跟随，移出时自然回正
    var tilt = document.getElementById("vinylTilt");
    var fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    if (!fine || reduceMotion || !tilt) return;

    var tgt = { rx: 0, ry: 0 };
    var cur = { rx: 0, ry: 0 };
    var rafId = null;

    function tiltLoop() {
      cur.rx += (tgt.rx - cur.rx) * 0.12;
      cur.ry += (tgt.ry - cur.ry) * 0.12;
      tilt.style.transform = "perspective(1100px) rotateX(" + cur.rx.toFixed(2) + "deg) rotateY(" + cur.ry.toFixed(2) + "deg)";
      var busy = Math.abs(cur.rx - tgt.rx) > 0.01 || Math.abs(cur.ry - tgt.ry) > 0.01 || tgt.rx !== 0 || tgt.ry !== 0;
      if (busy) {
        rafId = requestAnimationFrame(tiltLoop);
      } else {
        rafId = null;
        tilt.style.transform = "";
      }
    }
    function kick() { if (!rafId) rafId = requestAnimationFrame(tiltLoop); }

    tilt.addEventListener("pointermove", function (e) {
      var r = tilt.getBoundingClientRect();
      var px = (e.clientX - r.left) / r.width;
      var py = (e.clientY - r.top) / r.height;
      // 轻微 ±8° 以内的悬空偏转，避免翻得太夸张
      tgt.rx = (0.5 - py) * 8;
      tgt.ry = (px - 0.5) * 8;
      kick();
    }, { passive: true });

    tilt.addEventListener("pointerleave", function () {
      tgt.rx = 0;
      tgt.ry = 0;
      kick();
    });
  }

  function initChapters() {
    var sections = $$(".chapter");
    if (!sections.length) return;

    var n = sections.length;
    var current = 0;
    var busy = false;
    var guard = 0;
    var tocItems = $$(".about-toc__item");
    var upBtn = document.querySelector('[data-scroll="prev"]');
    var downBtn = document.querySelector('[data-scroll="next"]');

    /* 首尾禁用：第一章上键变暗，末章下键变暗 */
    function updateNavButtons() {
      if (!upBtn || !downBtn) return;
      upBtn.disabled = current <= 0;
      downBtn.disabled = current >= n - 1;
    }

    function idxFromHash() {
      var h = (location.hash || "").replace("#", "");
      for (var i = 0; i < n; i++) if (sections[i].id === h) return i;
      return 0;
    }

    function emit(name, detail) {
      var ev;
      try { ev = new CustomEvent(name, { detail: detail }); }
      catch (err) { ev = document.createEvent("CustomEvent"); ev.initCustomEvent(name, false, false, detail); }
      window.dispatchEvent(ev);
    }

    // 页面本身不滚，底部进度条按「章节序号 / 总章数」推进
    function publish(i) {
      emit("about:progress", n > 1 ? i / (n - 1) : 1);
    }

    /* 目录：只渲染 上一项 / 当前项 / 下一项，首尾无限循环 */
    function updateToc(i) {
      // 三态目录：首尾闭合，不做循环——第一章上方留空，末章下方留空
      var idxs = [i - 1, i, i + 1];
      tocItems.forEach(function (a, k) {
        var idx = idxs[k];
        var sec = idx >= 0 && idx < n ? sections[idx] : null;
        var num = a.querySelector(".about-toc__num");
        var title = a.querySelector(".about-toc__title");
        if (!sec) {
          // 空槽：保留占位（行高不塌），但不可见、不可点
          a.classList.add("is-empty");
          a.removeAttribute("href");
          a.removeAttribute("data-ch");
          a.removeAttribute("aria-current");
          a.classList.remove("is-active");
          if (num) num.textContent = "";
          if (title) title.textContent = "";
          return;
        }
        a.classList.remove("is-empty");
        a.setAttribute("href", "#" + sec.id);
        a.setAttribute("data-ch", idx);
        if (num) num.textContent = sec.getAttribute("data-num") || "";
        if (title) title.textContent = sec.getAttribute("data-title") || "";
        a.classList.toggle("is-active", k === 1);
        if (k === 1) a.setAttribute("aria-current", "page");
        else a.removeAttribute("aria-current");
      });
    }

    function mark(i) {
      sections.forEach(function (s, k) {
        s.classList.toggle("is-active", k === i);
        s.setAttribute("aria-hidden", k === i ? "false" : "true");
      });
      updateToc(i);
      publish(i);
      updateNavButtons();
      emit("about:chapter", i);
    }

    current = idxFromHash();
    mark(current);
    // 黑胶角度与初始章节对齐（无动画）
    if (aboutSpin) aboutSpin(current * 36, 0.01, true);

    /* 切章：一屏一段，上下翻页（旧段淡出上移、新段从反方向滑入） */
    function goTo(i, opts) {
      opts = opts || {};
      // 首尾闭合：越界直接不动（不再回绕）
      if (i < 0 || i >= n) return;
      if (busy || i === current) return;

      var from = sections[current];
      var to = sections[i];

      var dir = opts.dir || (i > current ? 1 : -1);
      var steps = Math.max(1, Math.abs(i - current));

      // 黑胶联动：自转角度和当前 index 严格同步（0 章 = 0°，每章 +36°）
      if (aboutSpin) {
        var spinDur = opts.toc
          ? Math.min(0.46, 0.30 + steps * 0.04)
          : Math.min(0.56, 0.40 + steps * 0.05);
        aboutSpin(i * 36, spinDur, true);
      }

      busy = true;
      current = i;
      mark(i);
      from.classList.add("is-leaving");
      if (opts.hash !== false && history.replaceState) {
        history.replaceState(null, "", "#" + to.id);
      }
      to.scrollTop = 0;

      if (!canAnimate) {
        from.classList.remove("is-leaving");
        sections.forEach(function (s, k) {
          if (k !== i) s.classList.remove("is-leaving");
          s.classList.toggle("is-active", k === i);
          s.removeAttribute("style");
        });
        busy = false;
        return;
      }

      var kidsFrom = Array.prototype.slice.call(from.children);
      var kidsTo = Array.prototype.slice.call(to.children);

      gsap.killTweensOf(kidsFrom);
      gsap.killTweensOf(kidsTo);
      gsap.set(to, { zIndex: 2 });
      gsap.set(from, { zIndex: 1 });
      to.classList.add("is-active");

      gsap.timeline({
        onComplete: function () {
          from.classList.remove("is-active", "is-leaving");
          gsap.set(kidsFrom, { clearProps: "all" });
          gsap.set(from, { clearProps: "zIndex" });
          gsap.set(to, { clearProps: "zIndex" });
          busy = false;
        }
      })
        .to(kidsFrom, {
          autoAlpha: 0, y: dir * -20, duration: 0.28, stagger: 0.016, ease: "power2.in"
        }, 0)
        .fromTo(kidsTo,
          { autoAlpha: 0, y: dir * 20, scale: 0.995 },
          {
            autoAlpha: 1, y: 0, scale: 1,
            duration: 0.45, stagger: 0.03,
            ease: "power3.out",
            transformOrigin: "50% 0%"
          },
          0.22);

      // 兜底：动画被打断也不锁死
      clearTimeout(guard);
      guard = setTimeout(function () { busy = false; }, 880);
    }

    function next(dir) {
      goTo(current + dir, { dir: dir });
    }

    /* 滚轮：一次滚动只走一段（620ms 冷却），并拦掉页面本身的滚动 */
    var lastWheel = 0;
    window.addEventListener("wheel", function (e) {
      if (e.ctrlKey) return;
      if (document.body.classList.contains("is-bside")) return;
      var d = e.deltaY;
      if (!d || Math.abs(d) < 3) return;

      // 窄屏：当前段内容还没滚完就先让内容滚
      var ch = sections[current];
      if (ch && ch.scrollHeight - ch.clientHeight > 4) {
        var atTop = ch.scrollTop <= 0;
        var atBottom = ch.scrollTop + ch.clientHeight >= ch.scrollHeight - 1;
        if ((d > 0 && !atBottom) || (d < 0 && !atTop)) return;
      }

      e.preventDefault();
      var now = performance.now();
      if (busy || now - lastWheel < 620) return;
      lastWheel = now;
      next(d > 0 ? 1 : -1);
    }, { passive: false });

    /* 触屏：上下轻扫一段 */
    var touchY = 0, touchX = 0, touching = false;
    window.addEventListener("touchstart", function (e) {
      if (e.touches.length !== 1) return;
      touchY = e.touches[0].clientY;
      touchX = e.touches[0].clientX;
      touching = true;
    }, { passive: true });
    window.addEventListener("touchend", function (e) {
      if (!touching) return;
      touching = false;
      var t = e.changedTouches[0];
      if (document.body.classList.contains("is-bside")) return;
      var dy = touchY - t.clientY;
      var dx = Math.abs(touchX - t.clientX);
      if (Math.abs(dy) < 46 || dx > Math.abs(dy)) return;
      var ch = sections[current];
      if (ch && ch.scrollHeight - ch.clientHeight > 4) return;
      next(dy > 0 ? 1 : -1);
    }, { passive: true });

    /* 右下翻页器：上 / 下一段（同样首尾循环） */
    $$("[data-scroll]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        next(btn.getAttribute("data-scroll") === "next" ? 1 : -1);
      });
    });

    window.addEventListener("keydown", function (e) {
      var tag = (e.target && e.target.tagName) || "";
      if (/INPUT|TEXTAREA|SELECT/.test(tag)) return;
      if (document.body.classList.contains("is-bside")) return;
      if (e.key === "ArrowDown" || e.key === "PageDown") { e.preventDefault(); next(1); }
      else if (e.key === "ArrowUp" || e.key === "PageUp") { e.preventDefault(); next(-1); }
      else if (e.key === "Home") { e.preventDefault(); goTo(0); }
      else if (e.key === "End") { e.preventDefault(); goTo(n - 1); }
    });

    /* 目录：点一下跳那一章（捕获阶段拦掉，避免被通用锚点处理重复滚动） */
    window.__readioGoChapter = function (i) { goTo(i, { toc: true }); };
    var tocEl = document.querySelector(".about-toc");
    if (tocEl) {
      tocEl.addEventListener("click", function (e) {
        var a = e.target.closest ? e.target.closest(".about-toc__item") : null;
        if (!a) return;
        e.preventDefault();
        e.stopPropagation();
        var idx = parseInt(a.getAttribute("data-ch"), 10);
        if (isNaN(idx)) return;
        goTo(idx, { toc: true });
      }, true);
    }
  }


  /* 10c. 底部阅读进度 + 页内锚点 ------------------------------------------- */
  /* A/B 面：同一空间里的两块面板左右交替（迭代九）
     A→B：A 面「唱片 + 文字」一起让位（文字左移淡出、唱片原地震一下隐去），
          同一时刻 B 面的盘在同一个位置带着 -7° 的惯性回正，留言板主体从右侧
          translateX(64vw)→0 滑进来，0.95s cubic-bezier(.25,1,.5,1)。
     B→A：反向推回去，0.46s 收工。
     全程只改变换/透明度，背景层 .bg（照片 / 暗流 / 粒子海）既不卸载也不重绘。
     ------------------------------------------------------------------- */
  function initAboutFace() {
    var view = $("#bsideView");
    if (!view) return;
    var body = document.body;
    var root = document.documentElement;
    var opts = $$(".face-switch__opt");
    var closeT = 0;

    function isB() { return body.classList.contains("is-bside"); }

    function syncSwitch(toB) {
      for (var i = 0; i < opts.length; i++) {
        var a = opts[i];
        var on = a.getAttribute("data-face") === (toB ? "b" : "a");
        a.classList.toggle("is-on", on);
        if (on) a.setAttribute("aria-current", "page");
        else a.removeAttribute("aria-current");
      }
    }

    function showB(e) {
      if (e) e.preventDefault();
      if (isB()) return;
      clearTimeout(closeT);
      root.classList.add("face-b");
      view.hidden = false;
      view.setAttribute("aria-hidden", "false");
      view.scrollTop = 0;
      // 强制一次重排：让下面的 class 变化真的产生过渡，而不是首帧直接跳到终点
      void view.offsetWidth;
      body.classList.add("is-bside");
      syncSwitch(true);
      if (history.replaceState) history.replaceState(null, "", "#bside");

      // 面板滑到一半时唱臂再落针 —— 跟着盘一起到位，不会在还看不见的时候先动
      setTimeout(function () {
        try { window.dispatchEvent(new CustomEvent("bside:shown")); } catch (err) {}
      }, 320);
    }

    function showA(e) {
      if (e) e.preventDefault();
      if (!isB()) return;
      body.classList.remove("is-bside");
      root.classList.remove("face-b");
      syncSwitch(false);
      clearTimeout(closeT);
      // 退出动画走完再真正 hidden，避免半路被 display:none 掐断
      closeT = setTimeout(function () {
        if (!isB()) {
          view.hidden = true;
          view.setAttribute("aria-hidden", "true");
        }
      }, 720);
      if (history.replaceState) history.replaceState(null, "", "#main");
    }

    // 一个委托搞定：右上角 A-SIDE / B-SIDE、章末「翻到 B 面」、左上「回到 A 面」
    document.addEventListener("click", function (e) {
      var t = e.target.closest ? e.target.closest("[data-face]") : null;
      if (!t) return;
      if (t.getAttribute("data-face") === "b") showB(e);
      else showA(e);
    });

    window.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && isB()) showA(e);
    });

    if ((location.hash || "") === "#bside") showB();
    else syncSwitch(false);
  }
  function initProgress() {
    var bar = document.createElement("div");
    bar.className = "read-progress";
    bar.setAttribute("aria-hidden", "true");
    bar.innerHTML = '<i class="read-progress__fill"></i>';
    document.body.appendChild(bar);

    var fill = $(".read-progress__fill", bar);
    var root = document.documentElement;
    var isAbout = document.body.classList.contains("page-about");

    // target：滚动/章节算出来的真实进度；shown：缓动后真正画出来的值；tail：更懒一点的拖尾
    var target = 0, shown = 0, tail = 0, raf = 0, last = 0;

    function paint() {
      var pct = (shown * 100).toFixed(2) + "%";
      fill.style.width = pct;
      root.style.setProperty("--read-progress", shown.toFixed(4));
    }

    // 指数逼近 = 一版很稳的 spring：起步快、越近越慢，永远咬在目标后面一点
    function tick(now) {
      raf = 0;
      var dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
      last = now;
      shown += (target - shown) * (1 - Math.exp(-dt / 0.24));
      tail += (shown - tail) * (1 - Math.exp(-dt / 0.13));

      if (Math.abs(target - shown) < 0.0004) { shown = target; tail = target; }
      paint();

      if (shown !== target) {
        raf = requestAnimationFrame(tick);
      } else {
        last = 0;
      }
    }

    function aim(p) {
      target = Math.max(0, Math.min(1, p || 0));
      if (!raf) { last = 0; raf = requestAnimationFrame(tick); }
    }

    function fromScroll() {
      var max = root.scrollHeight - window.innerHeight;
      aim(max > 0 ? (window.pageYOffset || root.scrollTop) / max : 0);
    }

    window.addEventListener("about:progress", function (e) { aim(e.detail || 0); });

    var ticking = false;
    window.addEventListener("scroll", function () {
      if (isAbout || ticking) return;
      ticking = true;
      requestAnimationFrame(function () { ticking = false; fromScroll(); });
    }, { passive: true });

    /* About 页的滚法和别的页不同：A 面是一屏一段（页面本身不滚），
       B 面是留言层 .bside-panel 内部滚动。所以这里按「谁在滚就算谁」：
       捕获阶段接住所有 scroll（scroll 不冒泡，只能这样听），
       用 scrollTop / (scrollHeight - clientHeight) 换比例 → 进度条随滚动变长。
       滚不动的容器返回 -1，退回章节广播的进度。 */
    function ratioOf(el) {
      if (!el || el.nodeType !== 1) return -1;
      var max = el.scrollHeight - el.clientHeight;
      if (!(max > 4)) return -1;
      return Math.max(0, Math.min(1, el.scrollTop / max));
    }

    var ratioRaf = 0;
    document.addEventListener("scroll", function (e) {
      if (!isAbout) return;
      var r = ratioOf(e.target);
      if (r < 0) return;
      aim(r);
      // 刻度同步：单独走 about:ratio，不走 about:progress（否则每滚一帧爱心都要跳一下）
      if (!ratioRaf) {
        ratioRaf = requestAnimationFrame(function () {
          ratioRaf = 0;
          var ev;
          try { ev = new CustomEvent("about:ratio", { detail: r }); }
          catch (err) { ev = document.createEvent("CustomEvent"); ev.initCustomEvent("about:ratio", false, false, r); }
          window.dispatchEvent(ev);
        });
      }
    }, true);

    window.addEventListener("resize", function () { if (!isAbout) fromScroll(); });

    if (isAbout) paint(); else fromScroll();
  }

  function initAnchors() {
    $$('a[href^="#"]').forEach(function (a) {
      var href = a.getAttribute("href");
      if (!href || href.length < 2) return;
      var target = document.getElementById(href.slice(1));
      if (!target) return;
      a.addEventListener("click", function (e) {
        e.preventDefault();
        if (lenis) lenis.scrollTo(target, { offset: -18, duration: 1.2 });
        else target.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
      });
    });
  }
  /* 11. 表单 / Toast / 年份 ------------------------------------------------ */
  var toastTimer = null;
  function toast(msg) {
    var el = $(".toast");
    if (!el) {
      el = document.createElement("div");
      el.className = "toast";
      el.setAttribute("role", "status");
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.add("is-on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove("is-on"); }, 2600);
  }

  function initForms() {
    // 留言板 / 评论区共用一套「本地演示」提交逻辑
    $$("[data-comment-form]").forEach(function (form) {
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        var nameEl = $('input[name="name"]', form);
        var textEl = $('textarea[name="message"]', form);
        var name = (nameEl && nameEl.value.trim()) || "路过的访客";
        var text = (textEl && textEl.value.trim()) || "";

        if (!text) {
          toast("写点什么再发吧");
          if (textEl) textEl.focus();
          return;
        }

        var list = $("#comment-list");
        if (list) {
          list.appendChild(commentNode({
            name: name,
            time: "刚刚",
            text: text
          }));
          var count = $("#comments-count");
          if (count) {
            var n = list.querySelectorAll(".comment").length;
            count.textContent = n + " 条";
          }
          list.lastElementChild.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
          try { window.dispatchEvent(new CustomEvent("comment:added")); } catch (err) {}
        }

        form.reset();
        toast("已发布（本地演示，刷新后会消失）");
        if (hasST) ScrollTrigger.refresh();
      });
    });
  }

  function initYear() {
    $$("[data-year]").forEach(function (el) {
      el.textContent = String(new Date().getFullYear());
    });
  }

  function initNavState() {
    var nav = $(".nav");
    if (!nav) return;
    var onScroll = function () {
      nav.classList.toggle("is-scrolled", (window.pageYOffset || document.documentElement.scrollTop) > 16);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
  }

  /* 12. 启动 --------------------------------------------------------------- */
  function init() {
    initDragon();
    initParticles();
    initIonField();
    initHeartIons();
    renderPost();        // 先填内容，再量高度
    initSmooth();
    initReveals();
    initTyping();
    initFilters();
    initDisc();
    initVinyl();
    initBsidePage();
    initChapters();
    initAboutFace();
    initProgress();
    initAnchors();
    initForms();
    initYear();
    initNavState();

    if (hasST) {
      window.addEventListener("load", function () { ScrollTrigger.refresh(); });
    }

    // 系统设置变化时，若用户没有手动选择，跟随切换
    mqReduce.addEventListener && mqReduce.addEventListener("change", function () {
      if (mqReduce.matches && lenis) { lenis.destroy(); lenis = null; }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();













