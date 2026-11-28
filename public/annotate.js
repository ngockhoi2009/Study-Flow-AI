// Highlight + take notes on the AI summary (Lessons tab).
// Data is stored in pack.marks => it travels with the workspace in localStorage.
(function () {
    const COLORS = { y: "Light yellow", b: "Light blue", g: "Light green", p: "Light pink" };
    const clamp = (x, a, b) => Math.min(Math.max(x, a), b);
    const uidn = () => "n" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    const marks = () => (pack.marks = pack.marks || { runs: {}, notes: [] });
    const panel = () => $("#panel");
    const blockEl = (key) => [...panel().querySelectorAll("[data-ann]")].find((b) => b.dataset.ann === key);

    //----------- Data: formatted runs that never overlap -----------
    function covered(key, s, e, test) {
        const runs = (marks().runs[key] || []).slice().sort((a, b) => a.s - b.s);
        let pos = s;
        for (const r of runs) {
            if (r.e <= pos) continue;
            if (r.s > pos || !test(r)) return false;
            pos = r.e;
            if (pos >= e) return true;
        }
        return pos >= e;
    }
    function edit(key, s, e, fn) {
        const m = marks();
        let runs = m.runs[key] || [];
        const cut = (x) => { runs = runs.flatMap((r) => (r.s < x && x < r.e ? [{ ...r, e: x }, { ...r, s: x }] : [r])); };
        cut(s); cut(e);
        const inside = runs.filter((r) => r.s >= s && r.e <= e).sort((a, b) => a.s - b.s);
        const outside = runs.filter((r) => !(r.s >= s && r.e <= e));
        const mid = [];
        let pos = s;
        for (const r of inside) { if (r.s > pos) mid.push({ s: pos, e: r.s }); mid.push(r); pos = r.e; }
        if (pos < e) mid.push({ s: pos, e });
        mid.forEach(fn);
        const keep = [...outside, ...mid].filter((r) => r.hl || r.u || r.b || r.x).sort((a, b) => a.s - b.s);
        const merged = [];
        for (const r of keep) {
            const l = merged[merged.length - 1];
            if (l && l.e === r.s && l.hl === r.hl && !!l.u === !!r.u && !!l.b === !!r.b && !!l.x === !!r.x) l.e = r.e;
            else merged.push({ ...r });
        }
        if (merged.length) m.runs[key] = merged; else delete m.runs[key];
    }

    //----------- Redraw a paragraph from the data -----------
    function paintBlock(b) {
        const key = b.dataset.ann, m = pack.marks;
        const runs = (m && m.runs[key]) || [], notes = ((m && m.notes) || []).filter((n) => n.block === key);
        const text = b.textContent, len = text.length;
        if (!runs.length && !notes.length) { if (b.children.length) b.textContent = text; return; }
        const cuts = new Set([0, len]);
        runs.forEach((r) => { cuts.add(clamp(r.s, 0, len)); cuts.add(clamp(r.e, 0, len)); });
        notes.forEach((n) => { cuts.add(clamp(n.s, 0, len)); cuts.add(clamp(n.e, 0, len)); });
        const pts = [...cuts].sort((x, y) => x - y), frag = document.createDocumentFragment();
        for (let i = 0; i < pts.length - 1; i++) {
            const a = pts[i], z = pts[i + 1];
            const run = runs.find((r) => r.s <= a && r.e >= z), ns = notes.filter((n) => n.s <= a && n.e >= z);
            const piece = text.slice(a, z);
            if (!run && !ns.length) { frag.append(piece); continue; }
            const cls = ["mk"];
            if (run) { if (run.hl) cls.push("mk-h" + run.hl); if (run.u) cls.push("mk-u"); if (run.b) cls.push("mk-b"); if (run.x) cls.push("mk-x"); }
            const span = document.createElement("span");
            if (ns.length) { cls.push("mk-note"); span.dataset.note = ns[0].id; if (ns.some((n) => n.e === z)) cls.push("mk-note-end"); }
            span.className = cls.join(" ");
            span.textContent = piece;
            frag.append(span);
        }
        b.replaceChildren(frag);
    }
    window.paintMarks = (root) => (root || panel()).querySelectorAll("[data-ann]").forEach(paintBlock);

    //----------- Read the selected text -----------
    const offsetIn = (b, node, off) => { const r = document.createRange(); r.selectNodeContents(b); r.setEnd(node, off); return r.toString().length; };
    function readSelection() {
        const sel = getSelection();
        if (!sel || !sel.rangeCount || sel.isCollapsed || !pack || tab !== "learn") return null;
        const r = sel.getRangeAt(0), root = panel();
        if (!root.contains(r.startContainer) || !root.contains(r.endContainer)) return null;
        const parts = [];
        root.querySelectorAll("[data-ann]").forEach((b) => {
            if (!r.intersectsNode(b)) return;
            const len = b.textContent.length;
            const s = b.contains(r.startContainer) ? offsetIn(b, r.startContainer, r.startOffset) : 0;
            const e = b.contains(r.endContainer) ? offsetIn(b, r.endContainer, r.endOffset) : len;
            if (e > s) parts.push({ key: b.dataset.ann, s, e });
        });
        if (!parts.length) return null;
        return { parts, rect: r.getBoundingClientRect() };
    }

    //----------- Floating toolbar -----------
    const svgNote = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 3h10l4 4v14H5z"/><path d="M14 3v5h5"/><path d="M8 13h8M8 17h5"/></svg>';
    const bar = el("div", { class: "mk-bar hidden", role: "toolbar", "aria-label": "Highlight and note tools" },
        ...Object.entries(COLORS).map(([c, name]) => el("button", { type: "button", class: "mk-dot mk-dot-" + c, "data-hl": c, title: name, "aria-label": name })),
        el("span", { class: "mk-sep" }),
        el("button", { type: "button", class: "mk-fmt mk-fu", "data-f": "u", title: "Underline", "aria-label": "Underline" }, "U"),
        el("button", { type: "button", class: "mk-fmt mk-fb", "data-f": "b", title: "Bold", "aria-label": "Bold" }, "B"),
        el("button", { type: "button", class: "mk-fmt mk-fx", "data-f": "x", title: "Strikethrough", "aria-label": "Strikethrough" }, "S"),
        el("button", { type: "button", class: "mk-fmt mk-fn", "data-f": "note", title: "Take note", "aria-label": "Take note" }));
    bar.querySelector(".mk-fn").innerHTML = svgNote;
    document.body.append(bar);
    bar.addEventListener("mousedown", (e) => e.preventDefault()); // keep the selection when a button is clicked

    let sess = null, mouseDown = false, timer = 0;
    const hideBar = () => { sess = null; bar.classList.add("hidden"); };
    function placeBar(rect) {
        bar.classList.remove("hidden");
        const w = bar.offsetWidth, h = bar.offsetHeight;
        let top = rect.top - h - 10;
        if (top < 8) top = rect.bottom + 10;
        bar.style.top = clamp(top, 8, innerHeight - h - 8) + "px";
        bar.style.left = clamp(rect.left + rect.width / 2 - w / 2, 8, Math.max(8, innerWidth - w - 8)) + "px";
    }
    function refreshBar() {
        if (paperOpen()) return;
        const s = readSelection();
        if (!s) return hideBar();
        sess = s;
        bar.querySelectorAll("[data-hl]").forEach((b) => b.classList.toggle("on", s.parts.every((p) => covered(p.key, p.s, p.e, (r) => r.hl === b.dataset.hl))));
        bar.querySelectorAll("[data-f]:not([data-f=note])").forEach((b) => b.classList.toggle("on", s.parts.every((p) => covered(p.key, p.s, p.e, (r) => r[b.dataset.f]))));
        placeBar(s.rect);
    }
    const schedule = () => { clearTimeout(timer); timer = setTimeout(refreshBar, 30); };
    document.addEventListener("mousedown", (e) => { if (!bar.contains(e.target)) mouseDown = true; });
    document.addEventListener("mouseup", () => { mouseDown = false; schedule(); });
    document.addEventListener("keyup", (e) => { if (e.key.startsWith("Arrow") || e.key === "Shift") schedule(); });
    document.addEventListener("selectionchange", () => { if (!mouseDown) schedule(); });
    addEventListener("scroll", () => { if (sess) refreshBar(); }, { passive: true });
    addEventListener("resize", () => { if (sess) refreshBar(); });

    function finish() {
        persist();
        sess.parts.forEach((p) => { const b = blockEl(p.key); if (b) paintBlock(b); });
        getSelection().removeAllRanges();
        hideBar();
    }
    bar.addEventListener("click", (e) => {
        const btn = e.target.closest("button");
        if (!btn || !sess) return;
        const { parts, rect } = sess;
        if (btn.dataset.hl) {
            const c = btn.dataset.hl, on = parts.every((p) => covered(p.key, p.s, p.e, (r) => r.hl === c));
            parts.forEach((p) => edit(p.key, p.s, p.e, (r) => { r.hl = on ? undefined : c; }));
            return finish();
        }
        const f = btn.dataset.f;
        if (f === "note") {
            const p = parts[0];
            getSelection().removeAllRanges();
            hideBar();
            return openPaper({ id: null, block: p.key, s: p.s, e: p.e, text: "" }, rect);
        }
        const on = parts.every((p) => covered(p.key, p.s, p.e, (r) => r[f]));
        parts.forEach((p) => edit(p.key, p.s, p.e, (r) => { r[f] = on ? undefined : true; }));
        finish();
    });

    //----------- Note slip -----------
    const ta = el("textarea", { rows: "5", maxlength: "600", placeholder: "Write your note here..." });
    const delBtn = el("button", { type: "button", class: "mk-del" }, "Delete");
    const saveBtn = el("button", { type: "button", class: "mk-save" }, "Save");
    const closeBtn = el("button", { type: "button", class: "mk-x-close", "aria-label": "Close note" }, "×");
    const paper = el("div", { class: "mk-paper hidden", role: "dialog", "aria-label": "Note" },
        el("div", { class: "mk-tape" }), closeBtn, ta, el("div", { class: "mk-prow" }, delBtn, saveBtn));
    document.body.append(paper);
    let note = null;
    function paperOpen() { return !paper.classList.contains("hidden"); }
    function openPaper(n, rect) {
        note = n;
        ta.value = n.text || "";
        delBtn.classList.toggle("hidden", !n.id);
        paper.classList.remove("hidden");
        const w = paper.offsetWidth, h = paper.offsetHeight;
        let top = rect.bottom + 12;
        if (top + h > innerHeight - 8) top = Math.max(8, rect.top - h - 12);
        paper.style.top = top + scrollY + "px";
        paper.style.left = clamp(rect.left + rect.width / 2 - w / 2, 8, Math.max(8, innerWidth - w - 8)) + scrollX + "px";
        ta.focus();
    }
    function closePaper(save) {
        if (!paperOpen()) return;
        if (save && note) {
            const text = ta.value.trim(), m = marks();
            if (note.id) {
                const ex = m.notes.find((x) => x.id === note.id);
                if (ex) { if (text) ex.text = text; else m.notes = m.notes.filter((x) => x !== ex); }
            } else if (text) m.notes.push({ id: uidn(), block: note.block, s: note.s, e: note.e, text });
            persist();
            const b = blockEl(note.block);
            if (b) paintBlock(b);
        }
        paper.classList.add("hidden");
        note = null;
    }
    saveBtn.onclick = () => closePaper(true);
    closeBtn.onclick = () => closePaper(true);
    delBtn.onclick = () => {
        if (note && note.id) { const m = marks(), b = blockEl(note.block); m.notes = m.notes.filter((x) => x.id !== note.id); persist(); if (b) paintBlock(b); }
        closePaper(false);
    };
    paper.addEventListener("keydown", (e) => { if (e.key === "Escape") closePaper(true); });
    document.addEventListener("mousedown", (e) => { if (paperOpen() && !paper.contains(e.target) && !e.target.closest(".mk-note")) closePaper(true); });
    // Click highlighted text that has a note to reopen its slip
    panel().addEventListener("click", (e) => {
        const t = e.target.closest(".mk-note");
        if (!t || !getSelection().isCollapsed || !pack) return;
        const n = marks().notes.find((x) => x.id === t.dataset.note);
        if (n) { closePaper(true); openPaper({ ...n }, t.getBoundingClientRect()); }
    });

    if (pack && tab === "learn") window.paintMarks();
})();
