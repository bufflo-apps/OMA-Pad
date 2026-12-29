"use strict";
/* OMA-Pad frontend. Pure helpers first (also unit-tested with node),
   then the DOM app. No file is opened automatically: only files the
   user picks, drops, or passes via "Open With" (argv). */

const THEMES = ["black", "dark-green", "navy", "dark-gray", "caramel",
  "light-gray", "slate", "beige-pink", "lavender", "clean-white"];
const ENCODINGS = ["UTF-8", "UTF-8 BOM", "UTF-16 LE", "UTF-16 BE", "EUC-KR", "Latin-1"];
const EOLS = ["LF", "CRLF", "CR"];
const HIGHLIGHT_CAP = 300000; // chars; above this, plain text (still editable)

function escapeHtml(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/* Same extension table as omapad-core::language_for_path. */
function languageForPath(path) {
  const name = String(path || "").split("/").pop().toLowerCase();
  if (["dockerfile", "makefile", "cmakelists.txt", ".gitignore", ".env"].includes(name)) {
    return "Shell";
  }
  const ext = name.includes(".") ? name.split(".").pop() : "";
  const map = {
    rs: "Rust", py: "Python", pyw: "Python", js: "JavaScript", mjs: "JavaScript",
    cjs: "JavaScript", jsx: "JavaScript", ts: "TypeScript", tsx: "TypeScript",
    mts: "TypeScript", json: "JSON", jsonc: "JSON", html: "HTML", htm: "HTML",
    xml: "HTML", svg: "HTML", css: "CSS", scss: "CSS", sh: "Shell", bash: "Shell",
    zsh: "Shell", md: "Markdown", markdown: "Markdown", toml: "TOML",
    yaml: "YAML", yml: "YAML", ini: "INI", cfg: "INI", conf: "INI", desktop: "INI",
    c: "C", h: "C", cpp: "C++", cc: "C++", cxx: "C++", hpp: "C++", go: "Go",
    java: "Java", sql: "SQL", php: "PHP", rb: "Ruby", pl: "Perl", pm: "Perl",
    lua: "Lua", kt: "Kotlin", kts: "Kotlin", swift: "Swift", cs: "C#", vb: "Visual Basic",
    ps1: "PowerShell", r: "R", dart: "Dart", scala: "Scala", hs: "Haskell",
    ex: "Elixir", exs: "Elixir", erl: "Erlang", clj: "Clojure", vue: "HTML",
    svelte: "HTML", less: "CSS", sass: "CSS",
  };
  return map[ext] || "Plain Text";
}

const KW = {
  Rust: "as async await break const continue crate dyn else enum extern false fn for if impl in let loop match mod move mut pub ref return self Self static struct super trait true type unsafe use where while",
  Python: "and as assert async await break class continue def del elif else except False finally for from global if import in is lambda None nonlocal not or pass raise return True try while with yield print",
  JavaScript: "async await break case catch class const continue debugger default delete do else export extends false finally for function if import in instanceof let new null return static super switch this throw true try typeof undefined var void while yield of",
  TypeScript: "async await break case catch class const continue default delete do else enum export extends false finally for function if implements import in instanceof interface let namespace new null private protected public readonly return static super switch this throw true try type typeof undefined var void while yield of as any string number boolean",
  Go: "break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var true false nil",
  Java: "abstract boolean break byte case catch char class const continue default do double else enum extends final finally float for if implements import instanceof int interface long native new package private protected public return short static strictfp super switch synchronized this throw throws transient try void volatile while true false null var record",
  C: "auto break case char const continue default do double else enum extern float for goto if inline int long register restrict return short signed sizeof static struct switch typedef union unsigned void volatile while true false NULL",
  "C++": "alignas auto bool break case catch char class concept const constexpr continue co_await co_return co_yield default delete do double else enum explicit export extern false float for friend goto if inline int long mutable namespace new noexcept nullptr operator private protected public register requires return short signed sizeof static struct switch template this throw true try typedef typeid typename union unsigned using virtual void volatile while override final",
  Shell: "case do done elif else esac fi for function if in select then until while echo export local return set shift source test",
  PHP: "echo function return if else elseif while for foreach as class public private protected static new try catch throw namespace use true false null",
  Ruby: "def end class module if elsif else unless while until for do begin rescue ensure return yield self nil true false require puts attr_accessor",
  Perl: "my our sub if elsif else unless while for foreach return use print scalar push pop split join",
  Lua: "and break do else elseif end false for function goto if in local nil not or repeat return then true until while print",
  Kotlin: "fun val var class object interface if else when for while return break continue import package null true false data sealed companion init this super",
  Swift: "func let var class struct enum protocol extension if else guard switch case default for while return import nil true false self super init deinit throws try catch",
  "C#": "using namespace class interface struct enum public private protected internal static void int string bool var new return if else for foreach while switch case break continue try catch finally async await null true false this base",
  "Visual Basic": "Dim As Sub Function End If Then Else ElseIf For Next While Return Public Private Class Module Imports True False Nothing",
  PowerShell: "function param if elseif else foreach while return Write-Host Get-ChildItem Set-Location",
  R: "function if else for while repeat return TRUE FALSE NULL NA library",
  Dart: "void main class extends implements if else for while return import final const var int double String bool null true false async await Future",
  Scala: "def val var class object trait extends with if else for while return import package null true false match case",
  Haskell: "module where import data type newtype class instance let in if then else case of do return",
  Elixir: "defmodule def defp do end if else case cond when alias import require use true false nil",
  Erlang: "module export fun case of if receive after begin end try catch",
  Clojure: "defn def let if do loop recur fn ns require true false nil",
  SQL: "select from where insert into values update set delete create table drop alter index join left right inner outer on group by order having limit offset as and or not null primary key foreign references distinct union all case when then else end",
};
const LANG_CFG = {
  Rust: { line: ["//"], block: true, strings: "\"" },
  Python: { line: ["#"], block: false, strings: "\"'", triple: true },
  JavaScript: { line: ["//"], block: true, strings: "\"'`" },
  TypeScript: { line: ["//"], block: true, strings: "\"'`" },
  Go: { line: ["//"], block: true, strings: "\"`" },
  Java: { line: ["//"], block: true, strings: "\"'" },
  C: { line: ["//"], block: true, strings: "\"'" },
  "C++": { line: ["//"], block: true, strings: "\"'" },
  Shell: { line: ["#"], block: false, strings: "\"'", shellVar: true },
  SQL: { line: ["--"], block: true, strings: "'" },
  CSS: { line: [], block: true, strings: "\"'" },
};

function span(cls, text) {
  return '<span class="tok-' + cls + '">' + escapeHtml(text) + "</span>";
}

function highlightGeneric(text, lang) {
  const cfg = LANG_CFG[lang] || { line: [], block: false, strings: "\"'" };
  const kw = new Set((KW[lang] || "").split(" ").filter(Boolean));
  const parts = [];
  if (cfg.block) parts.push("(?<block>\\/\\*[\\s\\S]*?\\*\\/)");
  for (const p of cfg.line) {
    parts.push("(?<line>" + p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "[^\\n]*)");
  }
  if (cfg.triple) {
    parts.push("(?<triple>\"\"\"[\\s\\S]*?\"\"\"|'''[\\s\\S]*?''')");
  }
  for (const q of cfg.strings) {
    if (q === "`") parts.push("(?<str>`(?:\\\\.|[^`\\\\])*`)");
    else parts.push("(?<str>" + q + "(?:\\\\.|[^" + q + "\\\\\\n])*" + q + ")");
  }
  if (cfg.shellVar) parts.push("(?<var>\\$\\{[^}]*\\}|\\$[A-Za-z_][\\w]*|\\$[0-9@#?])");
  parts.push("(?<num>\\b0[xX][0-9a-fA-F_]+\\b|\\b\\d[\\d_]*(?:\\.\\d+)?(?:[eE][+-]?\\d+)?\\b)");
  parts.push("(?<ident>[A-Za-z_$][\\w$]*)");
  const re = new RegExp(parts.join("|"), "g");
  let out = "", last = 0, m;
  while ((m = re.exec(text)) !== null) {
    out += escapeHtml(text.slice(last, m.index));
    const g = m.groups || {};
    const tok = m[0];
    if (g.block || g.line) out += span("com", tok);
    else if (g.triple || g.str) out += span("str", tok);
    else if (g.var) out += span("attr", tok);
    else if (g.num) out += span("num", tok);
    else if (g.ident) {
      const isKw = kw.has(tok) || (lang === "SQL" && kw.has(tok.toLowerCase()));
      if (isKw) out += span("kw", tok);
      else if (/^[A-Z]/.test(tok)) out += span("type", tok);
      else if (/^\s*\(/.test(text.slice(m.index + tok.length))) out += span("fn", tok);
      else if (lang === "CSS" && /^\s*:/.test(text.slice(m.index + tok.length))) out += span("attr", tok);
      else out += escapeHtml(tok);
    } else out += escapeHtml(tok);
    last = m.index + tok.length;
    if (tok.length === 0) re.lastIndex++;
  }
  out += escapeHtml(text.slice(last));
  return out;
}

function highlightJson(text) {
  const re = /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|-?\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b/g;
  let out = "", last = 0, m;
  while ((m = re.exec(text)) !== null) {
    out += escapeHtml(text.slice(last, m.index));
    if (m[1] !== undefined) {
      out += span(m[2] ? "attr" : "str", m[1]) + escapeHtml(m[2] || "");
    } else if (m[3] !== undefined) out += span("kw", m[3]);
    else out += span("num", m[0]);
    last = m.index + m[0].length;
  }
  return out + escapeHtml(text.slice(last));
}

function highlightHtml(text) {
  const re = /<!--[\s\S]*?-->|<!DOCTYPE[^>]*>|<\/?[A-Za-z][\w-]*|\/?>|[\w-]+(?=\s*=)|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/gi;
  let out = "", last = 0, m;
  while ((m = re.exec(text)) !== null) {
    out += escapeHtml(text.slice(last, m.index));
    const tok = m[0];
    if (tok.startsWith("<!--")) out += span("com", tok);
    else if (tok.startsWith("<") || tok === ">" || tok === "/>") out += span("tag", tok);
    else if (tok.startsWith("\"") || tok.startsWith("'")) out += span("str", tok);
    else out += span("attr", tok);
    last = m.index + tok.length;
  }
  return out + escapeHtml(text.slice(last));
}

function highlightKeyValue(text) {
  // TOML / YAML / INI: comments, [sections], keys, strings, numbers, bools.
  return text.split("\n").map((line) => {
    const commentAt = (() => {
      let inStr = null;
      for (let i = 0; i < line.length; i++) {
        const c = line[i];
        if (inStr) { if (c === inStr) inStr = null; }
        else if (c === "\"" || c === "'") inStr = c;
        else if (c === "#" || (c === ";" && line.trimStart().startsWith(";"))) return i;
      }
      return -1;
    })();
    const body = commentAt >= 0 ? line.slice(0, commentAt) : line;
    const comment = commentAt >= 0 ? line.slice(commentAt) : "";
    let html;
    const sec = body.match(/^(\s*)(\[[^\]]*\])(.*)$/);
    const kv = body.match(/^(\s*[- ]?\s*)([\w."'-]+)(\s*[:=]\s*)(.*)$/);
    if (sec) {
      html = escapeHtml(sec[1]) + span("tag", sec[2]) + escapeHtml(sec[3]);
    } else if (kv) {
      html = escapeHtml(kv[1]) + span("attr", kv[2]) + escapeHtml(kv[3]) +
        highlightGeneric(kv[4], "Shell").replace(/tok-fn/g, "tok-str");
    } else {
      html = escapeHtml(body);
    }
    if (comment) html += span("com", comment);
    return html;
  }).join("\n");
}

function highlightMarkdown(text) {
  let inFence = false;
  return text.split("\n").map((line) => {
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      return span("str", line);
    }
    if (inFence) return span("str", line);
    if (/^#{1,6}\s/.test(line)) return span("tag", line);
    if (/^\s*([-*+]|\d+\.)\s/.test(line)) {
      const m = line.match(/^(\s*(?:[-*+]|\d+\.)\s)(.*)$/);
      return span("kw", m[1]) + highlightMarkdownInline(m[2]);
    }
    if (/^\s*>/.test(line)) return span("com", line);
    return highlightMarkdownInline(line);
  }).join("\n");
}

function highlightMarkdownInline(line) {
  let out = "", last = 0, m;
  const re = /`[^`]+`|\*\*[^*]+\*\*|\[[^\]]*\]\([^)]*\)/g;
  while ((m = re.exec(line)) !== null) {
    out += escapeHtml(line.slice(last, m.index));
    const tok = m[0];
    out += span(tok.startsWith("`") ? "str" : tok.startsWith("*") ? "kw" : "attr", tok);
    last = m.index + tok.length;
  }
  return out + escapeHtml(line.slice(last));
}

/* Syntax highlighting to HTML. Plain Text and very large documents
   come back escaped only. */
function highlight(text, lang) {
  if (!text || text.length > HIGHLIGHT_CAP) return escapeHtml(text || "");
  switch (lang) {
    case "Plain Text": return escapeHtml(text);
    case "JSON": return highlightJson(text);
    case "HTML": return highlightHtml(text);
    case "Markdown": return highlightMarkdown(text);
    case "TOML": case "YAML": case "INI": return highlightKeyValue(text);
    default: return highlightGeneric(text, lang);
  }
}

const LINE_COMMENT = {
  Rust: "//", JavaScript: "//", TypeScript: "//", Go: "//", Java: "//",
  C: "//", "C++": "//", CSS: "//", Python: "#", Shell: "#", TOML: "#",
  YAML: "#", INI: "#", SQL: "--", PHP: "//", Ruby: "#", Perl: "#", Lua: "--",
  Kotlin: "//", Swift: "//", "C#": "//", "Visual Basic": "'", PowerShell: "#",
  R: "#", Dart: "//", Scala: "//", Haskell: "--", Elixir: "#", Erlang: "%",
  Clojure: ";", HTML: "<!--", Markdown: "<!--",
};

/* ---- find / replace (pure) ---- */

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/* opts: {caseSensitive, wholeWord, regex}. Throws on bad regex. */
function buildFindRegex(query, opts) {
  if (!query) return null;
  let src = opts && opts.regex ? query : escapeRegExp(query);
  if (opts && opts.wholeWord) src = "\\b(?:" + src + ")\\b";
  return new RegExp(src, "g" + (opts && opts.caseSensitive ? "" : "i"));
}

/* All match ranges [{start,end,text}], capped. Throws on bad regex. */
function findAll(text, query, opts, cap) {
  const re = buildFindRegex(query, opts);
  if (!re) return [];
  const limit = cap || 100000;
  const out = [];
  let m;
  while ((m = re.exec(text)) !== null && out.length < limit) {
    out.push({ start: m.index, end: m.index + m[0].length, text: m[0] });
    if (m[0].length === 0) re.lastIndex++;
  }
  return out;
}

/* Replace every match. In regex mode $1 etc. work like Notepad++;
   otherwise the replacement is literal. Returns {text, count}. */
function replaceAllInText(text, query, replacement, opts) {
  const re = buildFindRegex(query, opts);
  if (!re) return { text, count: 0 };
  const count = findAll(text, query, opts).length;
  const next = (opts && opts.regex)
    ? text.replace(re, replacement)
    : text.replace(re, () => replacement);
  return { text: next, count };
}

/* ---- cursor / line helpers (pure) ---- */

function lineColAt(text, pos) {
  const before = text.slice(0, pos);
  const line = before.split("\n").length;
  const lastNl = before.lastIndexOf("\n");
  return { line, col: pos - lastNl };
}

function offsetOfLine(text, line) {
  if (line <= 1) return 0;
  let seen = 1;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "\n") {
      seen++;
      if (seen === line) return i + 1;
    }
  }
  return text.length;
}

