const fs = require("fs");
const path = require("path");
const { PDFParse } = require("pdf-parse");
const { GoogleGenAI } = require("@google/genai");

const MAX_CHARS = 60000;

function fail(status, message) {
    const e = new Error(message);
    e.status = status;
    return e;
}

//-----------Read file PDF-----------
async function readpdf(filepath) {
    const buffer = fs.readFileSync(filepath);
    const parser = new PDFParse({ data: buffer });
    try {
        const result = await parser.getText();
        return result.text;
    } finally {
        await parser.destroy();
    }
}

//----------- Read Word / Excel / txt (bold text is kept as **word**) -----------
function need(name) {
    try { return require(name); } catch { throw fail(500, `Missing dependency "${name}". Run: npm install`); }
}
function htmlToText(html) {
    return html
        .replace(/<\/?(strong|b)>/gi, "**")
        .replace(/<\/(p|h[1-6]|li|tr|div)>/gi, "\n")
        .replace(/<\/t[dh]>/gi, "\t")
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<[^>]+>/g, "")
        .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&")
        .replace(/\*\*(\s+)\*\*/g, "$1").replace(/\*\*\*\*/g, "")
        .replace(/\n{3,}/g, "\n\n").trim();
}
async function readXlsx(filepath) {
    const ExcelJS = need("exceljs");
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(filepath);
    const out = [];
    wb.eachSheet((ws) => {
        out.push("## Sheet: " + ws.name);
        ws.eachRow((row) => {
            const cells = [];
            row.eachCell({ includeEmpty: false }, (c) => {
                let v = c.value;
                if (v instanceof Date) v = v.toISOString().slice(0, 10);
                else if (v && typeof v === "object") {
                    v = v.richText ? v.richText.map((r) => (r.font && r.font.bold ? `**${r.text}**` : r.text)).join("") : (v.text ?? v.result ?? "");
                    if (typeof v === "object") v = "";
                }
                v = String(v ?? "").trim();
                if (v) cells.push(c.font && c.font.bold && !v.includes("**") ? `**${v}**` : v);
            });
            if (cells.length) out.push(cells.join(" | "));
        });
    });
    return out.join("\n");
}

async function readPptx(filepath) {
    const AdmZip = need("adm-zip");
    const zip = new AdmZip(filepath);
    const entries = zip.getEntries()
        .filter((entry) => /^ppt\/slides\/slide\d+\.xml$/.test(entry.entryName))
        .sort((a, b) => Number(a.entryName.match(/slide(\d+)/)[1]) - Number(b.entryName.match(/slide(\d+)/)[1]));
    const decode = (value) => value
        .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"').replace(/&apos;/g, "'");
    const slides = entries.map((entry, index) => {
        const xml = entry.getData().toString("utf8");
        const parts = [...xml.matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)].map((m) => decode(m[1]));
        return parts.length ? `Slide ${index + 1}\n${parts.join(" ")}` : "";
    }).filter(Boolean);
    if (!slides.length) throw fail(400, "No readable text was found in this PowerPoint file.");
    return slides.join("\n\n");
}

async function readDoc(filepath, name) {
    const ext = path.extname(name || filepath).toLowerCase();
    if (ext === ".pdf") return readpdf(filepath);
    if (ext === ".docx") return htmlToText((await need("mammoth").convertToHtml({ path: filepath })).value);
    if (ext === ".xlsx") return readXlsx(filepath);
    if (ext === ".pptx") return readPptx(filepath);
    if (ext === ".txt" || ext === ".md") return fs.readFileSync(filepath, "utf8");
    throw fail(400, "Unsupported file format (" + ext + "). Use PDF, DOCX, XLSX, PPTX, or TXT.");
}

