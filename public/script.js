const $ = (s) => document.querySelector(s);
const el = (tag, attrs = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
        if (v == null || v === false) continue;
        if (k === "class") e.className = v;
        else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
        else e.setAttribute(k, v === true ? "" : v);
    }
    kids.flat().forEach((x) => e.append(x && x.nodeType ? x : document.createTextNode(x == null ? "" : x)));
    return e;
};

const TYPE_NAME = { memory: "Knowledge", science: "Math / Physics / Chemistry", vocab: "Vocabulary" };
// W = all workspace tabs; cur = the open tab. The variables below are the working copy of the open tab.
let curMode = "study", codeRes = null;
let W, cur, packs = [], pi = 0, pack = null, sel = -1, tab = "learn", openIdx = -1, stats = {};
let quiz = null, essays = null, deck = [], ci = 0, flip = false, wl = null;
const wlo = { n: 20, custom: "", level: "common" }; // options for building the word list
let builderOpen = false; // remember whether the "Create flashcards" panel is open when redrawing

//----------- API key settings -----------
// Models shown in the dropdown: [value sent to the API, display label]
const MODELS = {
    claude: [
        ["claude-haiku-5-5", "Claude Haiku 5.5 (Free)"],
        ["claude-sonnet-5-5", "Claude Sonnet 5.5 (Free)"],
        ["claude-opus-5-5", "Claude Opus 5.5 (Pro)"],
        ["claude-fable-5-2", "Claude Fable 5.2 (Pro)"]
    ],
    openai: [
        ["gpt-6-luna", "GPT-6 Luna (Free)"],
        ["gpt-5.6", "GPT-5.6 (Free)"],
        ["gpt-6-sol", "GPT-6 Sol (Pro)"],
        ["gpt-6-astra", "GPT-6 Astra (Pro)"]
    ],
    gemini: [
        ["gemini-3.5-flash-lite", "gemini-3.5-flash-lite (free)"],
        ["gemini-3.8-flash", "gemini-3.8-flash (free)"],
        ["gemini-4-neon", "gemini-4-neon (pro)"],
        ["gemini-4-argon", "gemini-4-argon (pro)"]
    ]
};
function fillModels(provider, selected) {
    const list = MODELS[provider] || MODELS.gemini;
    $("#model").replaceChildren(...list.map(([v, t]) => el("option", { value: v }, t)));
    $("#model").value = list.some(([v]) => v === selected) ? selected : list[0][0];
}
$("#aiProvider").onchange = () => fillModels($("#aiProvider").value);
try {
    const s = JSON.parse(localStorage.getItem("sf-settings") || "{}");
    $("#apikey").value = s.key || "";
    if (s.provider && MODELS[s.provider]) $("#aiProvider").value = s.provider;
    fillModels($("#aiProvider").value, s.model);
    $("#remember").checked = !!s.key;
} catch { fillModels($("#aiProvider").value); }
if (!$("#model").value) fillModels($("#aiProvider").value);
if (!$("#apikey").value) $("#settings").classList.remove("hidden");
$("#settingsbtn").onclick = () => $("#settings").classList.toggle("hidden");
$("#savekey").onclick = () => {
    if ($("#remember").checked) localStorage.setItem("sf-settings", JSON.stringify({ key: $("#apikey").value.trim(), model: $("#model").value.trim(), provider: $("#aiProvider").value }));
    else localStorage.removeItem("sf-settings");
    $("#settings").classList.add("hidden");
    say("Settings saved. You can upload your study material now.");
};