function countWords(text) {
  const words = text.match(/\S+/g);
  return {
    chars: text.length,
    words: words ? words.length : 0,
    lines: text === "" ? 1 : text.split("\n").length,
  };
}

/* Toggle line comments over the selected lines.
   Returns {text, start, end} with an adjusted selection. */
function toggleLineComment(text, selStart, selEnd, prefix) {
  const lineStart = text.lastIndexOf("\n", selStart - 1) + 1;
  let lineEnd = text.indexOf("\n", selEnd);
  if (lineEnd === -1) lineEnd = text.length;
  // A selection ending exactly at a line start does not touch that line.
  if (selEnd > selStart && selEnd === lineStart) lineEnd = selEnd - 1;
  const block = text.slice(lineStart, lineEnd);
  const lines = block.split("\n");
  const nonEmpty = lines.filter((l) => l.trim() !== "");
  const allCommented = nonEmpty.length > 0 &&
    nonEmpty.every((l) => l.trimStart().startsWith(prefix));
  const next = lines.map((l) => {
    if (l.trim() === "") return l;
    if (allCommented) {
      const i = l.indexOf(prefix);
      const after = l.slice(i + prefix.length);
      return l.slice(0, i) + (after.startsWith(" ") ? after.slice(1) : after);
    }
    const indent = l.match(/^\s*/)[0];
    return indent + prefix + " " + l.slice(indent.length);
  }).join("\n");
  const delta = next.length - block.length;
  return {
    text: text.slice(0, lineStart) + next + text.slice(lineEnd),
    start: selStart,
    end: Math.max(selStart, selEnd + delta),
  };
}


