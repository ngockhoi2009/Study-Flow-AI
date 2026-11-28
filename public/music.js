/* StudyFlow AI · Vinyl player
   A queue of YouTube links played one after another through the YouTube IFrame API.
   Loop modes: off · loop playlist · loop one. The record spins only while music plays. */
(() => {
    const $ = (s) => document.querySelector(s);
    const say = (m) => (typeof toast === "function" ? toast(m) : console.log(m));
    const KEY = "sf-music-v1";

    const panel = $("#musicpanel"), deck = $("#deck"), listEl = $("#mpList");
    let queue = [], cur = 0, loop = "all";           // loop: off | all | one
    let player = null, apiState = "idle", ready = false;
    let playing = false, loaded = false, wantPlay = false, errorStreak = 0;

    try {
        const saved = JSON.parse(localStorage.getItem(KEY) || "null");
        if (saved) { queue = (saved.queue || []).filter((t) => t && /^[\w-]{11}$/.test(t.id)); cur = Math.min(saved.cur || 0, Math.max(0, queue.length - 1)); loop = ["off", "all", "one"].includes(saved.loop) ? saved.loop : "all"; }
    } catch { /* ignore */ }
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ queue, cur, loop })); } catch { /* ignore */ } };

    /* ---------- YouTube API ---------- */
    function loadApi() {
        if (apiState !== "idle") return;
        apiState = "loading";
        const prev = window.onYouTubeIframeAPIReady;
        window.onYouTubeIframeAPIReady = () => { if (prev) prev(); makePlayer(); };
        const s = document.createElement("script");
        s.src = "https://www.youtube.com/iframe_api";
        s.onerror = () => { apiState = "idle"; wantPlay = false; say("Could not reach YouTube. Check your connection."); };
        document.head.append(s);
    }
    function makePlayer() {
        player = new YT.Player("ytHost", {
            width: "200", height: "200", host: "https://www.youtube-nocookie.com",
            playerVars: { playsinline: 1, rel: 0, controls: 0, disablekb: 1, origin: location.origin },
            events: {
                onReady: () => { ready = true; apiState = "ready"; if (wantPlay) loadTrack(cur); },
                onStateChange: onState,
                onError: onError
            }
        });
    }
    function onState(e) {
        const S = YT.PlayerState;
        if (e.data === S.PLAYING) { errorStreak = 0; setPlaying(true); grabTitle(); }
        else if (e.data === S.PAUSED) setPlaying(false);
        else if (e.data === S.ENDED) trackEnded();
    }
    function onError() {
        if (queue[cur]) queue[cur].bad = true;
        errorStreak++; save(); render();
        if (errorStreak >= queue.length) { errorStreak = 0; loaded = false; setPlaying(false); say("None of these videos can be played here."); return; }
        say("That video can't be embedded, skipping it.");
        step(1, true);
    }
    function grabTitle() {
        try {
            const t = player.getVideoData().title, item = queue[cur];
            if (t && item && item.title !== t) { item.title = t; save(); render(); }
        } catch { /* ignore */ }
    }

    /* ---------- Playback control ---------- */
    function loadTrack(i) {
        if (!queue.length) return;
        cur = ((i % queue.length) + queue.length) % queue.length;
        wantPlay = true; save(); render();
        if (apiState === "idle") { loadApi(); return; }
        if (!ready) return;
        loaded = true;
        player.loadVideoById(queue[cur].id);
    }
    function togglePlay() {
        if (!queue.length) { say("Paste a YouTube link first."); $("#youtubeurl").focus(); return; }
        if (playing) { player.pauseVideo(); return; }
        if (loaded && ready) player.playVideo(); else loadTrack(cur);
    }
    function step(dir, force) {
        if (!queue.length) return;
        let n = cur + dir;
        if (n >= queue.length || n < 0) {
            if (loop === "off" && !force && dir > 0) { stopAtEnd(); return; }
            n = (n + queue.length) % queue.length;
        }
        loadTrack(n);
    }
    function trackEnded() {
        if (loop === "one") { player.seekTo(0, true); player.playVideo(); return; }
        step(1, false);
    }
    function stopAtEnd() {
        try { player.stopVideo(); } catch { /* ignore */ }
        loaded = false; wantPlay = false; cur = 0; setPlaying(false); save(); render();
    }
    function setPlaying(v) {
        playing = v;
        deck.classList.toggle("playing", v);
        document.body.classList.toggle("music-playing", v);
        $("#mpPlayIcon").setAttribute("d", v ? "M7 5h3.6v14H7zM13.4 5H17v14h-3.6z" : "M8 5.5v13l11-6.5z");
        $("#mpNow").textContent = nowText();
    }
    const nowText = () => queue[cur] ? (queue[cur].title || `Track ${cur + 1}`) : "Paste a YouTube link to drop the needle";

    /* ---------- Queue ---------- */
    const ID_RE = /(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^\s]*?&)?v=|embed\/|shorts\/|live\/|v\/)|music\.youtube\.com\/watch\?(?:[^\s]*?&)?v=)([\w-]{11})/g;
    function addLinks() {
        const box = $("#youtubeurl"), raw = box.value;
        const ids = [...raw.matchAll(ID_RE)].map((m) => m[1]);
        if (!ids.length) return say("Enter at least one valid YouTube link.");
        const wasEmpty = !queue.length; let added = 0, dupes = 0;
        ids.forEach((id) => {
            if (queue.some((t) => t.id === id)) { dupes++; return; }
            const item = { id, title: "" }; queue.push(item); added++; fetchTitle(item);
        });
        box.value = ""; save(); render();
        if (added) say(`Added ${added} track${added > 1 ? "s" : ""}${dupes ? ` (${dupes} already in the list)` : ""}.`);
        else say("Those tracks are already in the list.");
        if (added && (wasEmpty || !playing && !loaded)) { cur = wasEmpty ? 0 : cur; loadTrack(wasEmpty ? 0 : queue.length - added); }
    }
    function fetchTitle(item) {
        fetch("https://www.youtube.com/oembed?format=json&url=" + encodeURIComponent("https://www.youtube.com/watch?v=" + item.id))
            .then((r) => (r.ok ? r.json() : null))
            .then((d) => { if (d && d.title && !item.title) { item.title = d.title; save(); render(); } })
            .catch(() => { /* title will be filled in when it plays */ });
    }
    function removeAt(i) {
        const wasCur = i === cur;
        queue.splice(i, 1);
        if (!queue.length) { try { player && player.stopVideo(); } catch { /* ignore */ } loaded = false; wantPlay = false; cur = 0; setPlaying(false); }
        else if (i < cur) cur--;
        else if (wasCur) { cur = Math.min(cur, queue.length - 1); if (playing || wantPlay) { save(); render(); loadTrack(cur); return; } loaded = false; }
        save(); render();
    }
    function clearAll() {
        if (!queue.length) return;
        queue = []; cur = 0; loaded = false; wantPlay = false;
        try { player && player.stopVideo(); } catch { /* ignore */ }
        setPlaying(false); save(); render();
    }

    function render() {
        listEl.replaceChildren();
        $("#mpCount").textContent = queue.length ? `Playlist · ${queue.length} track${queue.length > 1 ? "s" : ""}` : "Playlist";
        $("#mpNow").textContent = nowText();
        if (!queue.length) {
            const li = document.createElement("li"); li.className = "mp-empty"; li.textContent = "No tracks yet. Add a few links above.";
            listEl.append(li); return;
        }
        queue.forEach((t, i) => {
            const li = document.createElement("li");
            li.className = "mp-item" + (i === cur ? " cur" : "") + (t.bad ? " bad" : "");
            const idx = document.createElement("span"); idx.className = "mp-idx"; idx.textContent = i + 1;
            const eq = document.createElement("span"); eq.className = "mp-eq"; eq.innerHTML = "<i></i><i></i><i></i>";
            const name = document.createElement("span"); name.className = "mp-name"; name.textContent = t.title || `Track ${i + 1}`; name.title = name.textContent;
            const del = document.createElement("button"); del.type = "button"; del.className = "mp-del"; del.textContent = "×"; del.setAttribute("aria-label", "Remove track");
            del.onclick = (e) => { e.stopPropagation(); removeAt(i); };
            li.onclick = () => { errorStreak = 0; if (queue[i]) queue[i].bad = false; loadTrack(i); };
            li.append(idx, eq, name, del); listEl.append(li);
        });
    }
    function renderLoop() {
        const b = $("#mpLoop");
        b.classList.toggle("on", loop !== "off"); b.classList.toggle("one", loop === "one");
        const label = { off: "Loop: off", all: "Loop playlist", one: "Loop this track" }[loop];
        b.title = label; b.setAttribute("aria-label", label);
    }

    /* ---------- Wiring ---------- */
    $("#musiclaunch").onclick = () => panel.classList.toggle("hidden");
    $("#musicclose").onclick = () => panel.classList.add("hidden");
    $("#deckPlay").onclick = togglePlay;
    $("#mpPlay").onclick = togglePlay;
    $("#mpPrev").onclick = () => { errorStreak = 0; if (playing && player.getCurrentTime && player.getCurrentTime() > 4) player.seekTo(0, true); else step(-1, true); };
    $("#mpNext").onclick = () => { errorStreak = 0; step(1, true); };
    $("#mpLoop").onclick = () => { loop = { off: "all", all: "one", one: "off" }[loop]; save(); renderLoop(); };
    $("#playmusic").onclick = addLinks;
    $("#mpClear").onclick = clearAll;
    $("#youtubeurl").addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); addLinks(); } });

    render(); renderLoop();
})();