//----------- Call the AI provider/model the user chose; never substitute a model -----------
// Extract a readable error message from the provider response (JSON or string)
function providerMessage(err) {
    const raw = String((err && err.message) || err || "");
    try {
        const j = JSON.parse(raw);
        return String((j.error && (j.error.message || j.error)) || j.message || raw);
    } catch { return raw; }
}
function httpError(status, msg, provider) {
    const m = String(msg || "");
    if (status === 401 || status === 403 || /API key|API_KEY|PERMISSION_DENIED|unauthorized|invalid x-api-key|Incorrect API key/i.test(m))
        return fail(401, `The ${provider} API key is invalid or does not have permission to use this model. (${m.slice(0, 160)})`);
    if (status === 429 || /quota|RESOURCE_EXHAUSTED|rate limit/i.test(m))
        return fail(429, `The ${provider} rate limit or quota was reached. Please wait and try again. (${m.slice(0, 160)})`);
    if (status === 404 || /model.*(not found|does not exist|not supported)|not found.*model|NOT_FOUND/i.test(m))
        return fail(400, `Model not found or not available for this key. Pick another model in API Settings. (${m.slice(0, 160)})`);
    return fail(502, `${provider} request failed: ${m.slice(0, 300)}`);
}
// Pull a JSON object out of the model answer; tolerates ```json fences, intro text, or extra text
function parseJsonLoose(raw) {
    let t = String(raw || "").trim().replace(/^\uFEFF/, "");
    t = t.replace(/^\s*```(?:json)?/i, "").replace(/```\s*$/, "").trim();
    try { return JSON.parse(t); } catch {}
    const a = t.indexOf("{"), b = t.lastIndexOf("}");
    if (a >= 0 && b > a) { try { return JSON.parse(t.slice(a, b + 1)); } catch {} }
    return null;
}
async function postJson(url, headers, body, provider) {
    let response;
    try {
        response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(180000) });
    } catch (e) {
        if (e && (e.name === "TimeoutError" || e.name === "AbortError")) throw fail(504, `${provider} took too long to respond. Try a smaller document or a faster model.`);
        throw fail(502, `Cannot reach ${provider}: ${(e && e.cause && e.cause.message) || e.message}. Check your internet connection.`);
    }
    const text = await response.text();
    let data = {};
    try { data = JSON.parse(text); } catch { data = { error: { message: text.slice(0, 300) } }; }
    if (!response.ok) throw httpError(response.status, (data.error && (data.error.message || data.error)) || data.message || text, provider);
    return data;
}

// Call the model and return raw text. jsonMode = true asks for JSON; false returns plain text
async function callModel(provider, apiKey, model, prompt, { jsonMode = true, system = "", maxTokens = 8192 } = {}) {
    if (provider === "gemini") {
        const ai = new GoogleGenAI({ apiKey });
        const config = {};
        if (jsonMode) config.responseMimeType = "application/json";
        if (system) config.systemInstruction = system;
        try {
            const response = await ai.models.generateContent({ model, contents: prompt, config });
            return response.text || "";
        } catch (err) {
            throw httpError(Number(err && (err.status || err.code)) || 0, providerMessage(err), "Gemini");
        }
    }
    if (provider === "openai") {
        const messages = [];
        const sys = (jsonMode ? "Follow the user's instructions exactly. Return only a valid JSON object, without Markdown fences or extra commentary." : "") + (system ? " " + system : "");
        if (sys.trim()) messages.push({ role: "system", content: sys.trim() });
        messages.push({ role: "user", content: prompt });
        // No temperature/max_tokens: newer GPT models only accept the defaults and max_completion_tokens
        const body = { model, messages, max_completion_tokens: Math.max(maxTokens, 8000) };
        if (jsonMode) body.response_format = { type: "json_object" };
        const data = await postJson("https://api.openai.com/v1/chat/completions", { Authorization: `Bearer ${apiKey}` }, body, "OpenAI");
        return data.choices?.[0]?.message?.content || "";
    }
    if (provider === "claude") {
        const sys = (jsonMode ? "Follow the user's instructions exactly. Return only a valid JSON object, without Markdown fences or extra commentary." : "") + (system ? " " + system : "");
        const body = { model, max_tokens: maxTokens, messages: [{ role: "user", content: prompt }] };
        if (sys.trim()) body.system = sys.trim();
        const data = await postJson("https://api.anthropic.com/v1/messages", { "x-api-key": apiKey, "anthropic-version": "2023-06-01" }, body, "Claude");
        return (data.content || []).filter((x) => x.type === "text").map((x) => x.text).join("\n");
    }
    throw fail(400, "Choose Gemini, ChatGPT, or Claude in API Settings.");
}