/* ---- v3 line / text tools (pure) ---- */
const LANGUAGES = ["Plain Text","Rust","Python","JavaScript","TypeScript","JSON","HTML","CSS","Shell","Markdown","TOML","YAML","INI","C","C++","Go","Java","SQL","PHP","Ruby","Perl","Lua","Kotlin","Swift","C#","Visual Basic","PowerShell","R","Dart","Scala","Haskell","Elixir","Erlang","Clojure"];
function lineRangeAt(text, selStart, selEnd) {
  const start = text.lastIndexOf("\n", Math.max(0, selStart - 1)) + 1;
  let end = text.indexOf("\n", selEnd);
  if (end === -1) end = text.length;
  return { start, end };
}
function duplicateLine(text, selStart, selEnd) {
  const r = lineRangeAt(text, selStart, selEnd);
  const block = text.slice(r.start, r.end);
  const next = text.slice(0, r.end) + "\n" + block + text.slice(r.end);
  return { text: next, start: selStart + block.length + 1, end: selEnd + block.length + 1 };
}
function deleteLine(text, selStart, selEnd) {
  const r = lineRangeAt(text, selStart, selEnd);
  let a = r.start, b = r.end;
  if (b < text.length) b += 1; else if (a > 0) a -= 1;
  const next = text.slice(0, a) + text.slice(b);
  return { text: next, start: Math.min(a, next.length), end: Math.min(a, next.length) };
}
function moveLine(text, selStart, selEnd, dir) {
  const lines = text.split("\n");
  const a = lineColAt(text, selStart).line - 1;
  const b = lineColAt(text, Math.max(selStart, selEnd - (selEnd > selStart ? 1 : 0))).line - 1;
  const block = lines.slice(a, b + 1);
  if (dir < 0 && a === 0) return { text, start: selStart, end: selEnd };
  if (dir > 0 && b >= lines.length - 1) return { text, start: selStart, end: selEnd };
  const rest = lines.slice(0, a).concat(lines.slice(b + 1));
  const at = dir < 0 ? a - 1 : a + 1;
  const nextLines = rest.slice(0, at).concat(block, rest.slice(at));
  const next = nextLines.join("\n");
  const shift = dir < 0 ? -(lines[a - 1].length + 1) : (lines[b + 1].length + 1);
  return { text: next, start: selStart + shift, end: selEnd + shift };
}
function sortLinesText(text, selStart, selEnd) {
  const hasSel = selEnd > selStart && text.slice(selStart, selEnd).includes("\n");
  const r = hasSel ? lineRangeAt(text, selStart, selEnd) : { start: 0, end: text.length };
  const trailing = r.end === text.length && text.endsWith("\n");
  const block = text.slice(r.start, trailing ? r.end - 1 : r.end);
  const sorted = block.split("\n").sort((x, y) => x.localeCompare(y)).join("\n");
  return { text: text.slice(0, r.start) + sorted + (trailing ? "\n" : "") + text.slice(r.end),
           start: r.start, end: r.start + sorted.length };
}
function dedupeLinesText(text) {
  const seen = new Set(); const out = [];
  for (const l of text.split("\n")) { if (!seen.has(l)) { seen.add(l); out.push(l); } }
  return out.join("\n");
}
function extractFunctions(text, lang) {
  const out = [];
  const pats = [
    /^\s*(?:pub\s+)?(?:async\s+)?fn\s+([A-Za-z_][\w]*)/,
    /^\s*(?:async\s+)?def\s+([A-Za-z_][\w]*)/,
    /^\s*(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/,
    /^\s*(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?\(/,
    /^\s*func\s+(?:\([^)]*\)\s*)?([A-Za-z_][\w]*)/,
    /^\s*(?:public|private|protected|static|final|\s)+[\w<>\[\]]+\s+([A-Za-z_][\w]*)\s*\(/,
    /^\s*class\s+([A-Za-z_][\w]*)/,
    /^\s*impl(?:<[^>]*>)?\s+([A-Za-z_][\w]*)/,
    /^\s*(?:sub|function)\s+([A-Za-z_][\w]*)/i,
    /^#{1,6}\s+(.+)$/,
  ];
  text.split("\n").forEach((line, i) => {
    for (const p of pats) { const m = line.match(p); if (m) { out.push({ name: m[1].trim(), line: i + 1 }); break; } }
  });
  return out.slice(0, 2000);
}
function diffLines(aText, bText) {
  const a = aText.split("\n"), b = bText.split("\n");
  if (a.length > 4000 || b.length > 4000) return "Too many lines to compare (max 4000 each).";
  const dp = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out = []; let i = 0, j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { out.push("  " + a[i]); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) out.push("- " + a[i++]);
    else out.push("+ " + b[j++]);
  }
  while (i < a.length) out.push("- " + a[i++]);
  while (j < b.length) out.push("+ " + b[j++]);
  return out.join("\n");
}
function formatJsonText(text) { return JSON.stringify(JSON.parse(text), null, 2) + "\n"; }
function formatXmlText(text) {
  const tokens = text.replace(/>\s*</g, "><").split(/(<[^>]+>)/).filter((x) => x.trim() !== "");
  let depth = 0; const out = [];
  for (const tok of tokens) {
    if (/^<\//.test(tok)) depth = Math.max(0, depth - 1);
    out.push("  ".repeat(depth) + tok.trim());
    if (/^<[A-Za-z][^>]*>$/.test(tok) && !/\/>$/.test(tok) && !/^<(br|hr|img|input|meta|link)\b/i.test(tok)) depth++;
  }
  return out.join("\n") + "\n";
}
function b64EncodeText(s) {
  const bytes = new TextEncoder().encode(s); let bin = "";
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return btoa(bin);
}
function b64DecodeText(s) {
  const bin = atob(s.trim()); const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}
function completionCandidates(text, prefix, lang) {
  if (!prefix || prefix.length < 1) return [];
  const words = new Set();
  for (const m of text.matchAll(/[A-Za-z_$][\w$]{1,}/g)) words.add(m[0]);
  for (const w of (KW[lang] || "").split(" ")) if (w) words.add(w);
  return [...words].filter((w) => w.startsWith(prefix) && w !== prefix).sort().slice(0, 12);
}
function matchingBracket(text, pos) {
  const pairs = { "(": ")", "[": "]", "{": "}", ")": "(", "]": "[", "}": "{" };
  for (const at of [pos - 1, pos]) {
    const c = text[at]; if (!pairs[c]) continue;
    const open = "([{".includes(c); const target = pairs[c]; let depth = 0;
    if (open) { for (let i = at; i < text.length; i++) { if (text[i] === c) depth++; else if (text[i] === target && --depth === 0) return i; } }
    else { for (let i = at; i >= 0; i--) { if (text[i] === c) depth++; else if (text[i] === target && --depth === 0) return i; } }
  }
  return -1;
}
/* Macro steps: {k:"insert",v} {k:"key",v} {k:"cmd",v} applied to a
   plain {text,start,end} state — pure, so playback is testable. */
function applyMacroStep(state, step) {
  let { text, start, end } = state;
  const insert = (v) => { text = text.slice(0, start) + v + text.slice(end); start = end = start + v.length; };
  if (step.k === "insert") insert(step.v);
  else if (step.k === "key") {
    if (step.v === "Backspace") { if (start !== end) insert(""); else if (start > 0) { text = text.slice(0, start - 1) + text.slice(start); start = end = start - 1; } }
    else if (step.v === "Delete") { if (start !== end) insert(""); else text = text.slice(0, start) + text.slice(start + 1); }
    else if (step.v === "Enter") insert("\n");
    else if (step.v === "Tab") insert("\t");
    else if (step.v === "ArrowLeft") start = end = Math.max(0, start - 1);
    else if (step.v === "ArrowRight") start = end = Math.min(text.length, end + 1);
    else if (step.v === "Home") start = end = text.lastIndexOf("\n", start - 1) + 1;
    else if (step.v === "End") { const n = text.indexOf("\n", end); start = end = n === -1 ? text.length : n; }
  } else if (step.k === "cmd") {
    let r = null;
    if (step.v === "duplicateLine") r = duplicateLine(text, start, end);
    else if (step.v === "deleteLine") r = deleteLine(text, start, end);
    else if (step.v === "moveUp") r = moveLine(text, start, end, -1);
    else if (step.v === "moveDown") r = moveLine(text, start, end, 1);
    else if (step.v === "upper") { const s = text.slice(start, end).toUpperCase(); text = text.slice(0, start) + s + text.slice(end); end = start + s.length; }
    else if (step.v === "lower") { const s = text.slice(start, end).toLowerCase(); text = text.slice(0, start) + s + text.slice(end); end = start + s.length; }
    if (r) { text = r.text; start = r.start; end = r.end; }
  }
  return { text, start, end };
}
function applyMacro(state, steps) { for (const s of steps) state = applyMacroStep(state, s); return state; }

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    escapeHtml, languageForPath, highlight, buildFindRegex, findAll,
    replaceAllInText, lineColAt, offsetOfLine, countWords,
    toggleLineComment, LINE_COMMENT, ENCODINGS, EOLS, THEMES, LANGUAGES,
    duplicateLine, deleteLine, moveLine, sortLinesText, dedupeLinesText,
    extractFunctions, diffLines, formatJsonText, formatXmlText,
    b64EncodeText, b64DecodeText, completionCandidates, matchingBracket,
    applyMacro, applyMacroStep,
  };
}

/* ================= DOM app ================= */
if (typeof document !== "undefined") {
const invoke = (typeof window !== "undefined" && window.__TAURI__?.core?.invoke) || null;
const listen = (typeof window !== "undefined" && window.__TAURI__?.event?.listen) || null;
const DEMO = !invoke;

const I18N = {
  en: { menuFile: "File", menuEdit: "Edit", menuTools: "Tools", menuHelp: "Help",
    newTab: "New tab (Ctrl+N)", open: "Open… (Ctrl+O)", save: "Save (Ctrl+S)",
    saveAs: "Save As… (Ctrl+Shift+S)", saveAll: "Save all",
    closeTab: "Close tab (Ctrl+W)", quit: "Quit",
    undo: "Undo (Ctrl+Z)", redo: "Redo (Ctrl+Y)", selectAll: "Select all (Ctrl+A)",
    find: "Find… (Ctrl+F)", replace: "Replace… (Ctrl+H)",
    goLine: "Go to line… (Ctrl+G)", toggleComment: "Toggle line comment (Ctrl+/)",
    wordWrap: "Word wrap", fontMinus: "Smaller font (Ctrl+-)",
    fontPlus: "Bigger font (Ctrl++)",
    encodingLabel: "Encoding (applies on save)",
    eolLabel: "Line endings (applies on save)",
    wordCount: "Word count", settings: "Settings", about: "About",
    newShort: "New", openShort: "Open", saveShort: "Save", saveAsShort: "Save As",
    findShort: "Find", replaceShort: "Replace",
    replaceOne: "Replace", replaceAll: "Replace all",
    matchCase: "Match case", wholeWord: "Whole word", regex: "Regex",
    findPh: "Find", replacePh: "Replace with",
    cancel: "Cancel", discard: "Don't save", close: "Close", go: "Go",
    goLineTitle: "Go to line", lineNumber: "Line number",
    theme: "Theme", language: "Language", fontSize: "Editor font size",
    saveClose: "Save & Close",
    settingsHint: "Files are never opened automatically. Opened files keep their encoding (UTF-8, UTF-16, EUC-KR…) and line endings (LF/CRLF) when saved, unless you change them in the Tools menu. Files up to 10 MB / 200,000 lines can be opened.",
    aboutText: "Text editor for Linux (Notepad++-style core). Tabs, line numbers, find & replace (case / whole word / regex), syntax highlighting for Rust, Python, JavaScript, TypeScript, JSON, HTML, CSS, Shell, Markdown, TOML, YAML, INI, C, C++, Go, Java and SQL. Encoding (UTF-8, UTF-8 BOM, UTF-16 LE/BE, EUC-KR, Latin-1) and line endings (LF/CRLF/CR) are detected, shown in the status bar, and kept on save. Changed tabs are marked ● and closing asks before discarding. Files up to 10 MB / 200,000 lines; bigger or binary files are refused with an explanation. No macros, plugins or session restore in this version.",
    untitled: "Untitled", unsaved: "unsaved", allSaved: "All saved",
    modified: "modified", lines: "lines", chars: "chars", words: "words",
    ln: "Ln", col: "Col", sel: "Sel",
    savedToast: "Saved", openedToast: "opened", alreadyOpen: "Already open",
    demoNote: "Demo preview (not connected to the desktop)",
    lossyWarn: "Some bytes in this file could not be decoded exactly. Saving may change them — Save As with UTF-8 encoding is safer.",
    confirmCloseTitle: "Unsaved changes",
    confirmCloseText: (name) => `"${name}" has unsaved changes. Save before closing?`,
    confirmQuitText: (names) => `These tabs have unsaved changes:\n${names}\nSave all before quitting?`,
    saveAllBtn: "Save all",
    noMatches: "No matches", badRegex: "Bad regex",
    replacedToast: (n) => `Replaced ${n} occurrence(s)`,
    wordCountText: (c) => `${c.lines} lines · ${c.words} words · ${c.chars} chars`,
    encodingSet: (e) => `Encoding set to ${e} (applies on save)`,
    eolSet: (e) => `Line endings set to ${e} (applies on save)`,
    dataFile: "Settings file: ",
    openFailed: "Could not open", saveFailed: "Save failed",
    bigNoHighlight: "large file: syntax highlighting off",
  },
  ko: { menuFile: "파일", menuEdit: "편집", menuTools: "도구", menuHelp: "도움말",
    newTab: "새 탭 (Ctrl+N)", open: "열기… (Ctrl+O)", save: "저장 (Ctrl+S)",
    saveAs: "다른 이름으로 저장… (Ctrl+Shift+S)", saveAll: "모두 저장",
    closeTab: "탭 닫기 (Ctrl+W)", quit: "종료",
    undo: "실행 취소 (Ctrl+Z)", redo: "다시 실행 (Ctrl+Y)", selectAll: "모두 선택 (Ctrl+A)",
    find: "찾기… (Ctrl+F)", replace: "바꾸기… (Ctrl+H)",
    goLine: "줄로 이동… (Ctrl+G)", toggleComment: "줄 주석 켜기/끄기 (Ctrl+/)",
    wordWrap: "자동 줄바꿈", fontMinus: "글자 작게 (Ctrl+-)",
    fontPlus: "글자 크게 (Ctrl++)",
    encodingLabel: "인코딩 (저장할 때 적용)",
    eolLabel: "줄바꿈 (저장할 때 적용)",
    wordCount: "단어 수", settings: "설정", about: "정보",
    newShort: "새 파일", openShort: "열기", saveShort: "저장", saveAsShort: "다른 이름 저장",
    findShort: "찾기", replaceShort: "바꾸기",
    replaceOne: "바꾸기", replaceAll: "모두 바꾸기",
    matchCase: "대소문자 구분", wholeWord: "단어 단위", regex: "정규식",
    findPh: "찾기", replacePh: "바꿀 내용",
    cancel: "취소", discard: "저장 안 함", close: "닫기", go: "이동",
    goLineTitle: "줄로 이동", lineNumber: "줄 번호",
    theme: "테마", language: "언어", fontSize: "편집기 글자 크기",
    saveClose: "저장하고 닫기",
    settingsHint: "파일을 자동으로 열지 않아요. 연 파일은 인코딩(UTF-8, UTF-16, EUC-KR…)과 줄바꿈(LF/CRLF)을 그대로 유지해 저장해요. 도구 메뉴에서 바꿀 수 있어요. 최대 10 MB / 200,000줄까지 열 수 있어요.",
    aboutText: "리눅스 텍스트 편집 프로그램이에요 (Notepad++ 핵심 기능). 탭, 줄번호, 찾기/바꾸기(대소문자·단어 단위·정규식), Rust·Python·JavaScript·TypeScript·JSON·HTML·CSS·Shell·Markdown·TOML·YAML·INI·C·C++·Go·Java·SQL 구문 강조. 인코딩(UTF-8, UTF-8 BOM, UTF-16 LE/BE, EUC-KR, Latin-1)과 줄바꿈(LF/CRLF/CR)을 감지해 상태바에 보여주고 저장할 때 유지해요. 바뀐 탭은 ● 표시되고, 닫을 때 저장할지 물어봐요. 최대 10 MB / 200,000줄이며, 더 크거나 바이너리 파일은 이유를 알려주고 열지 않아요. 이번 버전에는 매크로·플러그인·세션 복원이 없어요.",
    untitled: "제목 없음", unsaved: "저장 안 됨", allSaved: "모두 저장됨",
    modified: "수정됨", lines: "줄", chars: "자", words: "단어",
    ln: "줄", col: "칸", sel: "선택",
    savedToast: "저장했어요", openedToast: "열었어요", alreadyOpen: "이미 열려 있어요",
    demoNote: "데모 미리보기 (데스크톱과 연결 안 됨)",
    lossyWarn: "이 파일의 일부 바이트를 정확히 읽지 못했어요. 저장하면 그 부분이 바뀔 수 있으니, UTF-8로 다른 이름 저장하는 게 안전해요.",
    confirmCloseTitle: "저장 안 된 변경",
    confirmCloseText: (name) => `"${name}"에 저장 안 된 변경이 있어요. 닫기 전에 저장할까요?`,
    confirmQuitText: (names) => `저장 안 된 변경이 있는 탭:\n${names}\n종료 전에 모두 저장할까요?`,
    saveAllBtn: "모두 저장",
    noMatches: "맞는 내용 없음", badRegex: "정규식 오류",
    replacedToast: (n) => `${n}곳 바꿨어요`,
    wordCountText: (c) => `${c.lines}줄 · ${c.words}단어 · ${c.chars}자`,
    encodingSet: (e) => `인코딩을 ${e}(으)로 정했어요 (저장할 때 적용)`,
    eolSet: (e) => `줄바꿈을 ${e}(으)로 정했어요 (저장할 때 적용)`,
    dataFile: "설정 파일: ",
    openFailed: "열 수 없어요", saveFailed: "저장 실패",
    bigNoHighlight: "큰 파일이라 구문 강조를 껐어요",
  },
};

const $ = (id) => document.getElementById(id);
const editor = $("editor"), hl = $("hl"), hlCode = $("hlCode");
const gutterInner = $("gutterInner");

let settings = { theme: "caramel", lang: "en", font_size: 14, word_wrap: false, last_folder: "",
  recent_files: [], restore_session: false, session_tabs: [], macros: [], plugins: [],
  show_whitespace: false, show_minimap: false, show_sidebar: false, split_view: false,
  autocomplete: true, bracket_close: true, tab_size: 4 };
let dataPath = "";
let tabs = [];
let activeId = null;
let nextId = 1;
let untitledCount = 0;
let toastTimer = null;

const t = () => I18N[settings.lang] || I18N.en;
const activeTab = () => tabs.find((x) => x.id === activeId) || null;
const isDirty = (tab) => tab.text !== tab.savedText;

function toast(msg) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add("hidden"), 2600);
}

function showWarn(msg) {
  const bar = $("warnBar");
  if (msg) { bar.textContent = msg; bar.classList.remove("hidden"); }
  else bar.classList.add("hidden");
}

/* ---------- tabs ---------- */

function makeTab(fields) {
  return Object.assign({
    id: nextId++, path: null, name: "", text: "", savedText: "",
    encoding: "UTF-8", lineEnding: "None", saveLineEnding: "LF",
    language: "Plain Text", lossy: false, cursor: 0, scrollTop: 0, scrollLeft: 0, bookmarks: [], pinned: false,
  }, fields);
}

function newUntitled() {
  untitledCount++;
  const name = untitledCount === 1 ? t().untitled : `${t().untitled} ${untitledCount}`;
  const tab = makeTab({ name });
  tabs.push(tab);
  activateTab(tab.id);
  return tab;
}

function syncFromEditor() {
  const tab = activeTab();
  if (!tab) return;
  tab.text = editor.value;
  tab.cursor = editor.selectionStart;
  tab.scrollTop = editor.scrollTop;
  tab.scrollLeft = editor.scrollLeft;
}

