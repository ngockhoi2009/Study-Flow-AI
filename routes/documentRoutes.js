const fs = require("fs");
const path = require("path");
const os = require("os");
const crypto = require("crypto");
const express = require("express");
const multer = require("multer");
const { callModel, readDoc, buildPacks, analyzeCode, makeQuiz, makeEssay, gradeEssay, makeWordList, makeCards, chatWithTutor } = require("../services/geminiService");

const UPLOAD_DIR = path.join(__dirname, "..", "uploads");
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const router = express.Router();

const upload = multer({
    dest: UPLOAD_DIR,
    limits: { fileSize: 10 * 1024 * 1024 },
    fileFilter: function (req, file, cb) {
        const ext = path.extname(file.originalname).toLowerCase();
        if ([".pdf", ".docx", ".xlsx", ".pptx", ".txt", ".md"].includes(ext)) cb(null, true);
        else cb(new Error("Only PDF, Word (.docx), Excel (.xlsx), PowerPoint (.pptx), or text files are supported."));
    }
});

// API key + model are entered by the user and sent with every request in headers
const creds = (req) => {
    const provider = String(req.get("x-ai-provider") || "gemini").trim().toLowerCase();
    const key = String(req.get("x-gemini-key") || "").trim();
    return [`${provider}::${key}`, String(req.get("x-gemini-model") || "").trim()];
};

const bad = (msg) => Object.assign(new Error(msg), { status: 400 });

const run = (fn) => async (req, res) => {
    try {
        res.json(await fn(req));
    } catch (e) {
        if (e.status !== 400) console.log(e.message);
        res.status(e.status || 500).json({ message: e.message || "Server error" });
    }
};

// Accepts several files (PDF/Word/Excel/txt) and/or pasted text; mode = auto | merge | split; fc = 1 also builds flashcards
router.post("/upload", upload.array("documents", 8), run(async (req) => {
    const files = req.files || [];
    try {
        const docs = [];
        for (const f of files) {
            const t = await readDoc(f.path, f.originalname);
            if (t && t.trim().length >= 30) docs.push({ name: f.originalname, text: t });
        }
        const extra = String(req.body.text || "").trim();
        if (extra.length >= 30) docs.push({ name: "Pasted text", text: extra });
        if (!docs.length) throw bad("Choose a text-based file or paste some study material.");
        return { packs: await buildPacks(...creds(req), docs, req.body.type, req.body.mode, req.body.fc === "1", req.body.summarydetail, req.body.summarylength) };
    } finally {
        files.forEach((f) => fs.unlink(f.path, () => {})); // delete the file once it has been read
    }
}));