async function askJson(key, model, prompt) {
    const rawCredential = String(key || "");
    const splitAt = rawCredential.indexOf("::");
    const provider = splitAt >= 0 ? rawCredential.slice(0, splitAt).toLowerCase() : "gemini";
    const apiKey = splitAt >= 0 ? rawCredential.slice(splitAt + 2).trim() : rawCredential.trim();
    if (!apiKey) throw fail(400, "API key is missing. Add it in API Settings.");
    if (!model || !String(model).trim()) throw fail(400, "Choose a model in API Settings.");

    const raw = await callModel(provider, apiKey, String(model).trim(), prompt, { jsonMode: true });
    const d = parseJsonLoose(raw);
    if (!d || typeof d !== "object") {
        console.log(`[${provider}] invalid JSON (first 200 chars):`, String(raw).slice(0, 200));
        throw fail(502, `${provider} returned an invalid or truncated JSON answer. Try again, or try a smaller document / another model.`);
    }
    if (d.refused) throw fail(400, d.reason || "This tool is designed for learning materials, not completing assignments.");
    return d;
}

const GUARD = `This tool is for understanding and reviewing study materials only. If the input is an assignment or exercise asking for a complete solution, or is unrelated to learning, do not complete it. Return {"refused":true,"reason":"A brief explanation in English"}.`;

const clip = (v) => (typeof v === "string" ? v : JSON.stringify(v)).slice(0, MAX_CHARS);
const arr = (v) => (Array.isArray(v) ? v : []);

const TYPE_HINT = {
    memory: "knowledge and concepts (history, geography, biology, literature, definitions)",
    science: "Mathematics, physics, or chemistry (formulas, laws, and concepts)",
    vocab: "English vocabulary"
};
const QUIZ_RULE = {
    memory: "Focus on understanding and remembering facts, concepts, and relationships.",
    science: "Include formula-application questions with numerical values; distractors should reflect common mistakes.",
    vocab: "Test word meanings, fill-in-the-blank usage, and synonyms or antonyms."
};
const ESSAY_RULE = {
    memory: "Ask students to explain, compare, and analyze concepts.",
    science: "Ask for problems that require a step-by-step solution.",
    vocab: "Ask students to write short sentences or paragraphs using learned vocabulary."
};

function weakText(weak, ratio) {
    const w = arr(weak).filter((x) => x && x.topic);
    if (!w.length) return "";
    const list = w.map((x) => `"${x.topic}" (${x.wrong} incorrect attempts)`).join(", ");
    return `The student struggles with these topics: ${list}. Dedicate about ${Math.round(ratio * 100)}% of the questions to these topics and use the rest for general review.`;
}


// JSON turns "\frac" into form-feed + "rac" (same for \theta, \beta, \nu, \rho): restore the backslash for formulas
function repairTex(s, opts = {}) {
    let t = String(s == null ? "" : s);
    t = t.replace(/\f/g, "\\f").replace(/\t/g, "\\t").replace(/\x08/g, "\\b").replace(/\r/g, "\\r").replace(/\v/g, "\\v");
    if (!opts.keepNewline) t = t.replace(/\n/g, "\\n");
    if (opts.stripDelims) t = t.replace(/^\s*(\$\$|\$|\\\(|\\\[)\s*/, "").replace(/\s*(\$\$|\$|\\\)|\\\])\s*$/, "");
    return t.trim();
}