function renderTabs() {
  const bar = $("tabBar");
  bar.innerHTML = "";
  for (const tab of tabs) {
    const el = document.createElement("div");
    el.className = "tab" + (tab.id === activeId ? " active" : "") + (tab.pinned ? " pinned" : "");
    el.draggable = true;
    el.title = tab.path || tab.name;
    const dot = document.createElement("span");
    dot.className = "dot";
    dot.textContent = isDirty(tab) ? "●" : "";
    const name = document.createElement("span");
    name.className = "tab-name";
    name.textContent = tab.name;
    const close = document.createElement("button");
    close.className = "tab-close";
    close.textContent = "✕";
    close.title = t().closeTab;
    close.addEventListener("click", (e) => { e.stopPropagation(); closeTab(tab.id); });
    el.append(dot, name, close);
    el.addEventListener("click", () => activateTab(tab.id));
    el.addEventListener("mousedown", (e) => {
      if (e.button === 1) { e.preventDefault(); closeTab(tab.id); }
    });
    el.addEventListener("contextmenu", (e) => { e.preventDefault(); showTabMenu(tab, e.clientX, e.clientY); });
    el.addEventListener("dragstart", (e) => e.dataTransfer.setData("text/omapad-tab", String(tab.id)));
    el.addEventListener("dragover", (e) => e.preventDefault());
    el.addEventListener("drop", (e) => {
      const id = Number(e.dataTransfer.getData("text/omapad-tab"));
      const from = tabs.findIndex((x) => x.id === id);
      const to = tabs.findIndex((x) => x.id === tab.id);
      if (from >= 0 && to >= 0 && from !== to) {
        const [moved] = tabs.splice(from, 1); tabs.splice(to, 0, moved); renderTabs();
      }
    });
    bar.appendChild(el);
  }
  const dirtyCount = tabs.filter(isDirty).length;
  const badge = $("dirtyBadge");
  badge.textContent = dirtyCount ? `● ${dirtyCount} ${t().unsaved}` : t().allSaved;
  badge.className = "badge " + (dirtyCount ? "on" : "off");
  if (typeof refreshSplit === "function") refreshSplit();
}

function activateTab(id, focus = true) {
  if (activeId !== id) syncFromEditor();
  activeId = id;
  const tab = activeTab();
  if (!tab) return;
  editor.value = tab.text;
  editor.scrollTop = tab.scrollTop || 0;
  editor.scrollLeft = tab.scrollLeft || 0;
  try { editor.setSelectionRange(tab.cursor || 0, tab.cursor || 0); } catch (e) { /* empty */ }
  renderTabs();
  updateEditorView();
  updateStatus();
  buildEncodingMenus();
  showWarn(tab.lossy ? t().lossyWarn : "");
  if (typeof refreshFeatureChrome === "function") refreshFeatureChrome();
  if (focus) editor.focus();
}

/* ---------- editor view ---------- */

function lineHeightPx() { return Math.round(settings.font_size * 1.5); }

function applyFont() {
  const lh = lineHeightPx() + "px";
  for (const el of [editor, hl, gutterInner]) {
    el.style.fontSize = settings.font_size + "px";
    el.style.lineHeight = lh;
  }
  document.body.classList.toggle("wrap", !!settings.word_wrap);
}

function renderGutter() {
  const text = editor.value;
  const lines = text === "" ? [""] : text.split("\n");
  const lh = lineHeightPx();
  const marks = new Set((activeTab() || {}).bookmarks || []);
  if (!settings.word_wrap) {
    gutterInner.textContent = lines.map((_, i) => (marks.has(i + 1) ? "🔖" : "") + (i + 1)).join("\n");
    gutterInner.style.whiteSpace = "pre";
    return;
  }
  // Wrapped: each number gets the height of its wrapped rows.
  gutterInner.style.whiteSpace = "normal";
  gutterInner.innerHTML = "";
  const charW = settings.font_size * 0.6;
  const avail = Math.max(40, editor.clientWidth - 28);
  lines.forEach((line, i) => {
    const expanded = line.replace(/\t/g, "    ").length;
    const rows = Math.max(1, Math.ceil((expanded * charW) / avail));
    const div = document.createElement("div");
    div.textContent = i + 1;
    div.style.height = rows * lh + "px";
    gutterInner.appendChild(div);
  });
}

function updateEditorView() {
  const tab = activeTab();
  const text = editor.value;
  let html = highlight(text, tab ? tab.language : "Plain Text");
  if (settings.show_whitespace) {
    html = html.replace(/ /g, "·").replace(/\t/g, "→   ").replace(/\n/g, "¶\n");
  }
  hlCode.innerHTML = html + "\n";
  renderGutter();
  syncScroll();
  if (typeof refreshMinimap === "function") refreshMinimap();
  if (typeof refreshFunctions === "function" && settings.show_sidebar) refreshFunctions();
}

function syncScroll() {
  hl.scrollTop = editor.scrollTop;
  hl.scrollLeft = editor.scrollLeft;
  gutterInner.style.transform = `translateY(${-editor.scrollTop}px)`;
}

function updateStatus() {
  const tab = activeTab();
  if (!tab) return;
  const c = countWords(editor.value);
  const pos = lineColAt(editor.value, editor.selectionStart);
  const selLen = Math.abs(editor.selectionEnd - editor.selectionStart);
  $("cursorInfo").textContent =
    `${t().ln} ${pos.line}, ${t().col} ${pos.col}` + (selLen ? ` (${t().sel} ${selLen})` : "");
  $("encInfo").textContent = tab.encoding + (tab.lossy ? " ⚠" : "");
  $("eolInfo").textContent = tab.lineEnding === "Mixed"
    ? `Mixed → ${tab.saveLineEnding}` : tab.lineEnding;
  $("langInfo").textContent = tab.language;
  $("pathLabel").textContent = tab.path || "";
  $("pathLabel").title = tab.path || "";
  let status = `${tab.name} · ${c.lines} ${t().lines} · ${c.chars} ${t().chars}` +
    (isDirty(tab) ? ` · ● ${t().modified}` : "");
  if (editor.value.length > HIGHLIGHT_CAP) status += ` · ${t().bigNoHighlight}`;
  if (DEMO) status += ` · ${t().demoNote}`;
  $("status").textContent = status;
}

function onEditorChanged() {
  syncFromEditor();
  if (typeof scheduleSessionSave === "function") scheduleSessionSave();
  if (typeof showAutocomplete === "function") showAutocomplete(false);
  renderTabs();
  updateEditorView();
  updateStatus();
  updateFindCount();
}

/* Replace the whole editor text keeping the undo stack when possible. */
function replaceEditorText(next, selStart, selEnd) {
  editor.focus();
  editor.select();
  let ok = false;
  try { ok = document.execCommand("insertText", false, next); } catch (e) { ok = false; }
  if (!ok) editor.value = next;
  const s = Math.min(selStart ?? 0, next.length);
  const e = Math.min(selEnd ?? s, next.length);
  editor.setSelectionRange(s, e);
  onEditorChanged();
}

function insertAtCursor(text) {
  editor.focus();
  let ok = false;
  try { ok = document.execCommand("insertText", false, text); } catch (e) { ok = false; }
  if (!ok) {
    const s = editor.selectionStart;
    editor.setRangeText(text, s, editor.selectionEnd, "end");
  }
  onEditorChanged();
}

/* ---------- open / save ---------- */

async function openPaths(paths) {
  const errors = [];
  let opened = 0;
  for (const path of paths) {
    const existing = tabs.find((x) => x.path === path);
    if (existing) { activateTab(existing.id); toast(`${t().alreadyOpen}: ${existing.name}`); continue; }
    try {
      const f = await invoke("open_file_cmd", { path });
      const tab = makeTab({
        path: f.path, name: f.name, text: f.text, savedText: f.text,
        encoding: f.encoding, lineEnding: f.line_ending,
        saveLineEnding: f.save_line_ending, language: f.language, lossy: f.lossy,
      });
      tabs.push(tab);
      activeId = tab.id;
      opened++;
      rememberFolder(path);
      if (typeof addRecent === "function") addRecent(path);
    } catch (e) {
      errors.push(String(e));
    }
  }
  if (opened) {
    // Drop a pristine untitled tab when real files arrive.
    const pristine = tabs.filter((x) => !x.path && x.text === "" && x.savedText === "");
    if (tabs.length > pristine.length) {
      tabs = tabs.filter((x) => !pristine.includes(x) || x.id === activeId);
    }
    activateTab(activeId);
    toast(`${opened} ${t().openedToast}`);
  }
  if (errors.length) showWarn(`${t().openFailed}: ` + errors.join(" · "));
}

function rememberFolder(path) {
  const dir = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
  if (dir && dir !== settings.last_folder) {
    settings.last_folder = dir;
    persistSettings();
  }
}

async function openPicker() {
  if (DEMO) { demoOpen(); return; }
  try {
    const paths = await invoke("pick_files_cmd", { current: settings.last_folder || "" });
    if (paths && paths.length) await openPaths(paths);
  } catch (e) { showWarn(String(e)); }
}

function demoOpen() {
  const input = document.createElement("input");
  input.type = "file";
  input.multiple = true;
  input.addEventListener("change", async () => {
    for (const file of input.files) {
      const text = (await file.text()).replace(/\r\n/g, "\n").replace(/\r/g, "\n");
      const tab = makeTab({
        name: file.name, text, savedText: text,
        language: languageForPath(file.name),
      });
      tabs.push(tab);
      activeId = tab.id;
    }
    if (input.files.length) activateTab(activeId);
  });
  input.click();
}

async function saveTab(tab) {
  syncFromEditor();
  if (!tab.path) return saveTabAs(tab);
  if (DEMO) {
    tab.savedText = tab.text;
    renderTabs(); updateStatus();
    toast(`${t().savedToast}: ${tab.name} (${t().demoNote})`);
    return true;
  }
  try {
    await invoke("save_file_cmd", {
      path: tab.path, text: tab.text,
      encoding: tab.encoding, saveLineEnding: tab.saveLineEnding,
    });
    tab.savedText = tab.text;
    tab.lineEnding = tab.saveLineEnding;
    if (typeof addRecent === "function") addRecent(tab.path);
    if (typeof scheduleSessionSave === "function") scheduleSessionSave();
    tab.lossy = false;
    if (tab.id === activeId) showWarn("");
    renderTabs(); updateStatus(); buildEncodingMenus();
    toast(`${t().savedToast}: ${tab.name}`);
    return true;
  } catch (e) {
    showWarn(`${t().saveFailed}: ${e}`);
    return false;
  }
}

