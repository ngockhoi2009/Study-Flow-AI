//----------- Pomodoro timer: study + break repeat automatically and survive a page reload -----------
(function () {
    const KEY = "sf-timer";
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch {}
    const T = Object.assign({ study: 25, brk: 5, phase: "study", running: false, left: 25 * 60000, end: 0 }, saved);
    const dur = (p) => (p === "study" ? T.study : T.brk) * 60000;
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify(T)); } catch {} };
    const fmt = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0"); };
    if (T.running) { if (T.end > Date.now()) T.left = T.end - Date.now(); else { T.running = false; T.left = dur(T.phase); } }

    function render() {
        const idle = !T.running && T.phase === "study" && T.left === dur("study");
        $("#tlabel").textContent = idle ? "Pomodoro" : fmt(T.left) + (T.phase === "study" ? " · Study" : " · Break");
        $("#tdisp").textContent = fmt(T.left);
        $("#tphase").textContent = T.phase === "study" ? "Study session" : "Break time";
        $("#tstart").textContent = T.running ? "Pause" : idle ? "Start" : "Resume";
        $("#timerbtn").classList.toggle("run", T.running);
        $("#timerwrap").dataset.phase = T.phase;
        document.title = T.running ? `${fmt(T.left)} · StudyFlow AI` : "StudyFlow AI";
    }
    function chime() { [880, 1108.73, 1318.51].forEach((f, i) => setTimeout(() => { try { note(f, 1.2); } catch {} }, i * 220)); }
    function tick() {
        if (!T.running) return;
        let left = T.end - Date.now();
        if (left <= 0) {
            chime();
            T.phase = T.phase === "study" ? "break" : "study";
            left = dur(T.phase);
            T.end = Date.now() + left;
            const m = T.phase === "break" ? "Study session complete. Take a short break!" : "Break complete. Ready for another study session?";
            say(m); toast(m);
            save();
        }
        T.left = left;
        render();
    }
    setInterval(tick, 500);

    const clamp = (v, a, b, d) => Math.min(b, Math.max(a, parseInt(v) || d));
    function setTimes(s, b) {
        T.study = clamp(s, 1, 180, 25); T.brk = clamp(b, 1, 60, 5);
        $("#tstudy").value = T.study; $("#tbreak").value = T.brk;
        if (!T.running) { T.phase = "study"; T.left = dur("study"); }
        save(); render();
    }
    $("#tstudy").value = T.study; $("#tbreak").value = T.brk;
    $("#timerbtn").onclick = () => $("#timerpop").classList.toggle("hidden");
    $("#tclose").onclick = () => $("#timerpop").classList.add("hidden");
    document.querySelectorAll("#timerpop .presets button").forEach((b) => (b.onclick = () => setTimes(b.dataset.s, b.dataset.b)));
    $("#tstudy").onchange = $("#tbreak").onchange = () => setTimes($("#tstudy").value, $("#tbreak").value);
    $("#tstart").onclick = () => {
        audio(); // unlock audio so the bell can ring when time is up
        if (T.running) { T.left = T.end - Date.now(); T.running = false; }
        else { T.end = Date.now() + T.left; T.running = true; }
        save(); render();
    };
    $("#treset").onclick = () => { T.running = false; T.phase = "study"; T.left = dur("study"); save(); render(); };
    render();
})();