//----------- Analyze the document -----------
async function analyze(key, model, text, type, detail = "concise", length = "short") {
    const forced = TYPE_HINT[type]
        ? `The user selected type = "${type}" (${TYPE_HINT[type]}). Use this type.`
        : "Choose the most appropriate type.";
    const p = await askJson(key, model, `
You are a study tutor. ${GUARD}
Analyze the study material and return valid JSON in this structure:
{"type":"memory|science|vocab","subject":"subject","title":"lesson title","summary":"summary",
 "sections":[{"title":"","summary":"","keyPoints":["..."]}],
 "formulas":[{"topic":"","name":"","formula":"","variables":"","example":""}]}
Rules:
- type: memory = knowledge and concepts; science = mathematics, physics, or chemistry; vocab = English vocabulary. ${forced}
- Populate "formulas" only when type is science; otherwise return an empty array.
- Text marked in **bold** in the source is an important keyword.
- Each formula's "topic" must exactly match one section title.
- Write every formula in LaTeX (for example \\frac{a}{b}, x^{2}, \\sqrt{x}, \\Delta v, F = m a) WITHOUT $ or \\( \\) delimiters. Because this is JSON, every backslash must be doubled (write \\\\frac, not \\frac). Put ONE formula per entry and keep text words inside \\text{...}.
- "variables": one short line per symbol, separated by "; ", like "F: force (N); m: mass (kg); a: acceleration (m/s^2)". "example": a short worked example in plain text; wrap any math in $...$ (LaTeX).
- Create up to 12 sections based on the document structure and up to 40 formulas. Write all generated learning content in English.
- Summary detail: ${detail === "medium" ? "Medium: include context, key reasoning, and important supporting details." : "Concise: keep only the essential ideas and remove repetition."}
- Summary length: ${length === "veryshort" ? "Very short: the overall summary should be 1-2 sentences and each section summary should be one sentence." : "Short: the overall summary should be 2-3 sentences and each section summary should be 2-4 concise sentences."}

Study material:
${clip(text)}`);
    const sections = arr(p.sections).map((s) => ({ title: s.title || "Section", summary: s.summary || "", keyPoints: arr(s.keyPoints) }));
    if (!sections.length) throw fail(400, "No usable study content was found in this document.");
    const titles = sections.map((x) => x.title);
    const fixTopic = (t) => titles.find((x) => x.toLowerCase() === String(t || "").toLowerCase()) || titles[0];
    return {
        type: TYPE_HINT[p.type] ? p.type : "memory",
        subject: p.subject || "",
        title: p.title || "Study material",
        summary: p.summary || "",
        sections,
        formulas: arr(p.formulas).map((f) => ({ ...f, topic: fixTopic(f.topic), name: String(f.name || ""), formula: repairTex(f.formula, { stripDelims: true }), variables: repairTex(f.variables, { keepNewline: true }), example: repairTex(f.example, { keepNewline: true }) })),
        flashcards: [],
        source: clip(text)
    };
}

//----------- Several documents: merge into one lesson or split by topic -----------
async function buildPacks(key, model, docs, type, mode, fc, detail = "concise", length = "short") {
    const packs = await buildPacksRaw(key, model, docs, type, mode, detail, length);
    if (fc) {
        for (const pk of packs) {
            try { pk.flashcards = (await makeCards(key, model, { source: pk.source, titles: pk.sections.map((x) => x.title), limit: 40 })).flashcards; }
            catch (e) { if (e.status === 401 || e.status === 429) throw e; } // any other error: keep the lesson, create the cards later
        }
    }
    return packs;
}
async function buildPacksRaw(key, model, docs, type, mode, detail, length) {
    if (docs.length === 1) return [await analyze(key, model, docs[0].text, type, detail, length)];
    let merge = mode === "merge";
    if (mode !== "merge" && mode !== "split") {
        const d = await askJson(key, model, `Do the following documents cover the same topic and follow on from each other (so they should be merged into one lesson)? Return JSON {"related":true or false}. ${GUARD}\n\n` +
            docs.map((x, i) => `[${i + 1}] ${x.name}: ${x.text.slice(0, 1200)}`).join("\n\n"));
        merge = !!d.related;
    }
    if (merge) {
        const each = Math.floor(MAX_CHARS / docs.length);
        return [await analyze(key, model, docs.map((x) => `### ${x.name}\n${x.text.slice(0, each)}`).join("\n\n"), type, detail, length)];
    }
    const packs = [];
    for (const x of docs) packs.push(await analyze(key, model, x.text, type, detail, length));
    return packs;
}