//----------- Utilities -----------
let toastT, sayT;
function toast(m) {
    const t = $("#toast");
    t.textContent = m;
    t.classList.remove("hidden");
    clearTimeout(toastT);
    toastT = setTimeout(() => t.classList.add("hidden"), 6000);
}
function say(m) {
    const b = $("#bubble");
    b.textContent = m;
    b.classList.add("show");
    clearTimeout(sayT);
    sayT = setTimeout(() => b.classList.remove("show"), 5000);
}
async function run(btn, fn) {
    const old = btn.textContent;
    btn.disabled = true;
    btn.textContent = "Working...";
    try { await fn(); } catch (e) { toast(e.message); } finally { btn.disabled = false; btn.textContent = old; }
}
async function api(path, body, isForm) {
    const provider = $("#aiProvider").value;
    const key = $("#apikey").value.trim();
    const model = $("#model").value.trim();
    if (!key || !model) {
        $("#settings").classList.remove("hidden");
        throw new Error(!key ? "Please add the API key for the selected AI provider in API Settings first." : "Please choose a model in API Settings.");
    }
    const res = await fetch("/documents/" + path, {
        method: "POST",
        headers: { "x-gemini-key": key, "x-gemini-model": model, "x-ai-provider": provider, ...(isForm ? {} : { "Content-Type": "application/json" }) },
        body: isForm ? body : JSON.stringify(body)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || "Error " + res.status);
    return data;
}

//----------- Multiple workspaces: each tab remembers its own documents, current section, and form (stored in the browser) -----------
const WS_KEY = "sf-workspaces";
const uid = () => "w" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const newWs = (name) => ({ id: uid(), name, auto: true, packs: [], pi: 0, sel: -1, tab: "learn", form: { type: "auto", mode: "auto", fc: false, text: "" }, code: { src: "", res: null } });
function loadW() {
    try { W = JSON.parse(localStorage.getItem(WS_KEY)); } catch { W = null; }
    if (!W || !Array.isArray(W.list) || !W.list.length) { const w = newWs("Tab 1"); W = { active: w.id, list: [w] }; }
    cur = W.list.find((w) => w.id === W.active) || W.list[0];
    W.active = cur.id;
}
function persist() {
    cur.packs = packs; cur.pi = pi; cur.sel = sel; cur.tab = tab;
    cur.code = { src: $("#codein").value, res: codeRes };
    cur.form = { type: $("#doctype").value, mode: $("#docmode").value, fc: $("#fcmode").checked, text: $("#pastetext").value };
    try { localStorage.setItem(WS_KEY, JSON.stringify(W)); } catch { toast("Browser storage is full. Close unused workspaces and try again."); }
}
function renderWs() {
    $("#wsbar").replaceChildren(
        ...W.list.map((w) => el("div", { class: "ws" + (w.id === cur.id ? " on" : "") },
            el("button", { class: "wsname", title: "Click to open; double-click to rename", onclick: () => w.id !== cur.id && openWs(w.id), ondblclick: () => renameWs(w) }, w.name),
            W.list.length > 1 ? el("button", { class: "wsx", title: "Close workspace", onclick: () => closeWs(w) }, "×") : "")),
        el("button", { class: "wsadd", onclick: addWs }, "+ New workspace"));
}
function addWs() {
    persist();
    const w = newWs("Tab " + (W.list.length + 1));
    W.list.push(w);
    openWs(w.id);
}
function renameWs(w) {
    const n = prompt("Workspace name:", w.name);
    if (n && n.trim()) { w.name = n.trim().slice(0, 30); w.auto = false; renderWs(); persist(); }
}
function closeWs(w) {
    if (!confirm(`Close "${w.name}"? Its documents and progress will be deleted.`)) return;
    try { Object.keys(localStorage).filter((k) => k.startsWith("sf-stats:" + w.id + ":")).forEach((k) => localStorage.removeItem(k)); } catch {}
    const i = W.list.indexOf(w);
    W.list.splice(i, 1);
    if (w.id === cur.id) openWs(W.list[Math.max(0, i - 1)].id, true);
    else { renderWs(); persist(); }
}
function openWs(id, skipSave) {
    if (!skipSave) persist();
    cur = W.list.find((w) => w.id === id);
    W.active = id;
    packs = cur.packs || [];
    pi = Math.min(Math.max(cur.pi || 0, 0), Math.max(packs.length - 1, 0));
    pack = packs[pi] || null;
    sel = pack && cur.sel < pack.sections.length ? cur.sel : -1;
    tab = cur.tab || "learn";
    openIdx = -1; quiz = essays = wl = null;
    const f = cur.form || {};
    $("#doctype").value = f.type || "auto";
    $("#docmode").value = f.mode || "auto";
    $("#fcmode").checked = !!f.fc;
    $("#pastetext").value = f.text || "";
    $("#codein").value = (cur.code && cur.code.src) || "";   // each workspace keeps its own code; a new one starts empty
    codeRes = (cur.code && cur.code.res) || null;
    renderCode();
    $("#document").value = "";
    $("#result").textContent = pack ? "Studying: " + pack.title : "";
    mode(curMode);
    stats = pack ? loadStats() : {};
    if (pack) { resetPractice(); renderStudy(); } else $("#study").classList.add("hidden");
    renderWs();
    persist();
}
["#doctype", "#docmode", "#fcmode", "#pastetext", "#codein"].forEach((s) => $(s).addEventListener("input", () => persist()));

//----------- Choose the study pack / section -----------
const secs = () => (sel < 0 ? pack.sections : [pack.sections[sel]]);
const inSel = (topic) => sel < 0 || topic === pack.sections[sel].title;
const material = () => ({ title: pack.title, type: pack.type, sections: secs(), formulas: pack.formulas.filter((f) => inSel(f.topic)), flashcards: pack.flashcards.filter((f) => inSel(f.topic)) });
function resetPractice() {
    quiz = essays = wl = null;
    deck = pack.flashcards.filter((f) => inSel(f.topic));
    ci = 0; flip = false;
}
function setPack(i) {
    pi = i; pack = packs[i]; sel = -1; tab = "learn"; openIdx = -1;
    stats = loadStats();
    resetPractice();
    renderStudy();
}
function setSection(i) {
    sel = i; openIdx = -1;
    if (tab === "progress") tab = "learn";
    resetPractice();
    renderStudy();
}

//----------- Right/wrong statistics per section (stored per tab + study pack) -----------
const skey = () => "sf-stats:" + cur.id + ":" + pack.title;
const loadStats = () => { try { return JSON.parse(localStorage.getItem(skey()) || "{}"); } catch { return {}; } };
const saveStats = () => localStorage.setItem(skey(), JSON.stringify(stats));
function record(topic, ok) {
    const t = (stats[topic] = stats[topic] || { ok: 0, bad: 0 });
    ok ? t.ok++ : t.bad++;
    saveStats();
}
const pctOf = (t) => { const v = stats[t]; const n = v ? v.ok + v.bad : 0; return n ? Math.round((v.ok / n) * 100) : null; };
const weakTopics = () => sel >= 0 ? [] : Object.entries(stats)
    .filter(([, v]) => v.bad > 0)
    .map(([topic, v]) => ({ topic, wrong: v.bad, score: v.bad * (v.bad / (v.ok + v.bad)) }))
    .sort((a, b) => b.score - a.score).slice(0, 3)
    .map(({ topic, wrong }) => ({ topic, wrong }));

//----------- Paste from Word/Docs: keep bold text as **word** -----------
$("#pastetext").addEventListener("paste", (e) => {
    const html = e.clipboardData && e.clipboardData.getData("text/html");
    if (!html) return;
    const doc = new DOMParser().parseFromString(html, "text/html");
    let out = "", found = false;
    (function walk(n, bold) {
        if (n.nodeType === 3) {
            const t = n.nodeValue.replace(/\s+/g, " ");
            if (bold && t.trim()) { found = true; out += t.replace(/^(\s*)(.*?)(\s*)$/, "$1**$2**$3"); } else out += t;
            return;
        }
        if (n.nodeType !== 1) return;
        const tag = n.tagName;
        if (/^(STYLE|SCRIPT|HEAD)$/.test(tag)) return;
        let b = bold;
        if (/^(B|STRONG)$/.test(tag)) b = true;
        const fw = /(?:^|[;\s])font-weight:\s*(bold|[1-9]00|normal)/i.exec(n.getAttribute("style") || "");
        if (fw) b = /bold|[6-9]00/i.test(fw[1]);
        n.childNodes.forEach((c) => walk(c, b));
        if (/^(P|DIV|LI|TR|H[1-6]|UL|OL|TABLE)$/.test(tag)) out += "\n";
        else if (tag === "BR") out += "\n";
        else if (/^(TD|TH)$/.test(tag)) out += "\t";
    })(doc.body, false);
    if (!found) return; // no bold text: let the browser paste normally
    e.preventDefault();
    const text = out.replace(/\*\*(\s*)\*\*/g, "$1").replace(/\n{3,}/g, "\n\n").trim();
    if (!document.execCommand("insertText", false, text)) e.target.value += text;
    persist();
    toast("Bold formatting has been preserved from the pasted text.");
});

//----------- Upload documents (several files + pasted text) -----------
$("#uploadform").onsubmit = async (e) => {
    e.preventDefault();
    const files = [...$("#document").files], text = $("#pastetext").value.trim();
    if (!files.length && text.length < 30) return toast("Choose a file or paste some study material first.");
    $("#result").textContent = "Analyzing your material...";
    let got = [];
    await run($("#gobtn"), async () => {
        const fd = new FormData();
        fd.append("type", $("#doctype").value);
        fd.append("mode", $("#docmode").value);
        fd.append("fc", $("#fcmode").checked ? "1" : "0");
        fd.append("summarydetail", $("#summarydetail").value);
        fd.append("summarylength", $("#summarylength").value);
        fd.append("text", text);
        files.forEach((f) => fd.append("documents", f));
        got = (await api("upload", fd, true)).packs;
        packs = got; pi = 0;
        if (cur.auto) { cur.name = (got[0].subject || got[0].title || cur.name).slice(0, 24); renderWs(); }
        const n = got.reduce((a, p) => a + p.flashcards.length, 0);
        $("#result").textContent = (got.length > 1 ? `Created ${got.length} study packs by topic.` : "Ready: " + got[0].title) + (n ? ` · ${n} flashcard` : "");
        say("Analysis complete. Let’s start learning!");
        setPack(0);
        if (n) { tab = "cards"; renderStudy(); }
    });
    if (!got.length) $("#result").textContent = pack ? "Studying: " + pack.title : "";
};

//----------- Study interface -----------
function renderStudy() {
    $("#study").classList.remove("hidden");
    $("#packbar").replaceChildren(...(packs.length > 1 ? packs.map((p, i) =>
        el("button", { class: "tab" + (i === pi ? " on" : ""), onclick: () => setPack(i) }, `Pack ${i + 1}: ${p.title}`)) : []));
    $("#secbar").replaceChildren(
        el("button", { class: "tab" + (sel < 0 ? " on" : ""), onclick: () => setSection(-1) }, "All sections"),
        ...pack.sections.map((s, i) => {
            const p = pctOf(s.title);
            return el("button", { class: "tab" + (sel === i ? " on" : ""), title: s.title, onclick: () => setSection(i) },
                `${i + 1}. ${s.title}`, el("span", { class: "mini" }, el("i", { style: `width:${p || 0}%` })));
        }));
    const tabs = [["learn", "Lessons"]];
    if (pack.type === "science") tabs.push(["formula", "Formulas"]);
    tabs.push(["cards", "Flashcards"], ["quiz", "Quiz"], ["essay", "Written Practice"], ["progress", "Progress"]);
    if (!tabs.some(([id]) => id === tab)) tab = "learn";
    $("#tabs").replaceChildren(...tabs.map(([id, label]) =>
        el("button", { class: "tab" + (tab === id ? " on" : ""), onclick: () => { tab = id; renderStudy(); } }, label)));
    const p = $("#panel");
    p.replaceChildren();
    ({ learn: viewLearn, formula: viewFormula, cards: viewCards, quiz: viewQuiz, essay: viewEssay, progress: viewProgress })[tab](p);
    persist();
}

// Section list: only titles are shown; click one to expand its content
function viewLearn(p) {
    p.append(el("div", { class: "chips" }, el("span", { class: "chip" }, TYPE_NAME[pack.type]), pack.subject ? el("span", { class: "chip soft" }, pack.subject) : ""),
        el("h2", {}, sel < 0 ? pack.title : secs()[0].title));
    if (sel < 0) p.append(el("p", { "data-ann": "summary" }, pack.summary), el("p", { class: "hint" }, `${pack.sections.length} sections. Select a section to explore its content. Select any text to highlight it or add a note.`));
    secs().forEach((s) => {
        const idx = pack.sections.indexOf(s), pc = pctOf(s.title);
        const body = el("div", { class: "accbody" }, el("p", { "data-ann": `s${idx}:sum` }, s.summary), el("ul", {}, s.keyPoints.map((k, j) => el("li", { "data-ann": `s${idx}:k${j}` }, k))),
            pc != null ? el("p", { class: "hint" }, `Section accuracy: ${pc}%`) : "");
        if (sel >= 0) return p.append(body);
        const isOpen = openIdx === idx;
        p.append(el("div", { class: "acc" + (isOpen ? " open" : "") },
            el("button", { class: "acchead", onclick: () => { openIdx = isOpen ? -1 : idx; renderStudy(); } },
                el("span", { class: "num" }, String(idx + 1)), el("span", { class: "t" }, s.title),
                pc != null ? el("span", { class: "hint" }, pc + "%") : "", el("span", {}, isOpen ? "▾" : "▸")),
            isOpen ? body : ""));
    });
    if (window.paintMarks) paintMarks(p);
}

// ---- Math rendering: KaTeX when it is available, readable plain text when it is not ----
const MATH_DELIMS = [{ left: "$$", right: "$$", display: true }, { left: "\\[", right: "\\]", display: true }, { left: "\\(", right: "\\)", display: false }, { left: "$", right: "$", display: false }];
const looksPlain = (t) => !/[\\^_{}]/.test(t) && /[A-Za-z]{4,}/.test(t);   // e.g. "Area = base × height"
function texInto(node, tex, display) {
    tex = String(tex || "").trim();
    node.textContent = tex;
    if (!window.katex || !tex || looksPlain(tex)) { node.classList.add("plain"); return node; }
    try { window.katex.render(tex, node, { displayMode: !!display, throwOnError: true, strict: "ignore", trust: false }); node.classList.remove("plain"); }
    catch { node.textContent = tex; node.classList.add("plain"); }
    return node;
}
const SUP = { "2": "²", "3": "³", "-1": "⁻¹", "-2": "⁻²", "-3": "⁻³" };
const prettyUnits = (t) => (t.includes("$") ? t : t.replace(/\^(-?[123])(?!\d)/g, (m, n) => SUP[n] || m));   // m/s^2 -> m/s²
function mathText(node, text) {   // normal sentence that may contain $...$ math
    node.textContent = prettyUnits(String(text || ""));
    if (window.renderMathInElement) { try { window.renderMathInElement(node, { delimiters: MATH_DELIMS, throwOnError: false, strict: "ignore" }); } catch {} }
    return node;
}
function viewFormula(p) {
    const fs = pack.formulas.filter((f) => inSel(f.topic));
    p.append(el("h2", {}, "Formula Sheet"));
    if (!fs.length) return p.append(el("p", {}, "No formulas were found in this section."));
    p.append(el("div", { class: "fgrid" }, fs.map((f) => {
        const vars = String(f.variables || "").split(/\s*;\s*|\n+/).map((v) => v.trim()).filter(Boolean);
        const varList = vars.map((v) => {
            const m = v.match(/^([^:=]{1,24}?)\s*[:=]\s*(.+)$/);   // "F: force (N)"
            if (!m) return el("li", {}, mathText(el("span", {}), v));
            return el("li", {}, texInto(el("span", { class: "sym" }), m[1], false), mathText(el("span", {}), m[2]));
        });
        return el("article", { class: "fcard" },
            el("h3", {}, f.name || "Formula"),
            sel < 0 && f.topic ? el("div", { class: "ftopic" }, f.topic) : "",
            texInto(el("div", { class: "fbox" }), f.formula, true),
            varList.length ? el("ul", { class: "fvars" }, varList) : "",
            f.example ? el("div", { class: "fex" }, el("b", {}, "Example: "), mathText(el("span", {}), f.example)) : "");
    })));
}
// KaTeX is loaded with `defer`: if the formula tab was restored before it arrived, draw it again once it is ready
addEventListener("load", () => { if (window.katex && pack && tab === "formula") renderStudy(); });

// Create flashcards: build a word list (10/20/30/40 or custom; hardest / most common / bold) and then produce the cards
function viewBuilder(p) {
    const box = el("details", { class: "builder", open: builderOpen || !deck.length || !!wl });
    const getN = () => (wlo.n === "x" ? Math.min(60, Math.max(5, parseInt(wlo.custom) || 0)) : +wlo.n); // read at click time, never a stale value
    const titles = pack.sections.map((s) => s.title);
    const nSel = el("select", { onchange: (e) => { wlo.n = e.target.value; renderStudy(); } },
        [10, 20, 30, 40].map((v) => el("option", { value: v, selected: String(wlo.n) === String(v) }, `${v} words`)),
        el("option", { value: "x", selected: wlo.n === "x" }, "Custom..."));
    const lvSel = el("select", { onchange: (e) => (wlo.level = e.target.value) },
        [["common", "Most useful"], ["hard", "Most challenging"], ["bold", "Bold terms in the document"]].map(([v, t]) => el("option", { value: v, selected: wlo.level === v }, t)));
    box.append(el("summary", { onclick: () => (builderOpen = !box.open) }, "Build flashcards from this document"),
        el("p", { class: "hint" }, "Choose a word count and selection criteria, generate a list, remove any words you do not need, then create your flashcards."),
        el("div", { class: "row" }, el("label", {}, "Word count ", nSel),
            wlo.n === "x" ? el("label", {}, "5-60 ", el("input", { type: "number", min: 5, max: 60, value: wlo.custom, style: "width:90px", oninput: (e) => (wlo.custom = e.target.value) })) : "",
            el("label", {}, "Priority ", lvSel),
            el("button", { onclick: (e) => run(e.target, async () => {
                if (wlo.n === "x" && !parseInt(wlo.custom)) throw new Error("Enter a word count between 5 and 60.");
                wl = (await api("wordlist", { source: pack.source, count: getN(), level: wlo.level })).words.map((w) => ({ ...w, on: true }));
                renderStudy();
            }) }, "Generate word list"),
            el("button", { class: "ghost", onclick: (e) => run(e.target, async () => {
                pack.flashcards = (await api("flashcards", { source: pack.source, titles, limit: 40 })).flashcards;
                resetPractice(); say("Context-aware flashcards created!"); renderStudy();
            }) }, "Create full deck (AI-selected words)")));
    if (wl) {
        const chosen = wl.filter((w) => w.on);
        box.append(el("div", { class: "wlist" }, wl.map((w) => el("label", { class: "wchip" + (w.on ? " on" : "") },
            el("input", { type: "checkbox", checked: w.on, onchange: (e) => { w.on = e.target.checked; renderStudy(); } }), w.word, w.note ? el("small", {}, w.note) : ""))),
            el("div", { class: "row" },
                el("button", { disabled: !chosen.length, onclick: (e) => run(e.target, async () => {
                    pack.flashcards = (await api("flashcards", { source: pack.source, words: chosen.map((w) => w.word), titles })).flashcards;
                    resetPractice(); say("Flashcards are ready!"); renderStudy();
                }) }, `Create flashcards (${chosen.length} words)`),
                el("button", { class: "ghost", onclick: () => { const all = chosen.length < wl.length; wl.forEach((w) => (w.on = all)); renderStudy(); } }, chosen.length < wl.length ? "Select all" : "Clear selection")));
    }
    p.append(box);
}

function exportCsv(cards) {
    const q = (s) => '"' + String(s || "").replace(/"/g, '""') + '"';
    const csv = "\uFEFF" + cards.map((c) => [c.front, c.back, c.example].map(q).join(",")).join("\n");
    const a = el("a", { href: URL.createObjectURL(new Blob([csv], { type: "text/csv" })), download: (pack.title || "flashcard") + ".csv" });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function viewCards(p) {
    p.append(el("h2", {}, "Flashcards"));
    viewBuilder(p);
    const c = deck[ci];
    if (!c) return p.append(el("p", {}, pack.flashcards.length ? "No flashcards are available for this section." : "No flashcards yet. Create a set using the builder above."));
    const mark = (ok) => {
        record(c.topic || pack.title, ok);
        ci = (ci + 1) % deck.length; flip = false;
        say(ok ? "Well done! On to the next card." : "Keep practicing. You can review this card again later.");
        renderStudy();
    };
    const speak = () => {
        if (!window.speechSynthesis) return toast("Text-to-speech is not supported by this browser.");
        const u = new SpeechSynthesisUtterance(c.front.replace(/[\/\[(].*$/, "").trim());
        u.lang = "en-US";
        speechSynthesis.cancel(); speechSynthesis.speak(u);
    };
    p.append(el("p", { class: "hint" }, `Card ${ci + 1} of ${deck.length}. Select the card to flip it.`),
        el("div", { class: "card3d" + (flip ? " flip" : ""), onclick: () => { flip = !flip; renderStudy(); } },
            flip ? [el("b", { class: "big" }, c.back), c.example ? el("p", { class: "hint" }, c.example) : ""] : el("b", { class: "big" }, c.front)),
        el("div", { class: "row" },
            el("button", { class: "ghost", onclick: () => mark(false) }, "Still learning"),
            el("button", { onclick: () => mark(true) }, "Got it"),
            el("button", { class: "ghost", onclick: speak }, "🔊 Listen"),
            el("button", { class: "ghost", onclick: () => { deck.sort(() => Math.random() - 0.5); ci = 0; flip = false; renderStudy(); } }, "Shuffle"),
            el("button", { class: "ghost", title: "CSV file compatible with Anki", onclick: () => exportCsv(deck) }, "Export CSV")));
}

function viewQuiz(p) {
    const wk = weakTopics();
    p.append(el("h2", {}, "Multiple-choice quiz" + (sel >= 0 ? `: ${secs()[0].title}` : "")),
        el("p", { class: "hint" }, wk.length ? "Focus on challenging topics: " + wk.map((w) => `${w.topic} (${w.wrong})`).join(", ") : sel >= 0 ? "Questions will only cover the selected section." : "No performance data yet. This quiz will cover all sections evenly."));
    if (!quiz) {
        const n = el("select", {}, [5, 10, 15].map((v) => el("option", { value: v }, String(v))));
        return p.append(el("div", { class: "row" }, el("label", {}, "Questions ", n),
            el("button", { onclick: (e) => run(e.target, async () => {
                const d = await api("quiz", { material: material(), type: pack.type, count: +n.value, weak: wk });
                quiz = { qs: d.questions, i: 0, score: 0, picked: null };
                renderStudy();
            }) }, "Generate quiz")));
    }
    if (quiz.i >= quiz.qs.length) {
        return p.append(el("h3", {}, `Result: ${quiz.score}/${quiz.qs.length}`),
            el("button", { onclick: () => { quiz = null; renderStudy(); } }, "New quiz"));
    }
    const q = quiz.qs[quiz.i], done = quiz.picked != null;
    p.append(q.topic ? el("span", { class: "chip soft" }, q.topic) : "",
        el("h3", {}, `Question ${quiz.i + 1}/${quiz.qs.length}: ${q.question}`),
        el("div", { class: "opts" }, q.options.map((o, idx) => el("button", {
            class: "opt" + (done ? (idx === q.answer ? " right" : idx === quiz.picked ? " wrong" : "") : ""),
            disabled: done,
            onclick: () => {
                quiz.picked = idx;
                const ok = idx === q.answer;
                if (ok) quiz.score++;
                record(q.topic || pack.title, ok);
                say(ok ? "Correct! Great work!" : "Not quite. Review the explanation and try to remember it.");
                renderStudy();
            }
        }, o))));
    if (done) p.append(el("p", {}, q.explanation),
        el("button", { onclick: () => { quiz.i++; quiz.picked = null; renderStudy(); } }, quiz.i + 1 < quiz.qs.length ? "Next question" : "View results"));
}

function viewEssay(p) {
    p.append(el("h2", {}, "Written Practice" + (sel >= 0 ? `: ${secs()[0].title}` : "")));
    if (!essays) {
        return p.append(el("p", { class: "hint" }, "Generate questions from your material and receive AI feedback, with extra focus on topics you find difficult."),
            el("button", { onclick: (e) => run(e.target, async () => {
                const d = await api("essay", { material: material(), type: pack.type, count: 3, weak: weakTopics() });
                essays = d.questions.map((q) => ({ ...q, answer: "", result: null }));
                renderStudy();
            }) }, "Generate 3 written questions"));
    }
    essays.forEach((q, i) => {
        const ta = el("textarea", { rows: "5", placeholder: "Write your answer here..." }, q.answer);
        ta.oninput = () => (q.answer = ta.value);
        p.append(el("div", { class: "sec" }, q.topic ? el("span", { class: "chip soft" }, q.topic) : "",
            el("h3", {}, `Question ${i + 1}: ${q.question}`), ta,
            el("div", { class: "row" }, el("button", { onclick: (e) => run(e.target, async () => {
                if (q.answer.trim().length < 5) throw new Error("Write your answer before submitting.");
                q.result = await api("grade", { question: q.question, keyPoints: q.keyPoints, answer: q.answer, type: pack.type });
                record(q.topic || pack.title, q.result.score >= 6);
                say(q.result.score >= 6 ? "Great work!" : "Review the missing points and try again.");
                renderStudy();
            }) }, q.result ? "Grade again" : "Grade answer")),
            q.result ? el("div", { class: "grade" }, el("b", {}, `Score: ${q.result.score}/10`), el("p", {}, q.result.feedback),
                q.result.missing.length ? el("p", {}, "Missing points: " + q.result.missing.join("; ")) : "",
                el("details", {}, el("summary", {}, "Model answer"), el("p", {}, q.result.modelAnswer))) : ""));
    });
    p.append(el("button", { class: "ghost", onclick: () => { essays = null; renderStudy(); } }, "New questions"));
}

function viewProgress(p) {
    p.append(el("h2", {}, "Progress by section"), el("p", { class: "hint" }, "Select a section to study it individually."));
    pack.sections.forEach((s, i) => {
        const v = stats[s.title] || { ok: 0, bad: 0 }, tot = v.ok + v.bad, pc = pctOf(s.title) || 0;
        p.append(el("div", { class: "bar pick", onclick: () => setSection(i) },
            el("div", { class: "barhead" }, el("span", {}, `${i + 1}. ${s.title}`), el("span", { class: "hint" }, tot ? `${v.ok} correct · ${v.bad} incorrect` : "Not attempted")),
            el("div", { class: "track" }, el("div", { class: "fill" + (tot && pc < 60 ? " low" : ""), style: `width:${pc}%` }))));
    });
    p.append(el("button", { class: "ghost", onclick: () => { if (confirm("Clear all progress for this pack?")) { stats = {}; saveStats(); renderStudy(); } } }, "Clear progress"));
}

//----------- Code analysis: fix errors + command reference -----------
$("#m-doc").onclick = () => mode("study");
$("#m-code").onclick = () => mode("code");
$("#m-chill").onclick = () => mode("chill");
// mode: "study" | "code" | "chill"  (true/false still accepted: study/chill)
function mode(m) {
    if (m === true) m = "study"; else if (m === false) m = "chill";
    curMode = m;
    const chill = m === "chill", code = m === "code", study = m === "study";
    document.body.classList.toggle("chill-active", chill);
    document.body.classList.toggle("code-active", code);
    $("#chillspace").classList.toggle("hidden", !chill);
    $("#m-doc").classList.toggle("on", study);
    $("#m-code").classList.toggle("on", code);
    $("#m-chill").classList.toggle("on", chill);
    $("main > .card").classList.toggle("hidden", !study);
    $("#codemode").classList.toggle("hidden", !code);
    $("#study").classList.toggle("hidden", !study || !pack);
    if (chill) $("#chatpanel").classList.add("hidden");
    if (code) window.scrollTo({ top: 0 });
    document.dispatchEvent(new CustomEvent("sf-mode", { detail: { chill, mode: m } }));
}
function renderCode() {
    const d = codeRes, out = $("#codeout");
    const card = (...k) => el("div", { class: "card" }, ...k);
    if (!d) return out.replaceChildren(el("div", { class: "card codeempty" }, el("p", { class: "hint" }, "Your review will appear here: the issues found, the corrected code, and a reference for every command used.")));
    const issues = d.issues || [], cmds = d.commands || [];
    out.replaceChildren(
        card(el("h2", {}, "Issues found" + (d.language ? ` (${d.language})` : "")),
            issues.length ? el("ul", {}, issues.map((i) => el("li", {}, `${i.line ? "[" + i.line + "] " : ""}${i.problem} → ${i.fix}`))) : el("p", {}, "No obvious issues found.")),
        card(el("h2", {}, "Corrected code"), el("pre", {}, d.fixedCode || ""),
            el("button", { class: "ghost", onclick: (ev) => { navigator.clipboard && navigator.clipboard.writeText(d.fixedCode || ""); ev.target.textContent = "Copied"; } }, "Copy code")),
        card(el("h2", {}, "Code reference"), el("div", { class: "scroll" }, el("table", {},
            el("thead", {}, el("tr", {}, ["Keyword / Function", "Explanation", "Example", "Role in this code"].map((h) => el("th", {}, h)))),
            el("tbody", {}, cmds.map((c) => el("tr", {}, el("td", { class: "fx" }, c.name), el("td", {}, c.explain), el("td", { class: "fx" }, c.example), el("td", {}, c.role))))))));
}
$("#codebtn").onclick = (e) => run(e.target, async () => {
    if (!$("#codein").value.trim()) throw new Error("Paste some code first.");
    codeRes = await api("code", { code: $("#codein").value });
    renderCode(); persist();
    say("Done. Review the code reference to understand the changes.");
});
$("#codeclear").onclick = () => { $("#codein").value = ""; codeRes = null; renderCode(); persist(); };
renderCode();


//-----------Floating AI tutor-----------
const chatHistory = [];
function addChatMessage(role, content) {
    const node = el("div", { class: "chat-message " + role }, content);
    $("#chatmessages").append(node);
    $("#chatmessages").scrollTop = $("#chatmessages").scrollHeight;
}
$("#chatlaunch").onclick = () => {
    $("#chatpanel").classList.toggle("hidden");
    if (!$("#chatpanel").classList.contains("hidden")) $("#chatinput").focus();
};
$("#chatclose").onclick = () => $("#chatpanel").classList.add("hidden");
$("#chatform").onsubmit = async (event) => {
    event.preventDefault();
    const message = $("#chatinput").value.trim();
    if (!message) return;
    $("#chatinput").value = "";
    addChatMessage("user", message);
    chatHistory.push({ role: "user", content: message });
    const send = $("#chatsend");
    send.disabled = true;
    const pending = el("div", { class: "chat-message assistant" }, "Thinking...");
    $("#chatmessages").append(pending);
    let context = "";
    if (pack) context = JSON.stringify({ title: pack.title, subject: pack.subject, sections: pack.sections, formulas: pack.formulas }).slice(0, 18000);
    try {
        const result = await api("chat", { message, context, history: chatHistory.slice(-8, -1) });
        pending.textContent = result.reply;
        chatHistory.push({ role: "assistant", content: result.reply });
    } catch (error) {
        pending.textContent = error.message;
        if (/API key/i.test(error.message)) $("#settings").classList.remove("hidden");
    } finally {
        send.disabled = false;
        $("#chatmessages").scrollTop = $("#chatmessages").scrollHeight;
        $("#chatinput").focus();
    }
};

//----------- Startup: reopen the tab used last time -----------
loadW();
openWs(cur.id, true);
say("Welcome to StudyFlow AI! Add your API key, then upload a document to begin.");

// Import a publicly shared Drive file into the study workflow
$("#driveimport").onclick = async () => {
    const link = $("#drivelink").value.trim();
    if (!link) return toast("Paste a Google Drive link first.");
    await run($("#driveimport"), async () => {
        const response = await fetch("/documents/drive-import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ link }) });
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || "Drive import failed");
        $("#pastetext").value = result.text;
        toast("Drive content imported. Click Analyze materials.");
    });
};