async function saveTabAs(tab) {
  syncFromEditor();
  if (DEMO) {
    const blob = new Blob([tab.text], { type: "text/plain" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = tab.name || "untitled.txt";
    a.click();
    URL.revokeObjectURL(a.href);
    tab.savedText = tab.text;
    renderTabs(); updateStatus();
    return true;
  }
  let path = null;
  try {
    path = await invoke("pick_save_cmd", {
      current: settings.last_folder || "",
      suggestedName: tab.path ? tab.name : "untitled.txt",
    });
  } catch (e) { showWarn(String(e)); return false; }
  if (!path) return false; // cancelled
  tab.path = path;
  tab.name = path.split("/").pop();
  tab.language = languageForPath(path);
  rememberFolder(path);
  const ok = await saveTab(tab);
  if (tab.id === activeId) { renderTabs(); updateEditorView(); updateStatus(); }
  return ok;
}

async function saveAll() {
  syncFromEditor();
  for (const tab of [...tabs]) {
    if (isDirty(tab)) {
      if (!(await saveTab(tab))) return false;
    }
  }
  return true;
}

/* ---------- confirm modal ---------- */

let confirmResolve = null;
function showConfirm(title, text, saveLabel) {
  return new Promise((resolve) => {
    confirmResolve = resolve;
    $("confirmTitle").textContent = title;
    $("confirmText").textContent = text;
    $("confirmSave").textContent = saveLabel || t().saveShort;
    $("confirmPanel").classList.remove("hidden");
    $("confirmSave").focus();
  });
}
function settleConfirm(result) {
  $("confirmPanel").classList.add("hidden");
  if (confirmResolve) { confirmResolve(result); confirmResolve = null; }
}
$("confirmSave").addEventListener("click", () => settleConfirm("save"));
$("confirmDiscard").addEventListener("click", () => settleConfirm("discard"));
$("confirmCancel").addEventListener("click", () => settleConfirm("cancel"));

async function closeTab(id) {
  syncFromEditor();
  const tab = tabs.find((x) => x.id === id);
  if (!tab) return;
  if (isDirty(tab)) {
    const choice = await showConfirm(
      t().confirmCloseTitle, t().confirmCloseText(tab.name), t().saveShort);
    if (choice === "cancel") return;
    if (choice === "save" && !(await saveTab(tab))) return;
  }
  const idx = tabs.indexOf(tab);
  if (typeof closedStack !== "undefined")
    closedStack.push({ path: tab.path, name: tab.name, text: tab.text, language: tab.language });
  tabs = tabs.filter((x) => x.id !== id);
  if (!tabs.length) { newUntitled(); return; }
  if (activeId === id) {
    activateTab(tabs[Math.min(idx, tabs.length - 1)].id);
  } else {
    renderTabs();
  }
}

async function quitFlow() {
  syncFromEditor();
  const dirty = tabs.filter(isDirty);
  if (dirty.length) {
    const choice = await showConfirm(
      t().confirmCloseTitle,
      t().confirmQuitText(dirty.map((x) => "● " + x.name).join("\n")),
      t().saveAllBtn);
    if (choice === "cancel") return;
    if (choice === "save" && !(await saveAll())) return;
  }
  if (DEMO) { toast(t().demoNote); return; }
  await invoke("quit_app");
}

/* ---------- find / replace ---------- */

function findOpts() {
  return {
    caseSensitive: $("optCase").checked,
    wholeWord: $("optWord").checked,
    regex: $("optRegex").checked,
  };
}

function currentMatches() {
  const q = $("findInput").value;
  if (!q) return { matches: [], error: "" };
  try {
    return { matches: findAll(editor.value, q, findOpts()), error: "" };
  } catch (e) {
    return { matches: [], error: t().badRegex };
  }
}

function updateFindCount() {
  if ($("findBar").classList.contains("hidden")) return;
  const { matches, error } = currentMatches();
  const el = $("findCount");
  if (error) { el.textContent = error; el.className = "find-count err"; return; }
  el.className = "find-count";
  if (!$("findInput").value) { el.textContent = ""; return; }
  if (!matches.length) { el.textContent = t().noMatches; return; }
  const cur = matches.findIndex(
    (m) => m.start === editor.selectionStart && m.end === editor.selectionEnd);
  el.textContent = cur >= 0 ? `${cur + 1} / ${matches.length}` : `${matches.length}`;
}

function revealRange(start, end) {
  editor.focus();
  editor.setSelectionRange(start, end);
  const { line } = lineColAt(editor.value, start);
  const target = (line - 1) * lineHeightPx() - editor.clientHeight / 3;
  editor.scrollTop = Math.max(0, target);
  syncScroll();
  updateStatus();
  updateFindCount();
}

function findNext(dir) {
  const { matches, error } = currentMatches();
  if (error || !matches.length) { updateFindCount(); return; }
  let pick;
  if (dir >= 0) {
    pick = matches.find((m) => m.start >= editor.selectionEnd) || matches[0];
  } else {
    const before = matches.filter((m) => m.end <= editor.selectionStart);
    pick = before.length ? before[before.length - 1] : matches[matches.length - 1];
  }
  revealRange(pick.start, pick.end);
}

function replaceOne() {
  const q = $("findInput").value;
  if (!q) return;
  const sel = editor.value.slice(editor.selectionStart, editor.selectionEnd);
  let matchesSel = false;
  try {
    const re = buildFindRegex(q, findOpts());
    if (re) {
      const m = sel.match(new RegExp("^(?:" + re.source + ")$", re.flags.replace("g", "")));
      matchesSel = !!m;
      if (matchesSel) {
        const replacement = findOpts().regex
          ? sel.replace(new RegExp(re.source, re.flags.replace("g", "")), $("replaceInput").value)
          : $("replaceInput").value;
        const start = editor.selectionStart;
        editor.focus();
        let ok = false;
        try { ok = document.execCommand("insertText", false, replacement); } catch (e) { ok = false; }
        if (!ok) editor.setRangeText(replacement, start, editor.selectionEnd, "end");
        onEditorChanged();
      }
    }
  } catch (e) { updateFindCount(); return; }
  findNext(1);
}

function replaceAll() {
  const q = $("findInput").value;
  if (!q) return;
  try {
    const { text, count } = replaceAllInText(
      editor.value, q, $("replaceInput").value, findOpts());
    if (!count) { updateFindCount(); return; }
    const cursor = editor.selectionStart;
    replaceEditorText(text, cursor, cursor);
    toast(t().replacedToast(count));
  } catch (e) { updateFindCount(); }
}

function openFindBar(withReplace) {
  $("findBar").classList.remove("hidden");
  const sel = editor.value.slice(editor.selectionStart, editor.selectionEnd);
  if (sel && !sel.includes("\n")) $("findInput").value = sel;
  updateFindCount();
  const input = withReplace ? $("replaceInput") : $("findInput");
  input.focus();
  input.select();
}

function closeFindBar() {
  $("findBar").classList.add("hidden");
  editor.focus();
}

/* ---------- menus / settings / i18n ---------- */

function buildEncodingMenus() {
  const tab = activeTab();
  const encBox = $("encodingItems");
  encBox.innerHTML = "";
  for (const enc of ENCODINGS) {
    const b = document.createElement("button");
    b.textContent = (tab && tab.encoding === enc ? "✓ " : "   ") + enc;
    b.addEventListener("click", () => {
      if (!tab) return;
      tab.encoding = enc;
      if (enc === "UTF-8" || enc === "UTF-8 BOM") tab.lossy = false;
      buildEncodingMenus(); updateStatus(); showWarn(tab.lossy ? t().lossyWarn : "");
      toast(t().encodingSet(enc));
    });
    encBox.appendChild(b);
  }
  const eolBox = $("eolItems");
  eolBox.innerHTML = "";
  for (const eol of EOLS) {
    const b = document.createElement("button");
    b.textContent = (tab && tab.saveLineEnding === eol ? "✓ " : "   ") + eol;
    b.addEventListener("click", () => {
      if (!tab) return;
      tab.saveLineEnding = eol;
      tab.lineEnding = eol;
      buildEncodingMenus(); updateStatus();
      toast(t().eolSet(eol));
    });
    eolBox.appendChild(b);
  }
  $("mWrap").textContent = (settings.word_wrap ? "✓ " : "   ") + t().wordWrap;
}

function applyI18n() {
  document.documentElement.lang = settings.lang;
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.getAttribute("data-i18n");
    if (t()[key]) el.textContent = t()[key];
  });
  $("findInput").placeholder = t().findPh;
  $("replaceInput").placeholder = t().replacePh;
  buildEncodingMenus();
  renderTabs();
  updateStatus();
}

function applySettings() {
  document.documentElement.setAttribute("data-theme", settings.theme);
  applyFont();
  applyI18n();
  updateEditorView();
}

async function persistSettings() {
  if (DEMO) return;
  try {
    const view = await invoke("save_settings", { settings });
    settings = view.settings;
  } catch (e) { /* settings stay in memory */ }
}

function openSettings() {
  const sel = $("setTheme");
  sel.innerHTML = "";
  for (const name of THEMES) {
    const o = document.createElement("option");
    o.value = name; o.textContent = name;
    sel.appendChild(o);
  }
  sel.value = settings.theme;
  $("setLang").value = settings.lang;
  $("setFontSize").value = settings.font_size;
  $("setWrap").checked = !!settings.word_wrap;
  $("setTabSize").value = settings.tab_size || 4;
  $("setRestore").checked = !!settings.restore_session;
  $("setAutocomplete").checked = settings.autocomplete !== false;
  $("setBracket").checked = settings.bracket_close !== false;
  $("setWhitespace").checked = !!settings.show_whitespace;
  $("setMinimap").checked = !!settings.show_minimap;
  $("setSidebar").checked = !!settings.show_sidebar;
  $("dataPath").textContent = dataPath ? t().dataFile + dataPath : "";
  $("settingsPanel").classList.remove("hidden");
}

async function closeSettings() {
  settings.theme = $("setTheme").value;
  settings.lang = $("setLang").value;
  settings.font_size = Math.min(28, Math.max(10, parseInt($("setFontSize").value, 10) || 14));
  settings.word_wrap = $("setWrap").checked;
  settings.tab_size = Math.min(16, Math.max(1, parseInt($("setTabSize").value, 10) || 4));
  settings.restore_session = $("setRestore").checked;
  settings.autocomplete = $("setAutocomplete").checked;
  settings.bracket_close = $("setBracket").checked;
  settings.show_whitespace = $("setWhitespace").checked;
  settings.show_minimap = $("setMinimap").checked;
  settings.show_sidebar = $("setSidebar").checked;
  if (typeof applyViewSettings === "function") applyViewSettings();
  if (typeof scheduleSessionSave === "function") scheduleSessionSave();
  $("settingsPanel").classList.add("hidden");
  applySettings();
  await persistSettings();
  editor.focus();
}

function setFontSize(size) {
  settings.font_size = Math.min(28, Math.max(10, size));
  applyFont();
  updateEditorView();
  persistSettings();
}

function toggleWrap() {
  settings.word_wrap = !settings.word_wrap;
  applyFont();
  buildEncodingMenus();
  updateEditorView();
  persistSettings();
}

/* ---------- wiring ---------- */

function closeMenus() {
  document.querySelectorAll(".menu-list").forEach((el) => el.classList.add("hidden"));
  document.querySelectorAll(".menu-btn").forEach((el) => el.classList.remove("open"));
}
document.querySelectorAll(".menu-btn").forEach((btn) => {
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    const list = $("menu-" + btn.getAttribute("data-menu"));
    const wasHidden = list.classList.contains("hidden");
    closeMenus();
    if (wasHidden) { list.classList.remove("hidden"); btn.classList.add("open"); }
  });
});
document.addEventListener("click", (e) => {
  if (!e.target.closest(".menu")) closeMenus();
  else if (e.target.closest(".menu-list button")) closeMenus();
});

$("mNew").addEventListener("click", () => newUntitled());
$("newBtn").addEventListener("click", () => newUntitled());
$("mOpen").addEventListener("click", openPicker);
$("openBtn").addEventListener("click", openPicker);
$("mSave").addEventListener("click", () => { const tab = activeTab(); if (tab) saveTab(tab); });
$("saveBtn").addEventListener("click", () => { const tab = activeTab(); if (tab) saveTab(tab); });
$("mSaveAs").addEventListener("click", () => { const tab = activeTab(); if (tab) saveTabAs(tab); });
$("saveAsBtn").addEventListener("click", () => { const tab = activeTab(); if (tab) saveTabAs(tab); });
$("mSaveAll").addEventListener("click", saveAll);
$("mCloseTab").addEventListener("click", () => { if (activeId) closeTab(activeId); });
$("mQuit").addEventListener("click", quitFlow);
$("mUndo").addEventListener("click", () => { editor.focus(); document.execCommand("undo"); });
$("mRedo").addEventListener("click", () => { editor.focus(); document.execCommand("redo"); });
$("mSelectAll").addEventListener("click", () => { editor.focus(); editor.select(); updateStatus(); });
$("mFind").addEventListener("click", () => openFindBar(false));
$("findBtn").addEventListener("click", () => openFindBar(false));
$("mReplace").addEventListener("click", () => openFindBar(true));
$("replaceBtn").addEventListener("click", () => openFindBar(true));
$("mGoLine").addEventListener("click", openGoLine);
$("mComment").addEventListener("click", toggleComment);
$("mWrap").addEventListener("click", toggleWrap);
$("mFontMinus").addEventListener("click", () => setFontSize(settings.font_size - 1));
$("mFontPlus").addEventListener("click", () => setFontSize(settings.font_size + 1));
$("mWordCount").addEventListener("click", () => toast(t().wordCountText(countWords(editor.value))));
$("mSettings").addEventListener("click", openSettings);
$("settingsClose").addEventListener("click", closeSettings);
$("mAbout").addEventListener("click", () => $("aboutPanel").classList.remove("hidden"));
$("aboutClose").addEventListener("click", () => $("aboutPanel").classList.add("hidden"));

function openGoLine() {
  $("goLinePanel").classList.remove("hidden");
  const input = $("goLineInput");
  input.value = lineColAt(editor.value, editor.selectionStart).line;
  input.focus(); input.select();
}
function doGoLine() {
  const line = parseInt($("goLineInput").value, 10);
  $("goLinePanel").classList.add("hidden");
  if (!line || line < 1) { editor.focus(); return; }
  const offset = offsetOfLine(editor.value, line);
  revealRange(offset, offset);
}
$("goLineOk").addEventListener("click", doGoLine);
$("goLineCancel").addEventListener("click", () => {
  $("goLinePanel").classList.add("hidden"); editor.focus();
});
$("goLineInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter") doGoLine();
  if (e.key === "Escape") { $("goLinePanel").classList.add("hidden"); editor.focus(); }
});

function toggleComment() {
  const tab = activeTab();
  const prefix = tab ? LINE_COMMENT[tab.language] : null;
  if (!prefix) return;
  const r = toggleLineComment(
    editor.value, editor.selectionStart, editor.selectionEnd, prefix);
  replaceEditorText(r.text, r.start, r.end);
}