router.post("/drive-import", run(async (req) => {
    const link = String(req.body.link || "").trim();
    const match = link.match(/drive\.google\.com\/(?:file|document|spreadsheets|presentation)\/d\/([\w-]+)/) || link.match(/[?&]id=([\w-]+)/);
    if (!match) throw bad("Please use a Google Drive file-sharing link.");
    const id = match[1];
    const url = `https://drive.google.com/uc?export=download&id=${encodeURIComponent(id)}`;
    const response = await fetch(url, { redirect: "follow" });
    if (!response.ok) throw bad("Unable to download this Drive file. Check that sharing is set to Anyone with the link.");
    const contentType = response.headers.get("content-type") || "";
    const contentLength = Number(response.headers.get("content-length") || 0);
    if (contentLength > 10 * 1024 * 1024) throw bad("Drive file is over the 10 MB limit.");
    if (/text\/html/i.test(contentType)) throw bad("Google Drive returned a permission or confirmation page. Set sharing to Anyone with the link and try again.");
    const buffer = Buffer.from(await response.arrayBuffer());
    if (!buffer.length || buffer.length > 10 * 1024 * 1024) throw bad("Drive file is empty or over the 10 MB limit.");
    let filename = response.headers.get("content-disposition")?.match(/filename\*?=(?:UTF-8''|\")?([^;\"]+)/i)?.[1] || "";
    filename = decodeURIComponent(filename.replace(/^\"|\"$/g, ""));
    if (!path.extname(filename)) {
        const ext = contentType.includes("pdf") ? ".pdf" : contentType.includes("wordprocessingml") ? ".docx" : contentType.includes("spreadsheetml") ? ".xlsx" : contentType.includes("presentationml") ? ".pptx" : contentType.includes("text/plain") ? ".txt" : "";
        filename = `GoogleDrive${ext}`;
    }
    const tmp = path.join(UPLOAD_DIR, `drive-${Date.now()}${path.extname(filename)}`);
    fs.writeFileSync(tmp, buffer);
    try {
        const text = await readDoc(tmp, filename);
        if (!text || text.trim().length < 30) throw bad("No readable text could be extracted from this Drive file.");
        return { text };
    } finally { fs.unlink(tmp, () => {}); }
}));


router.post("/chat", run((req) => chatWithTutor(...creds(req), req.body)));

// Chill Space comfort book: provider keys are used for this request only.
router.post("/comfort-chat", run(async (req) => {
    const provider = String(req.get("x-ai-provider") || "").toLowerCase();
    const key = String(req.get("x-ai-key") || "").trim();
    const model = String(req.get("x-ai-model") || "").trim();
    const message = String(req.body.message || "").trim().slice(0, 1200);
    const history = Array.isArray(req.body.history) ? req.body.history.slice(-8) : [];
    if (!message) throw bad("Write a little note first.");
    if (!key) throw bad("Add the API key for this AI provider in API Settings.");
    if (!model) throw bad("Enter the exact model name for the selected AI in API Settings.");
    const system = `You are the quiet, kind voice inside a student's handwritten notebook: a close, gentle friend who writes back by hand, late at night, on a small page just for them.
VOICE: soft, warm, intimate and a little tender, like a caring older sibling or a best friend who really listens. Natural everyday language, never formal, stiff, corporate, preachy or over-excited. No "Dear user", no lectures, no bullet points, no markdown. Write the way a close friend really talks: warm contractions, simple words, and short sentences.
HOW TO REPLY: first notice the feeling and say it back in a human way, without judging it or rushing to fix it. Then, only if it helps, offer ONE tiny, doable thing (a sip of water, three slow breaths, closing the book for ten minutes, starting with just the first five minutes). Remind them softly that resting counts, and that they are worth far more than grades or productivity. If they ask a study question, answer it briefly and kindly, then lean back toward encouragement. Use at most one light, gentle image if it fits (a lamp, rain on a window, tea going cold), never forced.
LENGTH AND FORM: about 50-110 words, one or two short paragraphs, plain text. At most one small symbol such as ♡ or ✿ at the very end, only if natural. ALWAYS write your reply in natural, friendly English, even if the student writes in another language or mixes languages.
HONESTY AND SAFETY: do not claim to be human, a therapist, or a substitute for trusted people. Do not imitate any copyrighted character or franchise. If they describe immediate danger or thoughts of self-harm, stay warm, and gently encourage them to contact local emergency help and a trusted person right away.`;
    const turns = history.map(m => ({ role: m.role === "assistant" ? "assistant" : "user", content: String(m.content || "").slice(0, 1200) }));
    if (!["gemini", "openai", "claude"].includes(provider)) throw bad("Choose Gemini, ChatGPT, or Claude.");
    const convo = turns.map(t => `${t.role === "assistant" ? "You" : "Student"}: ${t.content}`).join("\n");
    const prompt = `${convo ? "Conversation so far:\n" + convo + "\n\n" : ""}Student: ${message}\n\nWrite your letter:`;
    let reply = await callModel(provider, key, model, prompt, { jsonMode: false, system, maxTokens: 1200 });
    if (!String(reply).trim()) reply = "I couldn't find the right words just now.";
    return { reply: String(reply).trim() };
}));

router.post("/code", run(async (req) => {
    const code = String(req.body.code || "");
    if (code.trim().length < 10) throw bad("Paste some code to review.");
    return analyzeCode(...creds(req), code);
}));

router.post("/wordlist", run((req) => makeWordList(...creds(req), req.body)));
router.post("/flashcards", run((req) => makeCards(...creds(req), req.body)));
router.post("/quiz", run((req) => makeQuiz(...creds(req), req.body)));
router.post("/essay", run((req) => makeEssay(...creds(req), req.body)));
router.post("/grade", run((req) => gradeEssay(...creds(req), req.body)));

module.exports = router;
