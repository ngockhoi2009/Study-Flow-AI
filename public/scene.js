//----------- Sound (piano + chime) -----------
let ac;
function audio() {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    if (ac.state === "suspended") ac.resume();
    return ac;
}
function note(f, len = 1.6) {
    const a = audio(), t = a.currentTime, out = a.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(0.3, t + 0.008);
    out.gain.exponentialRampToValueAtTime(0.001, t + len);
    out.connect(a.destination);
    [["triangle", f, 1], ["sine", f * 2, 0.25], ["sine", f * 3, 0.08]].forEach(([type, fr, g]) => {
        const o = a.createOscillator(), og = a.createGain();
        o.type = type; o.frequency.value = fr; og.gain.value = g;
        o.connect(og).connect(out);
        o.start(t); o.stop(t + len);
    });
}

//----------- Background scene: dark dusk sky + a large cherry tree as a frame -----------
(function () {
    const svg = $("#scene"), NS = "http://www.w3.org/2000/svg";
    const mk = (t, a = {}, p = svg) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); p.append(e); return e; };
    let seed = 11;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const between = (a, b) => a + rnd() * (b - a);

    const defs = mk("defs");
    const sky = mk("linearGradient", { id: "sky", x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
    [[0, "#0f0a21"], [0.5, "#2a1a42"], [0.82, "#5b2d58"], [1, "#8c3f6c"]].forEach(([o, c]) => mk("stop", { offset: o, "stop-color": c }, sky));
    const moon = mk("radialGradient", { id: "moonglow" }, defs);
    [[0, "#fff3e0", 0.9], [0.35, "#ffd9e6", 0.28], [1, "#ffd9e6", 0]].forEach(([o, c, op]) => mk("stop", { offset: o, "stop-color": c, "stop-opacity": op }, moon));
    const blur = (id, sd) => { const f = mk("filter", { id, x: "-30%", y: "-30%", width: "160%", height: "160%" }, defs); mk("feGaussianBlur", { stdDeviation: sd }, f); };
    blur("soft", 9); blur("soft2", 1.6);

    mk("rect", { width: 1600, height: 900, fill: "url(#sky)" });
    for (let i = 0; i < 70; i++) mk("circle", { cx: between(0, 1600), cy: between(0, 520), r: between(0.5, 1.7), fill: "#fff", opacity: between(0.25, 0.9) });
    mk("circle", { cx: 1230, cy: 190, r: 210, fill: "url(#moonglow)" });
    mk("circle", { cx: 1230, cy: 190, r: 62, fill: "#fff1dc" });
    mk("circle", { cx: 1212, cy: 176, r: 11, fill: "#f3dcc4", opacity: 0.6 });
    mk("circle", { cx: 1252, cy: 208, r: 7, fill: "#f3dcc4", opacity: 0.5 });
    mk("path", { d: "M0 790 C200 730 380 770 560 740 C760 705 930 780 1130 745 C1310 715 1470 770 1600 735 L1600 900 L0 900Z", fill: "#241437" });
    mk("path", { d: "M0 840 C260 800 520 850 800 820 C1080 790 1340 850 1600 815 L1600 900 L0 900Z", fill: "#1a0e2b" });

    // Branch: [start point, 2 control points, end point, thickness, blossom density, blossoms from t=?]
    const B = [
        [[110, 930], [130, 770], [230, 650], [250, 520], 54, 0, 0.7],
        [[250, 520], [300, 380], [520, 300], [760, 230], 34, 1, 0.1],
        [[760, 230], [900, 190], [1060, 150], [1250, 130], 20, 1, 0.1],
        [[250, 520], [200, 400], [160, 300], [90, 170], 24, 1, 0.1],
        [[330, 410], [430, 490], [540, 505], [670, 470], 16, 1, 0.1],
        [[520, 292], [545, 400], [600, 440], [690, 440], 12, 1, 0.15],
        [[1600, 30], [1490, 90], [1390, 120], [1290, 200], 22, 1, 0.1],
        [[1450, 70], [1420, 190], [1450, 260], [1510, 320], 12, 1, 0.1],
        [[770, 225], [800, 320], [860, 360], [960, 370], 11, 1, 0.1],
        [[1100, 150], [1130, 230], [1190, 270], [1280, 280], 10, 1, 0.1]
    ];
    const pt = (b, t) => {
        const u = 1 - t, [p0, p1, p2, p3] = b;
        return [0, 1].map((k) => u * u * u * p0[k] + 3 * u * u * t * p1[k] + 3 * u * t * t * p2[k] + t * t * t * p3[k]);
    };
    const dOf = (b) => `M${b[0]} C${b[1]} ${b[2]} ${b[3]}`;
    const bark = mk("g", { fill: "none", "stroke-linecap": "round" });
    B.forEach((b) => {
        mk("path", { d: dOf(b), stroke: "#2c1a28", "stroke-width": b[4] }, bark);
        mk("path", { d: dOf(b), stroke: "#5a3a48", "stroke-width": Math.max(2, b[4] * 0.22), transform: `translate(${-b[4] * 0.12} ${-b[4] * 0.12})`, opacity: 0.8 }, bark);
    });

    // Blossoms: soft back layer (bokeh), main layer, sparkle layer
    const back = mk("g", { filter: "url(#soft)", opacity: 0.55 }), main = mk("g"), glint = mk("g", { filter: "url(#soft2)" });
    const PAL = ["#f7b9c9", "#fbd3de", "#f29bb4", "#fde7ee", "#ef86a5", "#f9c6d3"];
    B.forEach((b) => {
        if (!b[5]) return;
        for (let t = b[6]; t <= 1.001; t += 0.035) {
            const [x, y] = pt(b, t), spread = 18 + b[4] * 1.6;
            for (let i = 0; i < 4; i++) {
                const cx = x + between(-spread, spread), cy = y + between(-spread * 0.8, spread * 1.1);
                mk("circle", { cx, cy, r: between(14, 30), fill: PAL[(rnd() * PAL.length) | 0], opacity: between(0.78, 0.97) }, main);
            }
            mk("circle", { cx: x + between(-spread, spread), cy: y + between(-spread, spread), r: between(34, 56), fill: "#f29bb4", opacity: 0.6 }, back);
            for (let i = 0; i < 2; i++) mk("circle", { cx: x + between(-spread, spread), cy: y + between(-spread, spread), r: between(3, 7), fill: "#fff3f7", opacity: 0.85 }, glint);
        }
    });
})();