$("findNextBtn").addEventListener("click", () => findNext(1));
$("findPrevBtn").addEventListener("click", () => findNext(-1));
$("replaceOneBtn").addEventListener("click", replaceOne);
$("replaceAllBtn").addEventListener("click", replaceAll);
$("findCloseBtn").addEventListener("click", closeFindBar);
for (const id of ["findInput", "replaceInput"]) {
  $(id).addEventListener("input", updateFindCount);
  $(id).addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); id === "findInput" ? findNext(e.shiftKey ? -1 : 1) : replaceOne(); }
    if (e.key === "Escape") closeFindBar();
  });
}
for (const id of ["optCase", "optWord", "optRegex"]) {
  $(id).addEventListener("change", updateFindCount);
}

editor.addEventListener("input", onEditorChanged);
editor.addEventListener("scroll", syncScroll);
editor.addEventListener("keyup", updateStatus);
editor.addEventListener("click", updateStatus);
document.addEventListener("selectionchange", () => {
  if (document.activeElement === editor) updateStatus();
});
window.addEventListener("resize", () => { if (settings.word_wrap) renderGutter(); });

editor.addEventListener("keydown", (e) => {
  if (typeof acItems !== "undefined" && acItems.length &&
      !$("acPopup").classList.contains("hidden")) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      acIndex = (acIndex + (e.key === "ArrowDown" ? 1 : -1) + acItems.length) % acItems.length;
      [...$("acPopup").children].forEach((d, i) => d.className = i === acIndex ? "sel" : "");
      return;
    }
    if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); acceptAutocomplete(); return; }
    if (e.key === "Escape") { hideAutocomplete(); return; }
  }
  if (e.ctrlKey && e.key === " ") { e.preventDefault(); showAutocomplete(true); return; }
  if (typeof macroRecording !== "undefined" && macroRecording &&
      !e.ctrlKey && !e.metaKey && !e.altKey) {
    if (e.key.length === 1) recordStep({ k: "insert", v: e.key });
    else if (["Backspace","Delete","Enter","Tab","ArrowLeft","ArrowRight","Home","End"].includes(e.key))
      recordStep({ k: "key", v: e.key });
  }
  if (settings.bracket_close && !e.ctrlKey && !e.metaKey &&
      "([{\"\'".includes(e.key)) {
    const close = { "(": ")", "[": "]", "{": "}", '"': '"', "'": "'" }[e.key];
    const sel = editor.value.slice(editor.selectionStart, editor.selectionEnd);
    e.preventDefault();
    insertAtCursor(e.key + sel + close);
    editor.setSelectionRange(editor.selectionStart - 1 - sel.length,
      editor.selectionStart - 1);
    return;
  }
  if (e.key === "Tab") {
    e.preventDefault();
    if (e.shiftKey) {
      // Dedent selected lines by up to 4 spaces / one tab.
      const start = editor.selectionStart, end = editor.selectionEnd;
      const lineStart = editor.value.lastIndexOf("\n", start - 1) + 1;
      let lineEnd = editor.value.indexOf("\n", end);
      if (lineEnd === -1) lineEnd = editor.value.length;
      const block = editor.value.slice(lineStart, lineEnd);
      const next = block.split("\n")
        .map((l) => l.replace(/^(?:\t| {1,4})/, "")).join("\n");
      const delta = next.length - block.length;
      replaceEditorText(
        editor.value.slice(0, lineStart) + next + editor.value.slice(lineEnd),
        Math.max(lineStart, start + delta), Math.max(lineStart, end + delta));
    } else if (editor.selectionStart !== editor.selectionEnd &&
               editor.value.slice(editor.selectionStart, editor.selectionEnd).includes("\n")) {
      const start = editor.selectionStart, end = editor.selectionEnd;
      const lineStart = editor.value.lastIndexOf("\n", start - 1) + 1;
      let lineEnd = editor.value.indexOf("\n", end);
      if (lineEnd === -1) lineEnd = editor.value.length;
      const block = editor.value.slice(lineStart, lineEnd);
      const next = block.split("\n").map((l) => "\t" + l).join("\n");
      replaceEditorText(
        editor.value.slice(0, lineStart) + next + editor.value.slice(lineEnd),
        start + 1, end + (next.length - block.length));
    } else {
      insertAtCursor("\t");
    }
    return;
  }
  if (e.key === "Enter") {
    // Keep the current line's indentation.
    const pos = editor.selectionStart;
    const lineStart = editor.value.lastIndexOf("\n", pos - 1) + 1;
    const indent = editor.value.slice(lineStart, pos).match(/^\s*/)[0];
    if (indent) {
      e.preventDefault();
      insertAtCursor("\n" + indent);
    }
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key === "/") {
    e.preventDefault();
    toggleComment();
  }
});

document.addEventListener("keydown", (e) => {
  const mod = e.ctrlKey || e.metaKey;
  if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown") &&
      document.activeElement === editor) {
    e.preventDefault();
    applyLineOp((t2, a, b) => moveLine(t2, a, b, e.key === "ArrowUp" ? -1 : 1),
      e.key === "ArrowUp" ? "moveUp" : "moveDown");
    return;
  }
  if (e.key === "F3") { e.preventDefault(); openFindBar(false); findNext(e.shiftKey ? -1 : 1); return; }
  if (e.key === "F2") { e.preventDefault();
    if (e.ctrlKey || e.metaKey) toggleBookmark(); else jumpBookmark(e.shiftKey ? -1 : 1); return; }
  if (!mod) return;
  const key = e.key.toLowerCase();
  if (key === "n") { e.preventDefault(); newUntitled(); }
  else if (key === "o") { e.preventDefault(); openPicker(); }
  else if (key === "s" && e.shiftKey) { e.preventDefault(); const tab = activeTab(); if (tab) saveTabAs(tab); }
  else if (key === "s") { e.preventDefault(); const tab = activeTab(); if (tab) saveTab(tab); }
  else if (key === "w") { e.preventDefault(); if (activeId) closeTab(activeId); }
  else if (key === "f") { e.preventDefault(); openFindBar(false); }
  else if (key === "h") { e.preventDefault(); openFindBar(true); }
  else if (key === "g") { e.preventDefault(); openGoLine(); }
  else if (key === "tab" || key === "pagedown" || key === "pageup") {
    e.preventDefault();
    if (tabs.length < 2) return;
    const dir = (key === "pageup" || e.shiftKey) ? -1 : 1;
    const idx = tabs.findIndex((x) => x.id === activeId);
    activateTab(tabs[(idx + dir + tabs.length) % tabs.length].id);
  }
  else if (key === "+" || key === "=") { e.preventDefault(); setFontSize(settings.font_size + 1); }
  else if (key === "-") { e.preventDefault(); setFontSize(settings.font_size - 1); }
  else if (key === "0") { e.preventDefault(); setFontSize(14); }
  else if (key === "t" && e.shiftKey) { e.preventDefault(); reopenClosed(); }
  else if (key === "f" && e.shiftKey) { e.preventDefault(); $("mFindFiles").click(); }
  else if (key === "p" && e.shiftKey) { e.preventDefault(); playMacro(null, 1); }
  else if (key === "p") { e.preventDefault(); window.print(); }
  else if (key === "d") { e.preventDefault(); applyLineOp(duplicateLine, "duplicateLine"); }
  else if (key === "k" && e.shiftKey) { e.preventDefault(); applyLineOp(deleteLine, "deleteLine"); }
});

/* Drag & drop: Tauri paths in the app, File objects in demo. */
if (listen) {
  listen("tauri://drag-drop", (event) => {
    const paths = (event.payload && event.payload.paths) || [];
    if (paths.length) openPaths(paths);
  });
}
document.addEventListener("dragover", (e) => e.preventDefault());
document.addEventListener("drop", async (e) => {
  e.preventDefault();
  if (!DEMO || !e.dataTransfer || !e.dataTransfer.files.length) return;
  for (const file of e.dataTransfer.files) {
    const text = (await file.text()).replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    const tab = makeTab({
      name: file.name, text, savedText: text, language: languageForPath(file.name),
    });
    tabs.push(tab);
    activeId = tab.id;
  }
  activateTab(activeId);
});

/* Window close asks about unsaved tabs first. */
if (!DEMO && window.__TAURI__?.window?.getCurrentWindow) {
  try {
    window.__TAURI__.window.getCurrentWindow().onCloseRequested((event) => {
      syncFromEditor();
      if (tabs.some(isDirty)) {
        event.preventDefault();
        quitFlow();
      }
    });
  } catch (e) { /* close button then just closes */ }
}


/* ================= v3 features: sidebar, split, minimap, bookmarks,
   macros, plugins, find-in-files, session, recent, autocomplete ==== */
let closedStack = [];
let macroRecording = false;
let macroSteps = [];
let lastMacro = [];
let splitTabId = null;
let acItems = [], acIndex = 0, acStart = 0;
let sessionTimer = null;

function recordStep(step) { if (macroRecording) macroSteps.push(step); }
function recordCmd(name) { recordStep({ k: "cmd", v: name }); }

function applyLineOp(fn, cmdName) {
  const r = fn(editor.value, editor.selectionStart, editor.selectionEnd);
  if (cmdName) recordCmd(cmdName);
  replaceEditorText(r.text, r.start, r.end);
}
function transformSelection(fn) {
  const s = editor.selectionStart, e = editor.selectionEnd;
  const target = s === e ? editor.value : editor.value.slice(s, e);
  const next = fn(target);
  if (s === e) replaceEditorText(next, 0, next.length);
  else { editor.focus(); document.execCommand("insertText", false, next);
         editor.setSelectionRange(s, s + next.length); onEditorChanged(); }
}

/* ---------- recent / reopen / close-many ---------- */
function addRecent(path) {
  if (!path) return;
  settings.recent_files = [path, ...(settings.recent_files || []).filter((x) => x !== path)].slice(0, 30);
  buildRecentMenu(); persistSettings();
}
function buildRecentMenu() {
  const box = $("recentItems"); if (!box) return; box.innerHTML = "";
  const list = settings.recent_files || [];
  if (!list.length) { box.innerHTML = '<div class="menu-label">(none yet)</div>'; return; }
  for (const path of list.slice(0, 15)) {
    const b = document.createElement("button");
    b.textContent = path.split("/").pop();
    b.title = path;
    b.addEventListener("click", () => openPaths([path]));
    box.appendChild(b);
  }
}
async function reopenClosed() {
  const item = closedStack.pop();
  if (!item) { toast("No closed tab to reopen"); return; }
  if (item.path) { await openPaths([item.path]); return; }
  const tab = makeTab({ name: item.name, text: item.text, savedText: "",
    language: item.language || "Plain Text" });
  tabs.push(tab); activateTab(tab.id);
}
async function closeMany(keepId) {
  for (const tab of [...tabs]) {
    if (keepId && tab.id === keepId) continue;
    if (tab.pinned && keepId) continue;
    await closeTab(tab.id);
    if (tabs.includes(tab)) return; // cancelled
  }
}

/* ---------- tab context menu / drag ---------- */
function showTabMenu(tab, x, y) {
  const menu = $("tabMenu"); menu.innerHTML = "";
  const items = [
    ["Close tab", () => closeTab(tab.id)],
    ["Close other tabs", () => closeMany(tab.id)],
    [tab.pinned ? "Unpin tab" : "Pin tab", () => { tab.pinned = !tab.pinned; renderTabs(); }],
    ["Copy full path", () => { navigator.clipboard?.writeText(tab.path || tab.name); toast("Path copied"); }],
    ["Duplicate tab", () => { const c = makeTab({ name: tab.name + " (copy)", text: tab.text,
        savedText: "", language: tab.language, encoding: tab.encoding });
        tabs.push(c); activateTab(c.id); }],
    ["Rename tab…", () => { const n = prompt("Tab name", tab.name);
        if (n) { tab.name = n; if (!tab.path) tab.language = languageForPath(n); renderTabs(); updateEditorView(); } }],
  ];
  for (const [label, fn] of items) {
    const b = document.createElement("button"); b.textContent = label;
    b.addEventListener("click", () => { menu.classList.add("hidden"); fn(); });
    menu.appendChild(b);
  }
  menu.style.left = x + "px"; menu.style.top = y + "px";
  menu.classList.remove("hidden");
}
document.addEventListener("click", (e) => {
  if (!e.target.closest("#tabMenu")) $("tabMenu").classList.add("hidden");
});

