(() => {
    const $ = (s) => document.querySelector(s);
    const $$ = (s) => [...document.querySelectorAll(s)];
    const rand = (a, b) => a + Math.random() * (b - a);
    const settingsOf = () => { try { return JSON.parse(localStorage.getItem("sf-settings") || "{}"); } catch { return {}; } };
    let inChill = false;

    /* ================= 1. Scenes: 22 bundled pictures, crossfade ================= */
    // Pictures live in public/scenes (full size) and public/scenes/thumbs (picker previews).
    // [title, caption, file name, weather played in "Auto" mode: rain | snow | sakura | autumn | leaves | null]
    const SCENES = [
        ["Blush hour at Fuji", "Petals on the water, and a mountain keeping watch.", "sakura1", "sakura"],
        ["Amber lane after rain", "Red leaves, wet stone, and lanterns lighting the way.", "autumn1", "autumn"],
        ["The moonlit pagoda", "Snow settles on old stone. Everything is hushed.", "snow1", "snow"],
        ["A stream in the green", "Let the little river carry the noise away.", "green1", "leaves"],
        ["Rooftop over the city", "A thousand lights, a quiet rain, and nowhere to be.", "city1", "rain"],
        ["Fireside study", "Warm candles, old maps, and a book waiting for you.", "library1", "rain"],
        ["Blossom lane at dusk", "Pink branches over a lamplit street.", "sakura2", "sakura"],
        ["Lantern street in red leaves", "The evening smells of woodsmoke and maple.", "autumn3", "autumn"],
        ["The mountain village", "Warm windows under a sky full of stars.", "snow4", "snow"],
        ["A seaside village at night", "Blossoms, a calm bay, and one lit window.", "green2", "leaves"],
        ["Waterfall under the blossoms", "Purple petals and the sound of falling water.", "dark3", "sakura"],
        ["The moonlit reading room", "Blue light through tall windows, and a desk just for you.", "library3", "snow"],
        ["Frosted blossoms", "Spring and winter, sharing one quiet road.", "snow2", "snow"],
        ["Cottages by the autumn sea", "Cobbles glowing amber after the rain.", "autumn2", "autumn"],
        ["Bamboo lantern river", "Little lights floating down a midnight stream.", "dark5", "leaves"],
        ["The pink pagoda bridge", "A glowing garden that never really sleeps.", "dark4", "sakura"],
        ["Walking home in the snow", "One set of footprints, and a warm light ahead.", "snow5", "snow"],
        ["The red torii", "A crimson gate under a very large moon.", "dark2", "autumn"],
        ["The great hall", "A hush of a thousand books and one far window.", "library2", null],
        ["Stairs to the torii", "Lanterns, moss, and a path that climbs into the trees.", "green3", "leaves"],
        ["The lamplit snow path", "Bare branches, soft flakes, and little lights in a row.", "snow3", "snow"],
        ["A shooting star", "Make a wish from the rooftop, then let it go.", "city2", null]
    ];
    const FX_EMOJI = { rain: "🌧️", snow: "❄️", sakura: "🌸", autumn: "🍁", leaves: "🍃" };
    const scenes = SCENES.map(([title, desc, file, fx]) => ({ title, desc, fx, url: `scenes/${file}.webp`, thumb: `scenes/thumbs/${file}.webp` }));

    let sceneIndex = 0, sceneTimer = null, paused = false, layer = "A", showToken = 0, failCount = 0;
    const imgs = { A: $("#imgA"), B: $("#imgB") };
    const picker = $("#scenePicker");

    function addThumb(s) {
        const b = document.createElement("button");
        b.className = "scene-thumb"; b.type = "button"; b.dataset.url = s.url; b.title = s.desc;
        const im = document.createElement("img"); im.src = s.thumb; im.alt = ""; im.loading = "lazy";
        const sp = document.createElement("span"); sp.textContent = s.title;
        b.append(im, sp);
        if (s.fx) { const t = document.createElement("i"); t.textContent = FX_EMOJI[s.fx]; t.setAttribute("aria-hidden", "true"); b.append(t); }
        b.onclick = () => { showScene(scenes.indexOf(s)); restartScenes(); };
        picker.append(b);
    }
    function markActive() {
        $$(".scene-thumb").forEach((t) => t.classList.toggle("active", t.dataset.url === scenes[sceneIndex].url));
        const on = picker.querySelector(".scene-thumb.active"); if (on && picker.classList.contains("open")) on.scrollIntoView({ block: "nearest" });
    }
    function showScene(i) {
        sceneIndex = (i + scenes.length) % scenes.length;
        const url = scenes[sceneIndex].url, token = ++showToken;
        const from = imgs[layer], to = imgs[layer === "A" ? "B" : "A"];
        markActive();
        if (from.getAttribute("src") === url) { applyWeather(); return; }
        const pre = new Image();
        pre.onload = () => {
            if (token !== showToken) return;
            failCount = 0;
            to.src = url; to.classList.remove("on"); void to.offsetWidth;
            to.classList.add("on"); from.classList.remove("on"); layer = layer === "A" ? "B" : "A";
            applyWeather();
            new Image().src = scenes[(sceneIndex + 1) % scenes.length].url;   // warm the cache for the next scene
        };
        pre.onerror = () => { if (token === showToken && ++failCount < scenes.length) showScene(sceneIndex + 1); };
        pre.src = url;
    }
    function restartScenes() { clearInterval(sceneTimer); if (!paused && inChill && scenes.length > 1) sceneTimer = setInterval(() => showScene(sceneIndex + 1), 32000); }
    scenes.forEach(addThumb); markActive();
    $("#prevScene").onclick = () => { showScene(sceneIndex - 1); restartScenes(); };
    $("#nextScene").onclick = () => { showScene(sceneIndex + 1); restartScenes(); };
    $("#autoScene").onclick = () => { paused = !paused; $("#autoIcon").setAttribute("href", paused ? "#i-play" : "#i-pause"); restartScenes(); };
    $("#sceneMenu").onclick = (e) => { e.stopPropagation(); setWxMenu(false); picker.classList.toggle("open"); markActive(); };
    document.addEventListener("click", (e) => { if (!e.target.closest("#scenePicker, #sceneMenu")) picker.classList.remove("open"); });
    $("#chillSettings").onclick = () => $("#settings").classList.toggle("hidden");

    /* ================= 2. Little reminder: speech bubbles ================= */
    const lines = [
        "You don't have to finish everything today.",
        "Rest is part of studying, not the opposite of it.",
        "Small steps still count as steps.",
        "Be as kind to yourself as you would be to a friend.",
        "Take a breath. The page will wait.",
        "You are more than a score.",
        "Slow progress is still progress.",
        "It's okay to not understand it yet.",
        "Drink some water. Roll your shoulders. You're doing fine.",
        "Tomorrow's you will be glad you started.",
        "Nothing grows in a hurry.",
        "Let your mind be quiet for a minute.",
        "One page at a time is plenty.",
        "Mistakes are just your brain practising.",
        "You've come further than you think.",
        "Good things take time to bloom.",
        "Breathe in slowly… and out.",
        "Your best today can look different from yesterday's.",
        "Closing your eyes for a minute is allowed.",
        "You're not behind. You're on your own path."
    ];
    let lineIdx = Math.floor(Math.random() * lines.length), lastZone = -1;
    const bubbleLayer = $("#bubbleLayer");
    function showReminder() {
        lineIdx = (lineIdx + 1) % lines.length;
        let zone; do { zone = Math.floor(Math.random() * 3); } while (zone === lastZone); lastZone = zone;   // 0 left · 1 centre · 2 right
        const b = document.createElement("div");
        const tails = ["tail-bl", "tail-br", "tail-bc"];
        b.className = "speech " + tails[Math.floor(Math.random() * 3)];
        b.textContent = lines[lineIdx];
        bubbleLayer.append(b);
        const w = b.offsetWidth, h = b.offsetHeight, vw = innerWidth, vh = innerHeight;
        const centre = [rand(.13, .26), rand(.42, .58), rand(.74, .87)][zone] * vw;
        b.style.left = Math.max(10, Math.min(vw - w - 10, centre - w / 2)) + "px";
        b.style.top = Math.max(80, Math.min(vh - h - 150, rand(.26, .56) * vh)) + "px";
        while (bubbleLayer.children.length > 3) bubbleLayer.firstChild.remove();
        const anim = b.animate([
            { opacity: 0, transform: "translateY(14px) scale(.94)" },
            { opacity: 1, transform: "translateY(0) scale(1)", offset: .09 },
            { opacity: 1, transform: "translateY(-38px) scale(1)", offset: .72 },
            { opacity: 0, transform: "translateY(-70px) scale(1)" }
        ], { duration: 7000, easing: "ease-out", fill: "forwards" });
        anim.onfinish = () => b.remove();
    }
    $("#reminderBtn").onclick = showReminder;

    /* ================= 3. Lesson peek (bottom-left, faint until hovered) ================= */
    const peekBtn = $("#lessonPeek"), peekPanel = $("#lessonPanel");
    let peekIdx = 0, peekPack = null;
    function renderPeek() {
        const topics = $("#peekTopics"), body = $("#peekBody");
        topics.replaceChildren(); body.replaceChildren();
        const p = (typeof pack !== "undefined") ? pack : null;
        if (!p || !p.sections || !p.sections.length) {
            topics.style.display = "none";
            const m = document.createElement("p"); m.className = "peek-empty";
            m.textContent = "Open a lesson in Study Space and it will appear here, softly, while you relax.";
            body.append(m); return;
        }
        topics.style.display = "";
        if (peekPack !== p || peekIdx >= p.sections.length) { peekPack = p; peekIdx = 0; }
        p.sections.forEach((s, i) => {
            const c = document.createElement("button"); c.type = "button"; c.className = "peek-chip" + (i === peekIdx ? " on" : "");
            c.textContent = `${i + 1}. ${s.title}`; c.title = s.title;
            c.onclick = () => { peekIdx = i; renderPeek(); };
            topics.append(c);
        });
        const s = p.sections[peekIdx], h = document.createElement("h4"); h.textContent = s.title; body.append(h);
        if (s.summary) { const sm = document.createElement("p"); sm.textContent = s.summary; body.append(sm); }
        if (s.keyPoints && s.keyPoints.length) { const ul = document.createElement("ul"); s.keyPoints.forEach((k) => { const li = document.createElement("li"); li.textContent = k; ul.append(li); }); body.append(ul); }
    }
    function setPeek(open) {
        if (open) { closeMusic(); if (typeof sel !== "undefined" && typeof pack !== "undefined" && pack && sel >= 0) { peekIdx = sel; peekPack = pack; } renderPeek(); }
        peekPanel.classList.toggle("hidden", !open);
        peekBtn.classList.toggle("open", open); peekBtn.setAttribute("aria-expanded", open);
        $("#peekIcon").setAttribute("href", open ? "#i-close" : "#i-lesson");
    }
    peekBtn.onclick = () => setPeek(peekPanel.classList.contains("hidden"));
    function closeMusic() { $("#musicpanel").classList.add("hidden"); }
    $("#musiclaunch").addEventListener("click", () => { if (inChill && !$("#musicpanel").classList.contains("hidden")) setPeek(false); });

    /* ================= 4. Weather (canvas): rain · snow · cherry blossoms · autumn leaves · green leaves ================= */
    const wc = $("#weatherCanvas"), wctx = wc.getContext("2d");
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches ? .5 : 1;   // fewer, slower particles if the system asks for less motion
    const WX_KEY = "sf-chill-weather", WX_MODES = ["off", "auto", "rain", "snow", "sakura", "autumn", "leaves"];
    let wxMode = "auto"; try { const m = localStorage.getItem(WX_KEY); if (WX_MODES.includes(m)) wxMode = m; } catch {}
    let wxType = null, wxRaf = 0, wxLast = 0, wxParts = [], wxToken = 0, wxT = 0, wdpr = 1;

    // Shapes are drawn in a unit box (-1..1) and scaled per particle.
    const SHAPE = {
        petal: new Path2D("M0 -1C.85 -.85 1 .45 .16 1L0 .78L-.16 1C-1 .45 -.85 -.85 0 -1Z"),
        leaf: new Path2D("M0 -1C.78 -.45 .78 .5 0 1C-.78 .5 -.78 -.45 0 -1Z"),
        vein: new Path2D("M0 -.8V1.25M0 .1L.38 -.3M0 .1L-.38 -.3M0 .5L.32 .15M0 .5L-.32 .15"),
        maple: (() => { const p = new Path2D(), N = 120; for (let i = 0; i <= N; i++) { const a = i / N * Math.PI * 2, lobe = (1 + Math.cos(5 * (a + Math.PI / 2))) / 2, serr = 1 + .05 * Math.cos(25 * (a + Math.PI / 2)); let r = (.58 + .42 * Math.pow(lobe, 1.15)) * serr; if (Math.sin(a) > .55) r *= .78 + .22 * (1 - Math.sin(a)) / .45; const x = r * Math.cos(a), y = r * Math.sin(a); i ? p.lineTo(x, y) : p.moveTo(x, y); } p.closePath(); return p; })(),
        mapleVein: new Path2D("M0 -.85V1.25M0 .2L.55 -.2M0 .2L-.55 -.2M0 .55L.45 .3M0 .55L-.45 .3"),
        stem: new Path2D("M0 .3V1.2")
    };
    const COLORS = {
        sakura: ["#ffc2d6", "#ffb0c8", "#ffd6e4", "#f7a1bd", "#fff0f5"],
        autumn: ["#e8641b", "#f08a24", "#d9381e", "#f2b632", "#b3401a", "#e0a02a"],
        leaves: ["#6fcf6a", "#4fb35a", "#9bdc7a", "#3f9a52", "#b5e48c", "#58c47a"]
    };
    const BASE_COUNT = { rain: 160, snow: 170, sakura: 62, autumn: 48, leaves: 40 };
    const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
    const gust = () => Math.sin(wxT * .21) * .6 + Math.sin(wxT * .53 + 1.3) * .4;   // slow wind, -1..1

    function wxResize() { wdpr = Math.min(devicePixelRatio || 1, 1.5); wc.width = innerWidth * wdpr; wc.height = innerHeight * wdpr; wctx.setTransform(wdpr, 0, 0, wdpr, 0, 0); }
    function wxCount(type) { return Math.round(BASE_COUNT[type] * Math.max(.4, Math.min(1.4, innerWidth * innerHeight / 2070000)) * calm); }
    function spawn(type, init) {
        const w = innerWidth, h = innerHeight, d = Math.random();   // d: 0 = far, 1 = near
        const p = { d, x: rand(0, w), y: init ? rand(0, h) : rand(-40, -10), ph: rand(0, 6.28), rot: rand(0, 6.28), fl: rand(0, 6.28) };
        if (type === "rain") { p.v = rand(9, 17); p.a = rand(.12, .36); }
        else if (type === "snow") { p.r = 1.2 + d * 3.2; p.vy = .45 + d * 1.25; p.sw = .25 + Math.random() * .5; p.a = .5 + d * .45; }
        else if (type === "sakura") { p.s = 5 + d * 7; p.vy = .55 + d * .85; p.sw = .4 + Math.random() * .6; p.vr = rand(-.025, .025); p.vf = rand(.02, .05); p.c = pick(COLORS.sakura); p.a = .6 + d * .35; }
        else if (type === "autumn") { p.s = 9 + d * 10; p.vy = .75 + d * 1.1; p.sw = .5 + Math.random() * .9; p.vr = rand(-.04, .04); p.vf = rand(.03, .08); p.c = pick(COLORS.autumn); p.shape = Math.random() < .55 ? "maple" : "leaf"; p.a = .78 + d * .22; }
        else if (type === "leaves") { p.s = 9 + d * 9; p.vx = 1.3 + d * 2.4; p.vy = 0; p.amp = .5 + Math.random() * 1.1; p.vf = rand(.015, .04); p.c = pick(COLORS.leaves); p.a = .72 + d * .28; p.y = rand(0, h); if (!init) p.x = rand(-60, -20); }
        return p;
    }
    const STEP = {
        rain(p, k, w, h) { p.y += p.v * k; p.x += p.v * .16 * k; if (p.y > h + 30) { p.y = -30; p.x = rand(-50, w); } },
        snow(p, k, w, h) { p.ph += .012 * k * (.5 + p.d); p.y += p.vy * k; p.x += (Math.sin(p.ph) * p.sw + gust() * .55 * (.4 + p.d)) * k; if (p.y > h + 10) { p.y = -10; p.x = rand(0, w); } if (p.x > w + 10) p.x = -10; else if (p.x < -10) p.x = w + 10; },
        sakura(p, k, w, h) { p.ph += .018 * k; p.fl += p.vf * k; p.rot += p.vr * k; p.y += p.vy * k; p.x += (Math.sin(p.ph) * p.sw + .35 + gust() * .8) * k * (.5 + p.d * .6); if (p.y > h + 24) { p.y = -24; p.x = rand(-30, w); } if (p.x > w + 30) p.x = -30; else if (p.x < -30) p.x = w + 30; },
        autumn(p, k, w, h) { p.ph += .02 * k; p.fl += p.vf * k; p.rot += p.vr * k + Math.sin(p.ph) * .008 * k; p.y += p.vy * k; p.x += (Math.sin(p.ph) * p.sw + .2 + gust() * .9) * k * (.5 + p.d * .6); if (p.y > h + 30) { p.y = -30; p.x = rand(-30, w); } if (p.x > w + 40) p.x = -40; else if (p.x < -40) p.x = w + 40; },
        leaves(p, k, w, h) { p.ph += .025 * k; p.fl += p.vf * k; const vy = Math.sin(p.ph) * p.amp - .15; p.x += (p.vx + gust() * .8) * k; p.y += vy * k; p.rot = Math.atan2(vy, p.vx) + Math.PI / 2 + Math.sin(p.ph * 1.7) * 1.1; if (p.x > w + 40) { p.x = rand(-80, -30); p.y = rand(0, h); } if (p.y > h + 30) p.y = -30; else if (p.y < -30) p.y = h + 30; }
    };
    function drawShape(p, path, color, sx, sy, vein) {
        wctx.save(); wctx.translate(p.x, p.y); wctx.rotate(p.rot); wctx.scale(sx, sy);
        wctx.globalAlpha = p.a; wctx.fillStyle = color; wctx.fill(path);
        if (vein) { wctx.globalAlpha = p.a * .5; wctx.strokeStyle = "rgba(40,20,10,.55)"; wctx.lineWidth = .07; wctx.stroke(vein); }
        wctx.restore();
    }
    const DRAW = {
        rain(p) { wctx.globalAlpha = 1; wctx.lineWidth = 1; wctx.lineCap = "round"; wctx.strokeStyle = `rgba(205,220,245,${p.a})`; wctx.beginPath(); wctx.moveTo(p.x, p.y); wctx.lineTo(p.x - p.v * .16 * 2.2, p.y - p.v * 2.2); wctx.stroke(); },
        snow(p) {
            wctx.fillStyle = "#fff";
            if (p.r > 2.6) { wctx.globalAlpha = p.a * .22; wctx.beginPath(); wctx.arc(p.x, p.y, p.r * 2, 0, 6.2832); wctx.fill(); }
            wctx.globalAlpha = p.a; wctx.beginPath(); wctx.arc(p.x, p.y, p.r, 0, 6.2832); wctx.fill();
        },
        sakura(p) { drawShape(p, SHAPE.petal, p.c, p.s * .6 * Math.max(.3, Math.abs(Math.cos(p.fl))), p.s, null); },
        autumn(p) { const f = Math.max(.35, Math.abs(Math.cos(p.fl))), m = p.shape === "maple"; drawShape(p, m ? SHAPE.maple : SHAPE.leaf, p.c, p.s * (m ? 1 : .6) * f, p.s, m ? SHAPE.mapleVein : SHAPE.vein); },
        leaves(p) { const f = Math.max(.5, Math.abs(Math.cos(p.fl))); drawShape(p, SHAPE.leaf, p.c, p.s * .62 * f, p.s, SHAPE.vein); }
    };
    function wxFrame(ts) {
        const dt = Math.min((ts - wxLast) / 1000 || .016, .05), k = dt * 60 * calm; wxLast = ts; wxT += dt;
        const w = innerWidth, h = innerHeight, step = STEP[wxType], draw = DRAW[wxType];
        wctx.clearRect(0, 0, w, h);
        for (const p of wxParts) { step(p, k, w, h); draw(p); }
        wctx.globalAlpha = 1;
        wxRaf = requestAnimationFrame(wxFrame);
    }
    // Fade the old weather out, then start the new one (null = clear sky).
    function setWeatherType(type) {
        if (type === wxType && (wc.classList.contains("show") || !type)) return;
        const token = ++wxToken;
        const swap = () => {
            if (token !== wxToken) return;
            cancelAnimationFrame(wxRaf); wxType = type;
            document.body.classList.toggle("fx-rain", type === "rain");
            if (!type || !inChill) { wxParts = []; wc.classList.remove("show"); return; }
            wxResize(); wxParts = Array.from({ length: wxCount(type) }, () => spawn(type, true));
            wxLast = performance.now(); wxRaf = requestAnimationFrame(wxFrame); wc.classList.add("show");
        };
        if (wc.classList.contains("show")) { wc.classList.remove("show"); setTimeout(swap, 800); } else swap();
    }
    function effectiveWeather() { return wxMode === "off" ? null : wxMode === "auto" ? scenes[sceneIndex].fx : wxMode; }
    function applyWeather() { setWeatherType(inChill ? effectiveWeather() : null); updateWxUi(); }
    function stopWeather() { wxToken++; cancelAnimationFrame(wxRaf); wxType = null; wxParts = []; wc.classList.remove("show"); document.body.classList.remove("fx-rain"); }
    addEventListener("resize", () => { if (wxType && inChill) { wxResize(); } });

    const wxBtn = $("#weatherBtn"), wxMenu = $("#wxMenu"), wxBadge = $("#wxBadge");
    function setWxMenu(open) { wxMenu.classList.toggle("open", open); $("#wxWrap").classList.toggle("open", open); wxBtn.setAttribute("aria-expanded", open); }
    function updateWxUi() {
        const t = inChill ? effectiveWeather() : null;
        wxBtn.classList.toggle("active", !!t);
        wxBadge.textContent = t ? FX_EMOJI[t] : ""; wxBadge.classList.toggle("on", !!t);
        $$(".wx-item").forEach((b) => b.setAttribute("aria-checked", b.dataset.wx === wxMode));
    }
    function setWxMode(m) { wxMode = m; try { localStorage.setItem(WX_KEY, m); } catch {} applyWeather(); }
    wxBtn.onclick = (e) => { e.stopPropagation(); picker.classList.remove("open"); setWxMenu(!wxMenu.classList.contains("open")); };
    $$(".wx-item").forEach((b) => b.onclick = () => { setWxMode(b.dataset.wx); setWxMenu(false); });
    document.addEventListener("click", (e) => { if (!e.target.closest("#wxWrap")) setWxMenu(false); });
    updateWxUi();

    /* ================= 5. Paper note → lantern ================= */
    const notePanel = $("#chillNotePanel"), skyNote = $("#skyNote");
    let lanternN = 0;
    function lanternSVG(n) {
        return `<svg viewBox="0 0 100 140" aria-hidden="true"><defs>
          <linearGradient id="lb${n}" x1="0" x2="1"><stop offset="0" stop-color="#b9582f"/><stop offset=".22" stop-color="#f29a4a"/><stop offset=".5" stop-color="#ffd993"/><stop offset=".78" stop-color="#f29a4a"/><stop offset="1" stop-color="#b9582f"/></linearGradient>
          <radialGradient id="lg${n}" cx=".5" cy=".8" r=".6"><stop offset="0" stop-color="#fff6cf" stop-opacity="1"/><stop offset=".5" stop-color="#ffbf62" stop-opacity=".55"/><stop offset="1" stop-color="#ff9c3a" stop-opacity="0"/></radialGradient></defs>
          <ellipse cx="50" cy="92" rx="44" ry="50" fill="url(#lg${n})" opacity=".45"/>
          <path d="M19 20C10 46 8 80 14 112H86C92 80 90 46 81 20Z" fill="url(#lb${n})"/>
          <ellipse cx="50" cy="100" rx="34" ry="34" fill="url(#lg${n})"/>
          <path d="M50 18V112M34 19C30 52 30 82 33 112M66 19C70 52 70 82 67 112" stroke="#a24d26" stroke-opacity=".3" stroke-width="1" fill="none"/>
          <path d="M19 20Q50 10 81 20L81 24Q50 15 19 24Z" fill="#8a3f22"/>
          <rect x="13" y="110" width="74" height="6" rx="3" fill="#7a3720"/>
          <path d="M24 116L50 126 76 116" stroke="#5b2c19" stroke-opacity=".7" fill="none"/>
          <g class="flame"><path d="M50 128C43 120 46.5 111 50 103 53.5 111 57 120 50 128Z" fill="#ffb347"/><path d="M50 126C46.5 121 48 115 50 110 52 115 53.5 121 50 126Z" fill="#fff4b8"/></g></svg>`;
    }
    function softChime() {
        try {
            const a = audio(), t = a.currentTime;
            [784, 1174.66].forEach((f, i) => {
                const o = a.createOscillator(), g = a.createGain();
                o.type = "sine"; o.frequency.value = f;
                g.gain.setValueAtTime(0.0001, t + i * .25); g.gain.exponentialRampToValueAtTime(.05, t + i * .25 + .03); g.gain.exponentialRampToValueAtTime(.0001, t + i * .25 + 2.4);
                o.connect(g).connect(a.destination); o.start(t + i * .25); o.stop(t + i * .25 + 2.5);
            });
        } catch {}
    }
    function releaseLantern(text, cx, cy) {
        const n = ++lanternN, layerEl = $("#lanternLayer");
        const L = document.createElement("div"); L.className = "lantern";
        L.innerHTML = `<div class="lantern-sway">${lanternSVG(n)}<div class="lantern-text hand-old"></div></div>`;
        L.querySelector(".lantern-text").textContent = text;
        L.querySelector(".lantern-sway").style.animationDelay = (-Math.random() * 4) + "s";
        L.style.left = (cx - 52) + "px"; L.style.top = (cy - 73) + "px"; L.style.opacity = "0";
        layerEl.append(L);
        const inflate = L.animate([{ transform: "scale(.1)", opacity: 0 }, { transform: "scale(1)", opacity: 1 }], { duration: 1300, delay: 450, easing: "cubic-bezier(.2,.8,.2,1)", fill: "forwards" });
        inflate.onfinish = () => {
            const rise = cy + 220, w = innerWidth, dir = Math.random() < .5 ? -1 : 1;
            const dx = (k) => dir * Math.sin(k * 5.2) * w * rand(.03, .06) + dir * k * w * .05;
            const fly = L.animate([
                { transform: "translate(0,0) scale(1)", opacity: 1 },
                { transform: `translate(${dx(.25)}px,${-rise * .25}px) scale(.86)`, opacity: 1, offset: .25 },
                { transform: `translate(${dx(.5)}px,${-rise * .5}px) scale(.66)`, opacity: 1, offset: .5 },
                { transform: `translate(${dx(.8)}px,${-rise * .8}px) scale(.46)`, opacity: .85, offset: .8 },
                { transform: `translate(${dx(1)}px,${-rise}px) scale(.3)`, opacity: 0 }
            ], { duration: rand(19000, 24000), easing: "cubic-bezier(.4,0,.6,1)", fill: "forwards" });
            let sparks = 0;
            const emb = setInterval(() => {
                if (sparks++ > 18) return clearInterval(emb);
                const r = L.getBoundingClientRect(), e = document.createElement("div"); e.className = "ember";
                e.style.left = (r.left + r.width / 2 + rand(-6, 6)) + "px"; e.style.top = (r.bottom - r.height * .06) + "px";
                layerEl.append(e);
                e.animate([{ opacity: .9, transform: "translate(0,0)" }, { opacity: 0, transform: `translate(${rand(-14, 14)}px,${rand(30, 70)}px) scale(.3)` }], { duration: rand(1400, 2200), easing: "ease-out" }).onfinish = () => e.remove();
            }, 1100);
            fly.onfinish = () => { clearInterval(emb); L.remove(); };
        };
    }
    function say(msg) { const m = $("#skyMessage"); m.textContent = msg; m.classList.add("show"); setTimeout(() => m.classList.remove("show"), 4200); }
    function setNote(open) {
        if (open) setBook(false);
        notePanel.classList.toggle("hidden", !open);
        if (open) setTimeout(() => skyNote.focus(), 350);
    }
    $("#chillNoteToggle").onclick = () => setNote(notePanel.classList.contains("hidden"));
    $("#closeChillNote").onclick = () => setNote(false);
    notePanel.addEventListener("pointerdown", (e) => { if (e.target === notePanel) setNote(false); });
    skyNote.addEventListener("input", () => $("#noteCount").textContent = `${skyNote.value.length} / 240`);
    $("#sendNote").onclick = () => {
        const text = skyNote.value.trim(); if (!text) { skyNote.focus(); return; }
        const paper = $("#paper"), r = paper.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        $("#sendNote").disabled = true; skyNote.readOnly = true;
        softChime();
        // the paper folds in on itself while a lantern blooms from the same spot
        const fold = paper.animate([
            { transform: "scale(1)", opacity: 1, filter: "brightness(1)" },
            { transform: "scale(.5,.42) rotate(3deg)", opacity: .95, filter: "brightness(1.12)", offset: .55 },
            { transform: "scale(.1) rotate(8deg)", opacity: 0, filter: "brightness(1.3)" }
        ], { duration: 950, easing: "cubic-bezier(.5,0,.8,.4)", fill: "forwards" });
        releaseLantern(text, cx, cy);
        notePanel.animate([{ background: "rgba(8,6,14,.38)" }, { background: "rgba(8,6,14,0)" }], { duration: 1100, fill: "forwards" });
        fold.onfinish = () => {
            notePanel.classList.add("hidden"); fold.cancel();
            notePanel.getAnimations().forEach((a) => a.cancel());
            skyNote.value = ""; skyNote.readOnly = false; $("#sendNote").disabled = false; $("#noteCount").textContent = "0 / 240";
            say("Your words are drifting up to the sky ✧");
        };
    };

    /* ================= 6. The little notebook that writes back by hand ================= */
    const bookPanel = $("#comfortBookPanel"), msgBox = $("#comfortMessages"), history = [];
    function setBook(open) {
        if (open) setNote(false);
        bookPanel.classList.toggle("hidden", !open);
        if (open) setTimeout(() => $("#comfortInput").focus(), 400);
    }
    $("#chillBookToggle").onclick = () => setBook(bookPanel.classList.contains("hidden"));
    $("#closeComfortBook").onclick = () => setBook(false);
    bookPanel.addEventListener("pointerdown", (e) => { if (e.target === bookPanel) setBook(false); });
    function inkWrite(p, text) {
        return new Promise((resolve) => {
            const chars = Array.from(String(text).normalize("NFC")); let i = 0, skip = false;
            p.textContent = ""; p.classList.add("writing");
            p.addEventListener("click", () => { skip = true; }, { once: true });
            const finish = () => { p.textContent = chars.join(""); p.classList.remove("writing"); p.classList.add("inked"); msgBox.scrollTop = msgBox.scrollHeight; resolve(); };
            const step = () => {
                if (skip || i >= chars.length) return finish();
                const ch = chars[i++]; p.textContent = chars.slice(0, i).join(""); msgBox.scrollTop = msgBox.scrollHeight;
                let d = rand(22, 52);
                if (/[.!?…]/.test(ch)) d += 280; else if (/[,;:]/.test(ch)) d += 120; else if (ch === "\n") d += 320;
                setTimeout(step, d);
            };
            step();
        });
    }
    async function sendToBook() {
        const input = $("#comfortInput"), message = input.value.trim(); if (!message) return;
        const s = settingsOf();
        const provider = $("#aiProvider").value || s.provider || "gemini", key = $("#apikey").value.trim() || s.key || "", model = $("#model").value.trim() || s.model || "";
        if (!key || !model) { $("#settings").classList.remove("hidden"); setBook(false); return; }
        const u = document.createElement("p"); u.className = "nb-user"; u.textContent = message; msgBox.append(u);
        const a = document.createElement("p"); a.className = "nb-ai thinking"; a.innerHTML = "<span>·</span><span>·</span><span>·</span>"; msgBox.append(a);
        input.value = ""; $("#comfortSend").disabled = true; msgBox.scrollTop = msgBox.scrollHeight;
        try {
            const res = await fetch("/documents/comfort-chat", { method: "POST", headers: { "Content-Type": "application/json", "x-ai-provider": provider, "x-ai-key": key, "x-ai-model": model }, body: JSON.stringify({ message, history: history.slice(-8) }) });
            const data = await res.json();
            if (!res.ok) throw new Error(data.message || "The little notebook could not reply just now.");
            a.classList.remove("thinking"); await inkWrite(a, data.reply);
            history.push({ role: "user", content: message }, { role: "assistant", content: data.reply });
        } catch (err) { a.classList.remove("thinking"); a.textContent = err.message; }
        finally { $("#comfortSend").disabled = false; msgBox.scrollTop = msgBox.scrollHeight; input.focus(); }
    }
    $("#comfortForm").onsubmit = (e) => { e.preventDefault(); sendToBook(); };
    $("#comfortInput").addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); sendToBook(); } });

    /* ================= 7. Enter / leave Chill Space ================= */
    document.addEventListener("sf-mode", (e) => {
        inChill = e.detail.chill;
        if (inChill) { $("#settings").classList.add("hidden"); restartScenes(); applyWeather(); }
        else { clearInterval(sceneTimer); stopWeather(); updateWxUi(); setPeek(false); setNote(false); setBook(false); picker.classList.remove("open"); setWxMenu(false); }
    });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && inChill) { setPeek(false); setNote(false); setBook(false); picker.classList.remove("open"); setWxMenu(false); } });

    // Daily goals and deadline list are stored locally in this browser.
    const STORE="sf-focus-v1"; let focus={deadlines:[],goals:[]}; try{focus=JSON.parse(localStorage.getItem(STORE))||focus;}catch{}
    const saveFocus=()=>localStorage.setItem(STORE,JSON.stringify(focus));
    function renderFocus(){
        const dl=$("#deadlineList"); dl.replaceChildren();
        focus.deadlines.sort((a,b)=>new Date(a.date)-new Date(b.date));
        if(!focus.deadlines.length) dl.innerHTML='<div class="focus-empty">No deadlines yet. Keep your pace gentle.</div>';
        focus.deadlines.forEach(item=>{const row=document.createElement("div");row.className="focus-item";const text=document.createElement("div");text.style.flex="1";text.textContent=item.name;const meta=document.createElement("span");meta.className="focus-meta";const diff=new Date(item.date)-Date.now();if(diff<0){row.classList.add("overdue");meta.textContent="Past deadline";}else{const days=Math.floor(diff/86400000),hours=Math.floor(diff%86400000/3600000),mins=Math.floor(diff%3600000/60000);meta.textContent=`${days?days+"d ":""}${hours}h ${mins}m left · ${new Date(item.date).toLocaleString()}`;}text.append(meta);const del=document.createElement("button");del.textContent="×";del.title="Remove deadline";del.onclick=()=>{focus.deadlines=focus.deadlines.filter(x=>x.id!==item.id);saveFocus();renderFocus();};row.append(text,del);dl.append(row);});
        const gl=$("#goalList");gl.replaceChildren();if(!focus.goals.length)gl.innerHTML='<div class="focus-empty">One small step is enough for today.</div>';
        focus.goals.forEach(item=>{const row=document.createElement("div");row.className="focus-item";const cb=document.createElement("input");cb.type="checkbox";cb.checked=item.done;cb.onchange=()=>{item.done=cb.checked;saveFocus();renderFocus();};const text=document.createElement("span");text.textContent=item.name;text.style.flex="1";if(item.done)text.style.textDecoration="line-through";const del=document.createElement("button");del.textContent="×";del.onclick=()=>{focus.goals=focus.goals.filter(x=>x.id!==item.id);saveFocus();renderFocus();};row.append(cb,text,del);gl.append(row);});
    }
    $("#deadlineForm").onsubmit=e=>{e.preventDefault();const name=$("#deadlineName").value.trim(),date=$("#deadlineDate").value;if(!name||!date)return;focus.deadlines.push({id:Date.now()+Math.random(),name,date});$("#deadlineName").value="";saveFocus();renderFocus();};
    $("#goalForm").onsubmit=e=>{e.preventDefault();const name=$("#goalName").value.trim();if(!name)return;focus.goals.push({id:Date.now()+Math.random(),name,done:false});$("#goalName").value="";saveFocus();renderFocus();};
    $("#showDeadlines").onclick=()=>{ $("#showDeadlines").classList.add("active");$("#showGoals").classList.remove("active");$("#deadlineView").classList.remove("hidden");$("#goalView").classList.add("hidden");};
    $("#showGoals").onclick=()=>{ $("#showGoals").classList.add("active");$("#showDeadlines").classList.remove("active");$("#goalView").classList.remove("hidden");$("#deadlineView").classList.add("hidden");};
    renderFocus(); setInterval(renderFocus,60000);
    // Drag by the little handle; position is remembered.
    const widget=$("#focusWidget"),grip=$("#focusGrip");try{const pos=JSON.parse(localStorage.getItem("sf-focus-pos"));if(pos){widget.style.left=pos.left;widget.style.top=pos.top;}}catch{}
    let drag=null;grip.addEventListener("pointerdown",e=>{drag={x:e.clientX-widget.offsetLeft,y:e.clientY-widget.offsetTop};grip.setPointerCapture(e.pointerId);widget.classList.add("dragging");});grip.addEventListener("pointermove",e=>{if(!drag)return;widget.style.left=Math.max(0,Math.min(innerWidth-widget.offsetWidth,e.clientX-drag.x))+"px";widget.style.top=Math.max(0,Math.min(innerHeight-80,e.clientY-drag.y))+"px";});grip.addEventListener("pointerup",()=>{if(!drag)return;drag=null;widget.classList.remove("dragging");localStorage.setItem("sf-focus-pos",JSON.stringify({left:widget.style.left,top:widget.style.top}));});


})();