//----------- Code analysis: fix errors + command reference -----------
async function analyzeCode(key, model, code) {
    const d = await askJson(key, model, `
You are a programming tutor. The student provided existing code to learn from. ${GUARD}
If the input asks you to write a new program as an assignment, refuse. Only review and explain the code provided.
Return JSON:
{"language":"","issues":[{"line":"line number or location","problem":"what is wrong","fix":"how to fix it"}],
 "fixedCode":"the complete code after fixing","commands":[{"name":"","explain":"","example":"","role":""}]}
- issues: syntax, logic, and safety problems; use [] if there are none.
- fixedCode: keep the intent and structure of the original code and only fix the errors.
- commands: 5-12 important commands/functions/keywords that appear in the code. "explain": what the command does; "example": a different short example; "role": the role this command plays in the code that was provided.
- Write every explanation in English.

Code:
${String(code).slice(0, 20000)}`);
    return {
        language: d.language || "",
        issues: arr(d.issues),
        fixedCode: d.fixedCode || "",
        commands: arr(d.commands)
    };
}

//----------- Multiple-choice quiz (answers are shuffled on the server) -----------
async function makeQuiz(key, model, { material, type, count, weak }) {
    const n = Math.min(Math.max(parseInt(count) || 5, 3), 15);
    const d = await askJson(key, model, `
Based on the study material, create ${n} multiple-choice questions with four options. Write every question, option, and explanation in English. Return JSON:
{"questions":[{"topic":"","question":"","options":["","","",""],"answer":0,"explanation":""}]}
- "topic" must exactly match one section "title". "answer" is the index (0-3) of the correct option.
- Questions must not repeat each other. ${QUIZ_RULE[type] || ""}
${weakText(weak, 0.6)}

Study material:
${clip(material)}`);
    const qs = arr(d.questions)
        .filter((q) => q && q.question && arr(q.options).length >= 2 && Number.isInteger(q.answer) && q.options[q.answer] != null)
        .map((q) => {
            const correct = q.options[q.answer];
            const options = [...q.options].sort(() => Math.random() - 0.5);
            return { topic: q.topic || "", question: q.question, options, answer: options.indexOf(correct), explanation: q.explanation || "" };
        });
    if (!qs.length) throw fail(502, "Could not generate questions. Please try again.");
    return { questions: qs };
}

//----------- Written-response questions -----------
async function makeEssay(key, model, { material, type, count, weak }) {
    const n = Math.min(Math.max(parseInt(count) || 3, 1), 5);
    const d = await askJson(key, model, `
Based on the study material, create ${n} written-response questions. Write all content in English. Return JSON:
{"questions":[{"topic":"","question":"","keyPoints":["a point a good answer should include"]}]}
- "topic" must exactly match one section "title". ${ESSAY_RULE[type] || ""}
${weakText(weak, 0.7)}

Study material:
${clip(material)}`);
    const qs = arr(d.questions).filter((q) => q && q.question).map((q) => ({ topic: q.topic || "", question: q.question, keyPoints: arr(q.keyPoints) }));
    if (!qs.length) throw fail(502, "Could not generate written questions. Please try again.");
    return { questions: qs };
}

//----------- Grade written responses -----------
async function gradeEssay(key, model, { question, keyPoints, answer, type }) {
    const d = await askJson(key, model, `
Grade this written response (${TYPE_HINT[type] || "study material"}) fairly on a scale of 0 to 10. Write all feedback in English.
Question: ${question}
Points a good answer should include: ${JSON.stringify(arr(keyPoints))}
Student answer: ${String(answer).slice(0, 6000)}
Return JSON: {"score":0,"feedback":"short feedback in English","missing":["points that are missing or wrong"],"modelAnswer":"a short model answer in English"}`);
    return {
        score: Math.min(10, Math.max(0, Number(d.score) || 0)),
        feedback: d.feedback || "",
        missing: arr(d.missing),
        modelAnswer: d.modelAnswer || ""
    };
}