/* ---------- sidebar ---------- */
function showSidePane(name) {
  document.querySelectorAll(".side-tabs button").forEach((b) =>
    b.classList.toggle("active", b.dataset.side === name));
  for (const n of ["files", "funcs", "marks", "results"])
    $("side-" + n).classList.toggle("hidden", n !== name);
  if (settings.show_sidebar) $("sidebar").classList.remove("hidden");
}
function sideItem(html, title, fn) {
  const b = document.createElement("button");
  b.className = "side-item"; b.innerHTML = html; b.title = title || "";
  b.addEventListener("click", fn);
  return b;
}
async function loadFolder(dir) {
  const list = $("folderList"); list.innerHTML = "";
  if (!dir) { list.innerHTML = '<div class="side-empty">Type a folder path and press Go.</div>'; return; }
  $("folderInput").value = dir;
  let entries;
  if (DEMO) {
    entries = [
      { path: dir + "/main.rs", name: "main.rs", is_dir: false },
      { path: dir + "/notes.md", name: "notes.md", is_dir: false },
      { path: dir + "/src", name: "src", is_dir: true },
    ];
  } else {
    try { entries = await invoke("list_folder_cmd", { dir }); }
    catch (e) { list.innerHTML = '<div class="side-empty"></div>'; list.firstChild.textContent = String(e); return; }
  }
  const parent = dir.replace(/\/+$/, "").split("/").slice(0, -1).join("/") || "/";
  list.appendChild(sideItem("⬆ ..", parent, () => loadFolder(parent)));
  for (const e of entries) {
    list.appendChild(sideItem((e.is_dir ? "📁 " : "📄 ") + escapeHtml(e.name), e.path,
      () => e.is_dir ? loadFolder(e.path) : openPaths([e.path])));
  }
  if (!entries.length) list.innerHTML += '<div class="side-empty">(empty folder)</div>';
}
function refreshFunctions() {
  const list = $("funcList"); if (!list) return; list.innerHTML = "";
  const tab = activeTab(); if (!tab) return;
  const fns = extractFunctions(editor.value, tab.language);
  if (!fns.length) { list.innerHTML = '<div class="side-empty">No functions / headings found.</div>'; return; }
  for (const f of fns) {
    list.appendChild(sideItem(escapeHtml(f.name) + ' <small>:' + f.line + "</small>", "Line " + f.line,
      () => { const o = offsetOfLine(editor.value, f.line); revealRange(o, o); }));
  }
}
function refreshBookmarks() {
  const list = $("markList"); if (!list) return; list.innerHTML = "";
  const tab = activeTab(); if (!tab) return;
  const lines = editor.value.split("\n");
  if (!tab.bookmarks.length) { list.innerHTML = '<div class="side-empty">No bookmarks. Ctrl+F2 toggles one.</div>'; return; }
  for (const ln of [...tab.bookmarks].sort((a, b) => a - b)) {
    list.appendChild(sideItem("🔖 " + ln + " <small>" + escapeHtml((lines[ln - 1] || "").trim().slice(0, 60)) + "</small>",
      "", () => { const o = offsetOfLine(editor.value, ln); revealRange(o, o); }));
  }
}
function toggleBookmark() {
  const tab = activeTab(); if (!tab) return;
  const ln = lineColAt(editor.value, editor.selectionStart).line;
  tab.bookmarks = tab.bookmarks.includes(ln)
    ? tab.bookmarks.filter((x) => x !== ln) : [...tab.bookmarks, ln];
  renderGutter(); refreshBookmarks();
  toast(tab.bookmarks.includes(ln) ? "Bookmark set: line " + ln : "Bookmark removed: line " + ln);
}
function jumpBookmark(dir) {
  const tab = activeTab(); if (!tab || !tab.bookmarks.length) { toast("No bookmarks"); return; }
  const cur = lineColAt(editor.value, editor.selectionStart).line;
  const sorted = [...tab.bookmarks].sort((a, b) => a - b);
  const pick = dir > 0
    ? (sorted.find((x) => x > cur) ?? sorted[0])
    : ([...sorted].reverse().find((x) => x < cur) ?? sorted[sorted.length - 1]);
  const o = offsetOfLine(editor.value, pick); revealRange(o, o);
}
function showResults(title, rows) {
  const list = $("resultList"); list.innerHTML = "";
  const head = document.createElement("div"); head.className = "side-empty";
  head.textContent = title; list.appendChild(head);
  for (const r of rows) list.appendChild(sideItem(r.html, r.title || "", r.fn));
  settings.show_sidebar = true; applyViewSettings(); showSidePane("results");
}

/* ---------- find all / find in files ---------- */
function findAllInDoc() {
  openFindBar(false);
  const { matches, error } = currentMatches();
  if (error) { toast(error); return; }
  const q = $("findInput").value;
  showResults(matches.length + ' match(es) for "' + q + '" in ' + (activeTab()?.name || ""),
    matches.slice(0, 500).map((m) => {
      const lc = lineColAt(editor.value, m.start);
      const lineText = editor.value.split("\n")[lc.line - 1] || "";
      return { html: "<b>" + lc.line + ":" + lc.col + "</b> " + escapeHtml(lineText.trim().slice(0, 90)),
               fn: () => revealRange(m.start, m.end) };
    }));
}
async function findInFilesRun() {
  const dir = $("ffDir").value.trim(), q = $("ffQuery").value;
  if (!dir || !q) { toast("Folder and search text are needed"); return; }
  $("findFilesPanel").classList.add("hidden");
  toast("Searching " + dir + " …");
  let results;
  if (DEMO) {
    results = [{ path: dir + "/main.rs", line: 4, text: 'fn main() { // demo match for "' + q + '"' }];
  } else {
    try { results = await invoke("find_in_files_cmd", { dir, query: q,
      caseSensitive: $("ffCase").checked, wholeWord: $("ffWord").checked }); }
    catch (e) { showWarn(String(e)); return; }
  }
  showResults(results.length + ' match(es) for "' + q + '" in ' + dir,
    results.map((r) => ({
      html: "<b>" + escapeHtml(r.path.split("/").pop()) + ":" + r.line + "</b> " + escapeHtml(r.text),
      title: r.path,
      fn: async () => { await openPaths([r.path]);
        const o = offsetOfLine(editor.value, r.line); revealRange(o, o); },
    })));
  toast(results.length + " match(es) found");
}

/* ---------- split view / minimap ---------- */
function refreshSplit() {
  const pane = $("splitPane");
  pane.classList.toggle("hidden", !settings.split_view);
  if (!settings.split_view) return;
  const sel = $("splitSelect");
  const cur = splitTabId;
  sel.innerHTML = "";
  for (const tab of tabs) {
    const o = document.createElement("option");
    o.value = tab.id; o.textContent = tab.name; sel.appendChild(o);
  }
  if (!tabs.some((x) => x.id === splitTabId)) splitTabId = activeId;
  sel.value = splitTabId;
  const tab = tabs.find((x) => x.id === splitTabId);
  if (tab && document.activeElement !== $("splitEditor")) {
    $("splitEditor").value = tab.text;
    $("splitHlCode").innerHTML = highlight(tab.text, tab.language) + "\n";
  }
  void cur;
}
function refreshMinimap() {
  const mm = $("minimap");
  mm.classList.toggle("hidden", !settings.show_minimap);
  if (!settings.show_minimap) return;
  $("minimapPre").textContent = editor.value.slice(0, 120000);
  const total = Math.max(1, editor.scrollHeight);
  const view = $("minimapView");
  view.style.top = (editor.scrollTop / total * mm.clientHeight) + "px";
  view.style.height = Math.max(14, editor.clientHeight / total * mm.clientHeight) + "px";
}
function refreshFeatureChrome() {
  buildRecentMenu(); buildLanguageMenu(); buildMacroMenu(); buildPluginMenu();
  refreshFunctions(); refreshBookmarks(); refreshSplit(); refreshMinimap();
}
function applyViewSettings() {
  $("sidebar").classList.toggle("hidden", !settings.show_sidebar);
  document.documentElement.style.setProperty("--tab-size", settings.tab_size || 4);
  editor.style.tabSize = settings.tab_size || 4;
  $("splitEditor").style.tabSize = settings.tab_size || 4;
  refreshSplit(); refreshMinimap();
  if (settings.show_sidebar && !$("folderList").children.length)
    loadFolder(settings.last_folder || "");
}

/* ---------- language menu ---------- */
function buildLanguageMenu() {
  const box = $("languageItems"); if (!box) return; box.innerHTML = "";
  const tab = activeTab();
  for (const lang of LANGUAGES) {
    const b = document.createElement("button");
    b.textContent = (tab && tab.language === lang ? "✓ " : "   ") + lang;
    b.addEventListener("click", () => {
      if (!tab) return; tab.language = lang;
      updateEditorView(); updateStatus(); buildLanguageMenu(); refreshFunctions();
    });
    box.appendChild(b);
  }
}

/* ---------- macros ---------- */
function setRecording(on) {
  macroRecording = on;
  if (on) { macroSteps = []; toast("● Recording macro… (typing and line commands)"); }
  else { lastMacro = macroSteps; toast("Macro recorded: " + lastMacro.length + " step(s)"); }
  $("mMacroRecord").textContent = on ? "■ Stop recording" : "● Start recording";
  $("macroBtn").classList.toggle("recording", on);
  $("macroBtn").textContent = on ? "■ Macro" : "● Macro";
}
function playMacro(steps, times) {
  const use = steps && steps.length ? steps : lastMacro;
  if (!use.length) { toast("No macro yet — record one first (Macro menu)"); return; }
  let state = { text: editor.value, start: editor.selectionStart, end: editor.selectionEnd };
  for (let i = 0; i < (times || 1); i++) state = applyMacro(state, use);
  replaceEditorText(state.text, state.start, state.end);
  toast("Macro played ×" + (times || 1) + " (" + use.length + " steps)");
}
function buildMacroMenu() {
  const box = $("macroItems"); if (!box) return; box.innerHTML = "";
  const list = settings.macros || [];
  if (!list.length) { box.innerHTML = '<div class="menu-label">(no saved macros)</div>'; return; }
  for (const m of list) {
    const b = document.createElement("button");
    b.textContent = "▶ " + m.name;
    b.addEventListener("click", () => {
      try { playMacro(JSON.parse(m.text), 1); } catch (e) { toast("Bad macro: " + e); }
    });
    box.appendChild(b);
  }
}
function saveCurrentMacro() {
  const steps = macroRecording ? macroSteps : lastMacro;
  if (!steps.length) { toast("Record a macro first"); return; }
  const name = prompt("Macro name", "My macro");
  if (!name) return;
  settings.macros = [...(settings.macros || []).filter((m) => m.name !== name),
    { name, text: JSON.stringify(steps) }];
  persistSettings(); buildMacroMenu();
  toast("Macro saved: " + name);
}

/* ---------- plugins & built-in tools ---------- */
function pluginApi() {
  return {
    get text() { return editor.value; },
    get selection() { return editor.value.slice(editor.selectionStart, editor.selectionEnd); },
    get name() { return activeTab()?.name || ""; },
    get language() { return activeTab()?.language || ""; },
    insert(s) { insertAtCursor(String(s)); },
    replaceSelection(s) { transformSelection(() => String(s)); },
    setText(s) { replaceEditorText(String(s), 0, 0); },
    toast(msg) { toast(String(msg)); },
  };
}
function runPluginCode(code, name) {
  try {
    const fn = new Function("api", '"use strict";\n' + code);
    fn(pluginApi());
    toast("Plugin ran: " + (name || "plugin"));
  } catch (e) { showWarn("Plugin error: " + e.message); }
}
function buildPluginMenu() {
  const box = $("pluginItems"); if (!box) return; box.innerHTML = "";
  const list = settings.plugins || [];
  if (!list.length) { box.innerHTML = '<div class="menu-label">(none — write one in Plugin manager)</div>'; return; }
  for (const p of list) {
    const b = document.createElement("button");
    b.textContent = "▶ " + p.name;
    b.addEventListener("click", () => runPluginCode(p.text, p.name));
    box.appendChild(b);
  }
  const saved = $("pluginSaved"); saved.innerHTML = "";
  for (const p of list) {
    saved.appendChild(sideItem("🧩 " + escapeHtml(p.name), "", () => {
      $("pluginName").value = p.name; $("pluginCode").value = p.text;
    }));
  }
}
async function runTool(tool) {
  try {
    if (tool === "json") transformSelection((s) => formatJsonText(s));
    else if (tool === "xml") transformSelection((s) => formatXmlText(s));
    else if (tool === "b64enc") transformSelection(b64EncodeText);
    else if (tool === "b64dec") transformSelection(b64DecodeText);
    else if (tool === "urlenc") transformSelection(encodeURIComponent);
    else if (tool === "urldec") transformSelection(decodeURIComponent);
    else if (tool === "hash") {
      const data = new TextEncoder().encode(
        editor.value.slice(editor.selectionStart, editor.selectionEnd) || editor.value);
      const digest = await crypto.subtle.digest("SHA-256", data);
      const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
      navigator.clipboard?.writeText(hex);
      toast("SHA-256 copied: " + hex.slice(0, 24) + "…");
    } else if (tool === "compare") {
      const sel = $("compareSelect"); sel.innerHTML = "";
      for (const tab of tabs) if (tab.id !== activeId) {
        const o = document.createElement("option");
        o.value = tab.id; o.textContent = tab.name; sel.appendChild(o);
      }
      $("compareOut").textContent = sel.options.length ? "" : "Open another tab first.";
      $("comparePanel").classList.remove("hidden");
    } else if (tool === "stats") {
      const c = countWords(editor.value);
      const sel = Math.abs(editor.selectionEnd - editor.selectionStart);
      toast(c.lines + " lines · " + c.words + " words · " + c.chars + " chars" +
        (sel ? " · selection " + sel + " chars" : "") +
        " · bookmarks " + (activeTab()?.bookmarks.length || 0));
    }
  } catch (e) { showWarn("Tool failed: " + e.message); }
}