//----------- Falling cherry blossoms -----------
for (let i = 0; i < 22; i++) {
    const s = el("span", { class: "petal" });
    s.style.cssText = `left:${Math.random() * 100}%;--s:${8 + Math.random() * 11}px;animation-duration:${9 + Math.random() * 9}s,${3 + Math.random() * 3}s;animation-delay:${-Math.random() * 15}s,${-Math.random() * 5}s`;
    $("#petals").append(s);
}

//----------- Upright piano with 15 keys (C4 → C6); click or drag the mouse to play -----------
(function () {
    const svg = $("#piano"), NS = "http://www.w3.org/2000/svg";
    const mk = (t, a = {}, p = svg) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); p.append(e); return e; };
    const defs = mk("defs");
    const grad = (id, stops) => { const g = mk("linearGradient", { id, x1: 0, y1: 0, x2: 0, y2: 1 }, defs); stops.forEach(([o, c]) => mk("stop", { offset: o, "stop-color": c }, g)); };
    grad("wood", [[0, "#6a4337"], [0.5, "#3c2620"], [1, "#24150f"]]);
    grad("wk", [[0, "#ffffff"], [0.85, "#f3eaec"], [1, "#d9ccd0"]]);
    grad("bk", [[0, "#4a4448"], [0.7, "#161214"], [1, "#050304"]]);

    mk("ellipse", { cx: 220, cy: 286, rx: 205, ry: 4, fill: "#000", opacity: 0.35 });
    mk("rect", { x: 24, y: 212, width: 26, height: 70, rx: 3, fill: "url(#wood)" });
    mk("rect", { x: 390, y: 212, width: 26, height: 70, rx: 3, fill: "url(#wood)" });
    mk("rect", { x: 213, y: 216, width: 14, height: 36, fill: "url(#wood)" });
    [181, 209, 237].forEach((x) => mk("rect", { x, y: 250, width: 22, height: 8, rx: 3, fill: "#d7b25a" }));
    mk("rect", { x: 6, y: 6, width: 428, height: 18, rx: 6, fill: "url(#wood)" });
    mk("rect", { x: 12, y: 22, width: 416, height: 192, rx: 8, fill: "url(#wood)" });
    mk("rect", { x: 30, y: 34, width: 380, height: 70, rx: 7, fill: "#2f1d18", stroke: "#7a5646", "stroke-width": 1.5 });
    // music stand with sheet music
    mk("rect", { x: 118, y: 38, width: 204, height: 60, rx: 4, fill: "#f4ece2", stroke: "#b9a99a" });
    [48, 70].forEach((y) => { for (let k = 0; k < 5; k++) mk("line", { x1: 126, x2: 314, y1: y + k * 4.5, y2: y + k * 4.5, stroke: "#8f8379", "stroke-width": 0.7 }); });
    [[140, 56], [160, 53], [182, 60], [205, 52], [228, 57], [252, 50], [276, 58], [140, 78], [170, 82], [200, 76], [236, 80], [270, 74]].forEach(([x, y]) => {
        mk("ellipse", { cx: x, cy: y, rx: 3.6, ry: 2.6, fill: "#2b2125", transform: `rotate(-20 ${x} ${y})` });
        mk("line", { x1: x + 3.2, x2: x + 3.2, y1: y - 1, y2: y - 13, stroke: "#2b2125", "stroke-width": 0.9 });
    });
    mk("rect", { x: 16, y: 26, width: 408, height: 5, rx: 2.5, fill: "#fff", opacity: 0.14 });
    mk("rect", { x: 24, y: 108, width: 392, height: 13, rx: 3, fill: "#1f130f" });
    mk("rect", { x: 24, y: 120, width: 392, height: 88, rx: 3, fill: "#120a08" });
    mk("rect", { x: 12, y: 206, width: 416, height: 12, rx: 4, fill: "url(#wood)" });

    const WH = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17, 19, 21, 23, 24], kw = 380 / 15;
    const freq = (st) => 261.63 * Math.pow(2, st / 12);
    const hit = (k, f, fill, up) => {
        const on = (e) => { k.setAttribute("fill", "#f6c9d7"); note(f); };
        k.addEventListener("pointerdown", (e) => { if (k.releasePointerCapture) try { k.releasePointerCapture(e.pointerId); } catch {} on(e); });
        k.addEventListener("pointerenter", (e) => { if (e.buttons & 1) on(e); });
        ["pointerup", "pointerleave", "pointercancel"].forEach((ev) => k.addEventListener(ev, () => k.setAttribute("fill", fill)));
    };
    WH.forEach((st, i) => {
        const k = mk("rect", { x: 30 + i * kw, y: 124, width: kw - 1.2, height: 80, rx: 2.5, fill: "url(#wk)", stroke: "#cdbfc4", "stroke-width": 0.8 });
        hit(k, freq(st), "url(#wk)");
    });
    [0, 1, 3, 4, 5, 7, 8, 10, 11, 12].forEach((i) => {
        const k = mk("rect", { x: 30 + (i + 1) * kw - 8.5, y: 124, width: 16, height: 50, rx: 2.5, fill: "url(#bk)" });
        hit(k, freq(WH[i] + 1), "url(#bk)");
    });

    // Show/hide the piano (remembers the choice; hidden by default on small screens)
    const tg = $("#pianobtn"), box = $("#mascot");
    let on = localStorage.getItem("sf-piano");
    if (on == null) on = innerWidth > 900 ? "1" : "0";
    const apply = () => { document.body.classList.toggle("piano-on", on === "1"); box.classList.toggle("hidden", on !== "1"); tg.classList.toggle("on", on === "1"); tg.setAttribute("aria-pressed", on === "1"); };
    tg.onclick = () => { on = on === "1" ? "0" : "1"; try { localStorage.setItem("sf-piano", on); } catch {} apply(); };
    apply();
})();