//----------- Vocabulary flashcards: build a word list, then make cards in context -----------
const LEVEL_HINT = {
    hard: "the most challenging terms (rare, academic, easily confused, or polysemous)",
    common: "the most useful and commonly encountered terms for real-world use or exams",
    bold: "terms emphasized in bold in the document (marked like **this**); add other important terms if needed"
};

async function makeWordList(key, model, { source, count, level }) {
    if (!source) throw fail(400, "No document content is available to build a vocabulary list.");
    const n = Math.min(Math.max(parseInt(count) || 20, 5), 60);
    const d = await askJson(key, model, `
You are a vocabulary tutor. ${GUARD}
From the document below, create exactly ${n} vocabulary terms to study, prioritizing ${LEVEL_HINT[level] || LEVEL_HINT.common}. Write notes in English.
Only use words that really appear in the document, with no duplicates, in their original form. Return JSON:
{"words":[{"word":"","note":"part of speech or a very short note"}]}

Document:
${clip(source)}`);
    const seen = new Set();
    const words = arr(d.words)
        .filter((w) => w && w.word)
        .map((w) => ({ word: String(w.word).trim(), note: String(w.note || "").trim() }))
        .filter((w) => w.word && !seen.has(w.word.toLowerCase()) && seen.add(w.word.toLowerCase()))
        .slice(0, n);
    if (!words.length) throw fail(502, "Could not generate a word list. Please try again.");
    return { words };
}

async function makeCards(key, model, { source, words, titles, limit }) {
    if (!source) throw fail(400, "No document content is available to create flashcards.");
    const list = arr(words).map((w) => String((w && w.word) || w).trim()).filter(Boolean).slice(0, 60);
    const max = Math.min(Math.max(parseInt(limit) || 40, 5), 60);
    const ts = arr(titles).filter(Boolean).map(String);
    const task = list.length
        ? `Create flashcards for EXACTLY these words, one card per word: ${JSON.stringify(list)}.`
        : `Choose the most important vocabulary/terms in the document (prefer words in bold, marked **like this**) and create flashcards, up to ${max} cards.`;
    const d = await askJson(key, model, `
You are a vocabulary tutor. ${GUARD}
${task}
Interpret each term IN CONTEXT. Write all cards in English. Return JSON:
{"flashcards":[{"topic":"","front":"","back":"","example":""}]}
- "front": the original word (with IPA pronunciation if it is English). "back": a concise English definition in context, including part of speech. "example": one example sentence taken or adapted from the document itself.
- "topic": ${ts.length ? "must exactly match one of: " + JSON.stringify(ts) : "use an empty string"}.

Document:
${clip(source)}`);
    const cards = arr(d.flashcards).filter((c) => c && c.front && c.back).map((c) => ({
        topic: ts.find((x) => x.toLowerCase() === String(c.topic || "").toLowerCase()) || ts[0] || "",
        front: String(c.front), back: String(c.back), example: String(c.example || "")
    }));
    if (!cards.length) throw fail(502, "Could not create flashcards. Please try again.");
    return { flashcards: cards };
}


async function chatWithTutor(key, model, { message, context, history }) {
    const cleanHistory = arr(history).slice(-8).map((m) => ({
        role: m.role === "assistant" ? "AI tutor" : "Student",
        content: String(m.content || "").slice(0, 1800)
    }));
    const d = await askJson(key, model, `
You are StudyFlow AI, a friendly and accurate study tutor. Answer in clear English.
Help the student understand the uploaded study material, clarify concepts, suggest revision strategies, and explain terms.
Prioritize the supplied study material. If the question is unrelated to studying, politely redirect the student to learning.
Do not invent facts that are absent from the material; clearly distinguish general explanation from source content.
Return JSON: {"reply":"your response in Markdown"}.
Recent conversation:
${JSON.stringify(cleanHistory)}
Study material:
${clip(context || "No document has been uploaded yet.")}
Student message:
${String(message || "").slice(0, 3000)}`);
    return { reply: String(d.reply || "I couldn't generate a response. Please try again.") };
}

module.exports = { callModel, readDoc, buildPacks, analyzeCode, makeQuiz, makeEssay, gradeEssay, makeWordList, makeCards, chatWithTutor };