/* ---------- autocomplete ---------- */
function hideAutocomplete() { $("acPopup").classList.add("hidden"); acItems = []; }
function showAutocomplete(force) {
  if (!settings.autocomplete && !force) return;
  const pos = editor.selectionStart;
  const before = editor.value.slice(0, pos);
  const m = before.match(/[A-Za-z_$][\w$]*$/);
  if (!m || (!force && m[0].length < 2)) { hideAutocomplete(); return; }
  acStart = pos - m[0].length;
  acItems = completionCandidates(editor.value, m[0], activeTab()?.language);
  if (!acItems.length) { hideAutocomplete(); return; }
  acIndex = 0;
  const pop = $("acPopup"); pop.innerHTML = "";
  acItems.forEach((w, i) => {
    const d = document.createElement("div");
    d.textContent = w; if (i === 0) d.className = "sel";
    d.addEventListener("mousedown", (e) => { e.preventDefault(); acceptAutocomplete(i); });
    pop.appendChild(d);
  });
  const lc = lineColAt(editor.value, pos);
  pop.style.left = Math.min(editor.clientWidth - 190, 14 + (lc.col - 1) * settings.font_size * 0.6 - editor.scrollLeft) + "px";
  pop.style.top = Math.min(editor.clientHeight - 230, 16 + lc.line * lineHeightPx() - editor.scrollTop) + "px";
  pop.classList.remove("hidden");
}
function acceptAutocomplete(i) {
  const word = acItems[i ?? acIndex]; if (!word) return;
  editor.focus();
  editor.setSelectionRange(acStart, editor.selectionStart);
  document.execCommand("insertText", false, word);
  hideAutocomplete(); onEditorChanged();
}

/* ---------- session ---------- */
function scheduleSessionSave() {
  if (!settings.restore_session || DEMO) return;
  clearTimeout(sessionTimer);
  sessionTimer = setTimeout(() => {
    syncFromEditor();
    settings.session_tabs = tabs.map((tab) => ({
      path: tab.path || "", name: tab.name,
      text: tab.path && !isDirty(tab) ? "" : tab.text,
    }));
    persistSettings();
  }, 800);
}
async function restoreSession() {
  const saved = settings.session_tabs || [];
  if (!saved.length) return false;
  let any = false;
  for (const s of saved) {
    if (s.path) {
      const before = tabs.length;
      await openPaths([s.path]);
      if (tabs.length > before) {
        any = true;
        if (s.text) { const tab = tabs[tabs.length - 1];
          tab.text = s.text; }
      }
    } else if (s.text) {
      tabs.push(makeTab({ name: s.name || t().untitled, text: s.text, savedText: "",
        language: languageForPath(s.name || "") }));
      any = true;
    }
  }
  if (any && tabs.length) activateTab(tabs[tabs.length - 1].id);
  return any;
}

/* ---------- wiring ---------- */
function initFeatures() {
  const on = (id, fn) => { const el = $(id); if (el) el.addEventListener("click", fn); };
  on("mCloseOthers", () => closeMany(activeId));
  on("mCloseAll", () => closeMany(null));
  on("mReopen", reopenClosed);
  on("mPrint", () => window.print());
  on("mCut", () => { editor.focus(); document.execCommand("cut"); });
  on("mCopy", () => { editor.focus(); document.execCommand("copy"); });
  on("mPaste", () => { editor.focus(); document.execCommand("paste"); });
  on("mDupLine", () => applyLineOp(duplicateLine, "duplicateLine"));
  on("mDelLine", () => applyLineOp(deleteLine, "deleteLine"));
  on("mMoveUp", () => applyLineOp((t2, a, b) => moveLine(t2, a, b, -1), "moveUp"));
  on("mMoveDown", () => applyLineOp((t2, a, b) => moveLine(t2, a, b, 1), "moveDown"));
  on("mUpper", () => { recordCmd("upper"); transformSelection((s) => s.toUpperCase()); });
  on("mLower", () => { recordCmd("lower"); transformSelection((s) => s.toLowerCase()); });
  on("mTitle", () => transformSelection((s) => s.replace(/\b\w/g, (c) => c.toUpperCase())));
  on("mSortLines", () => applyLineOp(sortLinesText));
  on("mDedupeLines", () => replaceEditorText(dedupeLinesText(editor.value), 0, 0));
  on("mTrimLines", () => replaceEditorText(editor.value.replace(/[ \t]+$/gm, ""), editor.selectionStart, editor.selectionStart));
  on("mRemoveEmpty", () => replaceEditorText(editor.value.replace(/^\s*\n/gm, ""), 0, 0));
  on("mFind2", () => openFindBar(false));
  on("mReplace2", () => openFindBar(true));
  on("mFindAll", findAllInDoc);
  on("findAllBtn", findAllInDoc);
  const openFF = () => {
    $("ffDir").value = settings.last_folder || "";
    $("ffQuery").value = $("findInput").value ||
      editor.value.slice(editor.selectionStart, editor.selectionEnd).split("\n")[0];
    $("findFilesPanel").classList.remove("hidden");
    $("ffQuery").focus(); $("ffQuery").select();
  };
  on("mFindFiles", openFF); on("findFilesBtn", openFF);
  on("ffCancel", () => $("findFilesPanel").classList.add("hidden"));
  on("ffOk", findInFilesRun);
  $("ffQuery").addEventListener("keydown", (e) => { if (e.key === "Enter") findInFilesRun(); });
  on("mGoLine2", openGoLine);
  on("mBookmark", toggleBookmark);
  on("mBookmarkNext", () => jumpBookmark(1));
  on("mBookmarkPrev", () => jumpBookmark(-1));
  on("mBookmarkClear", () => { const tab = activeTab(); if (tab) tab.bookmarks = [];
    renderGutter(); refreshBookmarks(); });
  const toggleSetting = (key) => () => {
    settings[key] = !settings[key]; applyViewSettings(); updateEditorView(); persistSettings();
    toast(key.replace(/_/g, " ") + ": " + (settings[key] ? "on" : "off"));
  };
  on("mSidebar", toggleSetting("show_sidebar"));
  on("sidebarBtn", toggleSetting("show_sidebar"));
  on("mMinimap", toggleSetting("show_minimap"));
  on("mSplit", toggleSetting("split_view"));
  on("splitBtn", toggleSetting("split_view"));
  on("mWhitespace", toggleSetting("show_whitespace"));
  on("mWrap2", toggleWrap);
  on("mMacroRecord", () => setRecording(!macroRecording));
  on("macroBtn", () => macroRecording ? setRecording(false) : playMacro(null, 1));
  on("mMacroPlay", () => playMacro(null, 1));
  on("mMacroPlayMany", () => {
    const n = parseInt(prompt("Play macro how many times?", "10"), 10);
    if (n > 0) playMacro(null, Math.min(n, 10000));
  });
  on("mMacroSave", saveCurrentMacro);
  document.querySelectorAll("[data-tool]").forEach((b) =>
    b.addEventListener("click", () => runTool(b.dataset.tool)));
  on("mPluginManager", () => {
    if (!$("pluginCode").value)
      $("pluginCode").value = "// Example: wrap selection in **bold**\napi.replaceSelection('**' + (api.selection || 'text') + '**');";
    buildPluginMenu();
    $("pluginPanel").classList.remove("hidden");
  });
  on("pluginClose", () => $("pluginPanel").classList.add("hidden"));
  on("pluginRun", () => runPluginCode($("pluginCode").value, $("pluginName").value || "plugin"));
  on("pluginSave", () => {
    const name = $("pluginName").value.trim();
    if (!name) { toast("Plugin name is needed"); return; }
    settings.plugins = [...(settings.plugins || []).filter((p) => p.name !== name),
      { name, text: $("pluginCode").value }];
    persistSettings(); buildPluginMenu(); toast("Plugin saved: " + name);
  });
  on("pluginDelete", () => {
    const name = $("pluginName").value.trim();
    settings.plugins = (settings.plugins || []).filter((p) => p.name !== name);
    persistSettings(); buildPluginMenu(); toast("Plugin deleted: " + name);
  });
  on("compareClose", () => $("comparePanel").classList.add("hidden"));
  on("compareRun", () => {
    const other = tabs.find((x) => x.id === Number($("compareSelect").value));
    if (!other) return;
    syncFromEditor();
    $("compareOut").textContent =
      "--- " + (activeTab()?.name || "") + "\n+++ " + other.name + "\n" +
      diffLines(activeTab().text, other.text);
  });
  document.querySelectorAll(".side-tabs button").forEach((b) =>
    b.addEventListener("click", () => showSidePane(b.dataset.side)));
  on("folderGo", () => loadFolder($("folderInput").value.trim()));
  $("folderInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter") loadFolder($("folderInput").value.trim());
  });
  $("splitSelect").addEventListener("change", () => {
    splitTabId = Number($("splitSelect").value); refreshSplit();
  });
  $("splitEditor").addEventListener("input", () => {
    const tab = tabs.find((x) => x.id === splitTabId); if (!tab) return;
    tab.text = $("splitEditor").value;
    $("splitHlCode").innerHTML = highlight(tab.text, tab.language) + "\n";
    if (tab.id === activeId) { editor.value = tab.text; updateEditorView(); }
    renderTabs(); updateStatus(); scheduleSessionSave();
  });
  $("splitEditor").addEventListener("scroll", () => {
    $("splitHl").scrollTop = $("splitEditor").scrollTop;
    $("splitHl").scrollLeft = $("splitEditor").scrollLeft;
  });
  $("minimap").addEventListener("click", (e) => {
    const r = $("minimap").getBoundingClientRect();
    editor.scrollTop = (e.clientY - r.top) / r.height * editor.scrollHeight;
    syncScroll(); refreshMinimap();
  });
  editor.addEventListener("scroll", refreshMinimap);
  applyViewSettings();
  refreshFeatureChrome();
}

/* ---------- demo sample / init ---------- */

function demoTabs() {
  const rust = [
    "// OMA-Pad demo — this tab is not a real file.",
    "use std::collections::HashMap;",
    "",
    "fn main() {",
    "    let mut counts: HashMap<String, u32> = HashMap::new();",
    "    for word in \"tabs lines find replace\".split_whitespace() {",
    "        *counts.entry(word.to_string()).or_insert(0) += 1;",
    "    }",
    "    println!(\"{} words counted\", counts.len());",
    "}",
    "",
  ].join("\n");
  const notes = [
    "# OMA-Pad",
    "",
    "A small text editor with **tabs**, `line numbers`,",
    "find & replace, and syntax highlighting.",
    "",
    "- Encoding and line endings are shown below",
    "- Changed tabs get a ● mark",
    "- Closing asks before discarding changes",
    "",
  ].join("\n");
  const a = makeTab({ name: "main.rs", text: rust, savedText: rust, language: "Rust", bookmarks: [4] });
  const b = makeTab({ name: "notes.md", text: notes, savedText: notes, language: "Markdown" });
  tabs = [a, b];
  activeId = a.id;
}

async function init() {
  if (DEMO) {
    settings.show_sidebar = true; settings.show_minimap = true;
    applySettings();
    initFeatures();
    demoTabs();
    activateTab(activeId, false);
    return;
  }
  try {
    const view = await invoke("get_state");
    settings = Object.assign(settings, view.settings);
    dataPath = view.data_path || "";
    applySettings();
    initFeatures();
    const initial = view.initial_paths || [];
    if (initial.length) {
      await openPaths(initial);
      if (!tabs.length) newUntitled();
    } else if (settings.restore_session && await restoreSession()) {
      /* session restored */
    } else {
      newUntitled();
    }
  } catch (e) {
    applySettings();
    initFeatures();
    newUntitled();
    showWarn(String(e));
  }
}
init();
}
