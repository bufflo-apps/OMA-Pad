//! OMA-Pad core: text file open/save with encoding and line-ending
//! detection, large-file limits, and settings storage.
//!
//! Everything here is plain file IO the user explicitly asked for
//! (open / save). Nothing is scanned or opened automatically.

mod euckr;

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;

/// Files bigger than this are refused with an explanation instead of
/// freezing the editor. 10 MiB of text is already a very large file.
pub const MAX_FILE_BYTES: u64 = 10 * 1024 * 1024;
/// Line cap for the same reason (a 10 MiB file of 1-char lines).
pub const MAX_LINES: usize = 200_000;

pub const ENC_UTF8: &str = "UTF-8";
pub const ENC_UTF8_BOM: &str = "UTF-8 BOM";
pub const ENC_UTF16_LE: &str = "UTF-16 LE";
pub const ENC_UTF16_BE: &str = "UTF-16 BE";
pub const ENC_EUCKR: &str = "EUC-KR";
pub const ENC_LATIN1: &str = "Latin-1";

pub const EOL_LF: &str = "LF";
pub const EOL_CRLF: &str = "CRLF";
pub const EOL_CR: &str = "CR";
pub const EOL_MIXED: &str = "Mixed";
pub const EOL_NONE: &str = "None";

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Settings {
    pub theme: String,
    pub lang: String,
    /// Editor font size in px.
    #[serde(default = "default_font_size")]
    pub font_size: u32,
    /// Soft-wrap long lines in the editor.
    #[serde(default)]
    pub word_wrap: bool,
    /// Last folder the user picked a file from. Only used as the file
    /// picker's start folder; never opened or scanned automatically.
    #[serde(default)]
    pub last_folder: String,
    #[serde(default)] pub recent_files: Vec<String>,
    #[serde(default)] pub restore_session: bool,
    #[serde(default)] pub session_tabs: Vec<SessionTab>,
    #[serde(default)] pub macros: Vec<NamedText>,
    #[serde(default)] pub plugins: Vec<NamedText>,
    #[serde(default)] pub show_whitespace: bool,
    #[serde(default)] pub show_minimap: bool,
    #[serde(default)] pub show_sidebar: bool,
    #[serde(default)] pub split_view: bool,
    #[serde(default = "default_true")] pub autocomplete: bool,
    #[serde(default = "default_true")] pub bracket_close: bool,
    #[serde(default = "default_tab_size")] pub tab_size: u32,
}
fn default_true() -> bool { true }
fn default_tab_size() -> u32 { 4 }
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
pub struct SessionTab { #[serde(default)] pub path: String, #[serde(default)] pub name: String, #[serde(default)] pub text: String }
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
pub struct NamedText { #[serde(default)] pub name: String, #[serde(default)] pub text: String }

fn default_font_size() -> u32 {
    14
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            theme: "caramel".into(),
            lang: "en".into(),
            font_size: default_font_size(),
            word_wrap: false,
            last_folder: String::new(),
            recent_files: Vec::new(), restore_session: false, session_tabs: Vec::new(),
            macros: Vec::new(), plugins: Vec::new(), show_whitespace: false,
            show_minimap: false, show_sidebar: false, split_view: false,
            autocomplete: true, bracket_close: true, tab_size: 4,
        }
    }
}

impl Settings {
    pub fn normalize(&mut self) {
        if self.lang != "ko" {
            self.lang = "en".into();
        }
        if self.theme.trim().is_empty() {
            self.theme = "caramel".into();
        }
        self.font_size = self.font_size.clamp(10, 28);
        self.tab_size = self.tab_size.clamp(1, 16);
        self.recent_files.truncate(30);
        self.session_tabs.truncate(50);
        self.macros.truncate(100);
        self.plugins.truncate(100);
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Store {
    pub settings: Settings,
}

pub fn data_dir() -> PathBuf {
    if let Ok(x) = std::env::var("XDG_DATA_HOME") {
        if !x.is_empty() {
            return PathBuf::from(x).join("omapad");
        }
    }
    let home = std::env::var("HOME").unwrap_or_else(|_| ".".into());
    PathBuf::from(home).join(".local/share/omapad")
}

pub fn load_store(dir: &Path) -> Store {
    let path = dir.join("state.json");
    let mut store: Store = match std::fs::read_to_string(&path) {
        Ok(s) => serde_json::from_str(&s).unwrap_or_default(),
        Err(_) => Store::default(),
    };
    store.settings.normalize();
    store
}

pub fn save_store(dir: &Path, store: &Store) -> std::io::Result<()> {
    std::fs::create_dir_all(dir)?;
    let path = dir.join("state.json");
    let tmp = dir.join("state.json.tmp");
    let json = serde_json::to_string(store).unwrap_or_else(|_| "{}".into());
    std::fs::write(&tmp, json)?;
    std::fs::rename(&tmp, &path)?;
    Ok(())
}

// ---------- language by extension ----------

/// Syntax-highlighting language name for a file name/path.
/// The frontend has the same table for untitled tabs and Save As.
pub fn language_for_path(path: &str) -> &'static str {
    let name = Path::new(path)
        .file_name()
        .map(|s| s.to_string_lossy().to_lowercase())
        .unwrap_or_default();
    match name.as_str() {
        "dockerfile" | "makefile" | "cmakelists.txt" => return "Shell",
        ".gitignore" | ".env" => return "Shell",
        _ => {}
    }
    let ext = name.rsplit('.').next().unwrap_or("");
    if ext == name {
        return "Plain Text";
    }
    match ext {
        "rs" => "Rust",
        "py" | "pyw" => "Python",
        "js" | "mjs" | "cjs" | "jsx" => "JavaScript",
        "ts" | "tsx" | "mts" => "TypeScript",
        "json" | "jsonc" => "JSON",
        "html" | "htm" | "xml" | "svg" => "HTML",
        "css" | "scss" => "CSS",
        "sh" | "bash" | "zsh" => "Shell",
        "md" | "markdown" => "Markdown",
        "toml" => "TOML",
        "yaml" | "yml" => "YAML",
        "ini" | "cfg" | "conf" | "desktop" => "INI",
        "c" | "h" => "C",
        "cpp" | "cc" | "cxx" | "hpp" => "C++",
        "go" => "Go",
        "java" => "Java",
        "sql" => "SQL",
        "php" => "PHP", "rb" => "Ruby", "pl" | "pm" => "Perl",
        "lua" => "Lua", "kt" | "kts" => "Kotlin", "swift" => "Swift",
        "cs" => "C#", "vb" => "Visual Basic", "ps1" => "PowerShell",
        "r" => "R", "dart" => "Dart", "scala" => "Scala",
        "hs" => "Haskell", "ex" | "exs" => "Elixir", "erl" => "Erlang",
        "clj" => "Clojure", "vue" => "HTML", "svelte" => "HTML",
        "less" => "CSS", "sass" => "CSS", "csv" | "tsv" | "log" => "Plain Text",
        _ => "Plain Text",
    }
}

// ---------- decoding ----------

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OpenedFile {
    pub path: String,
    pub name: String,
    /// Text normalized to `\n` line endings for the editor.
    pub text: String,
    pub encoding: String,
    /// Display line ending: LF / CRLF / CR / Mixed / None.
    pub line_ending: String,
    /// Line ending written back on save (dominant one; LF if none).
    pub save_line_ending: String,
    pub size_bytes: u64,
    pub line_count: usize,
    pub language: String,
    /// True when some bytes could not be decoded exactly; saving may
    /// change those bytes. The UI warns and suggests Save As UTF-8.
    pub lossy: bool,
}

fn human_size(bytes: u64) -> String {
    if bytes >= 1024 * 1024 {
        format!("{:.1} MB", bytes as f64 / (1024.0 * 1024.0))
    } else if bytes >= 1024 {
        format!("{:.1} KB", bytes as f64 / 1024.0)
    } else {
        format!("{bytes} B")
    }
}

/// Count LF / CRLF / CR endings. Returns (display, save) labels.
pub fn detect_line_endings(raw: &str) -> (String, String) {
    let bytes = raw.as_bytes();
    let (mut lf, mut crlf, mut cr) = (0usize, 0usize, 0usize);
    let mut i = 0;
    while i < bytes.len() {
        match bytes[i] {
            b'\r' => {
                if i + 1 < bytes.len() && bytes[i + 1] == b'\n' {
                    crlf += 1;
                    i += 1;
                } else {
                    cr += 1;
                }
            }
            b'\n' => lf += 1,
            _ => {}
        }
        i += 1;
    }
    let kinds = [lf > 0, crlf > 0, cr > 0].iter().filter(|b| **b).count();
    if kinds == 0 {
        return (EOL_NONE.into(), EOL_LF.into());
    }
    // Dominant ending wins for saving; ties prefer CRLF > LF > CR so a
    // mostly-Windows file stays Windows.
    let save = if crlf >= lf && crlf >= cr {
        EOL_CRLF
    } else if lf >= cr {
        EOL_LF
    } else {
        EOL_CR
    };
    let display = if kinds > 1 {
        EOL_MIXED
    } else if crlf > 0 {
        EOL_CRLF
    } else if cr > 0 {
        EOL_CR
    } else {
        EOL_LF
    };
    (display.into(), save.into())
}

pub fn normalize_newlines(raw: &str) -> String {
    raw.replace("\r\n", "\n").replace('\r', "\n")
}

fn decode_utf16(bytes: &[u8], big_endian: bool) -> (String, bool) {
    let mut units: Vec<u16> = Vec::with_capacity(bytes.len() / 2);
    let mut chunks = bytes.chunks_exact(2);
    for c in &mut chunks {
        units.push(if big_endian {
            u16::from_be_bytes([c[0], c[1]])
        } else {
            u16::from_le_bytes([c[0], c[1]])
        });
    }
    let mut lossy = !chunks.remainder().is_empty();
    let text: String = char::decode_utf16(units.into_iter())
        .map(|r| match r {
            Ok(c) => c,
            Err(_) => {
                lossy = true;
                '\u{fffd}'
            }
        })
        .collect();
    (text, lossy)
}

fn euckr_trail_index(trail: u8) -> Option<usize> {
    match trail {
        0x41..=0x7e => Some((trail - 0x41) as usize),
        0x80..=0xfe => Some(62 + (trail - 0x80) as usize),
        _ => None,
    }
}

fn decode_euckr(bytes: &[u8]) -> (String, bool) {
    let mut out = String::with_capacity(bytes.len());
    let mut lossy = false;
    let mut i = 0;
    while i < bytes.len() {
        let b = bytes[i];
        if b < 0x80 {
            out.push(b as char);
            i += 1;
            continue;
        }
        if (0x81..=0xfe).contains(&b) && i + 1 < bytes.len() {
            if let Some(ti) = euckr_trail_index(bytes[i + 1]) {
                let cp = euckr::EUCKR_TABLE[(b as usize - 0x81) * 189 + ti];
                if cp != 0 {
                    if let Some(c) = char::from_u32(cp as u32) {
                        out.push(c);
                        i += 2;
                        continue;
                    }
                }
            }
        }
        lossy = true;
        out.push('\u{fffd}');
        i += 1;
    }
    (out, lossy)
}

/// Decode raw bytes. Returns (text, encoding label, lossy).
/// Detection order: BOM (UTF-8 / UTF-16 LE / BE) -> valid UTF-8 ->
/// EUC-KR if it decodes cleanly -> Latin-1 (byte-preserving fallback).
pub fn decode_bytes(bytes: &[u8]) -> (String, String, bool) {
    if bytes.starts_with(&[0xef, 0xbb, 0xbf]) {
        return match std::str::from_utf8(&bytes[3..]) {
            Ok(s) => (s.to_string(), ENC_UTF8_BOM.into(), false),
            Err(_) => (
                String::from_utf8_lossy(&bytes[3..]).into_owned(),
                ENC_UTF8_BOM.into(),
                true,
            ),
        };
    }
    if bytes.starts_with(&[0xff, 0xfe]) {
        let (text, lossy) = decode_utf16(&bytes[2..], false);
        return (text, ENC_UTF16_LE.into(), lossy);
    }
    if bytes.starts_with(&[0xfe, 0xff]) {
        let (text, lossy) = decode_utf16(&bytes[2..], true);
        return (text, ENC_UTF16_BE.into(), lossy);
    }
    if let Ok(s) = std::str::from_utf8(bytes) {
        return (s.to_string(), ENC_UTF8.into(), false);
    }
    let (text, lossy) = decode_euckr(bytes);
    if !lossy {
        return (text, ENC_EUCKR.into(), false);
    }
    // Latin-1 maps every byte to U+0000..U+00FF, so a save round-trips
    // the original bytes exactly even though the text may look odd.
    (
        bytes.iter().map(|&b| b as char).collect(),
        ENC_LATIN1.into(),
        false,
    )
}

fn looks_binary(bytes: &[u8]) -> bool {
    bytes[..bytes.len().min(8192)].contains(&0)
}

fn display_name(p: &Path, path: &str) -> String {
    p.file_name()
        .map(|s| s.to_string_lossy().into_owned())
        .unwrap_or_else(|| path.to_string())
}

/// Open one text file. Refuses directories, binary files, and files
/// over the size/line caps with a plain explanation.
pub fn open_file(path: &str) -> Result<OpenedFile, String> {
    let p = Path::new(path);
    let meta = std::fs::metadata(p).map_err(|e| format!("{path}: {e}"))?;
    if meta.is_dir() {
        return Err(format!("{path} is a folder, not a text file."));
    }
    let size = meta.len();
    if size > MAX_FILE_BYTES {
        return Err(format!(
            "{} is {} — OMA-Pad opens text files up to {} ({} lines) so editing stays fast. \
             Split the file or use a large-file viewer for this one.",
            display_name(p, path),
            human_size(size),
            human_size(MAX_FILE_BYTES),
            MAX_LINES
        ));
    }
    let bytes = std::fs::read(p).map_err(|e| format!("{path}: {e}"))?;
    let has_utf16_bom = bytes.starts_with(&[0xff, 0xfe]) || bytes.starts_with(&[0xfe, 0xff]);
    if !has_utf16_bom && looks_binary(&bytes) {
        return Err(format!(
            "{} looks like a binary file (it contains NUL bytes), so OMA-Pad will not open it as text.",
            display_name(p, path)
        ));
    }
    let (raw_text, encoding, lossy) = decode_bytes(&bytes);
    let (line_ending, save_line_ending) = detect_line_endings(&raw_text);
    let text = normalize_newlines(&raw_text);
    let line_count = if text.is_empty() {
        1
    } else {
        text.matches('\n').count() + 1
    };
    if line_count > MAX_LINES {
        return Err(format!(
            "{} has {line_count} lines — OMA-Pad opens up to {MAX_LINES} lines so editing stays fast.",
            display_name(p, path)
        ));
    }
    Ok(OpenedFile {
        path: path.to_string(),
        name: display_name(p, path),
        text,
        encoding,
        line_ending,
        save_line_ending,
        size_bytes: size,
        line_count,
        language: language_for_path(path).to_string(),
        lossy,
    })
}

// ---------- encoding back ----------

fn euckr_encode_map() -> &'static HashMap<char, [u8; 2]> {
    static MAP: OnceLock<HashMap<char, [u8; 2]>> = OnceLock::new();
    MAP.get_or_init(|| {
        let mut map = HashMap::new();
        for lead in 0x81u8..=0xfe {
            for trail in (0x41u8..=0x7e).chain(0x80u8..=0xfe) {
                let ti = euckr_trail_index(trail).unwrap();
                let cp = euckr::EUCKR_TABLE[(lead as usize - 0x81) * 189 + ti];
                if cp != 0 {
                    if let Some(c) = char::from_u32(cp as u32) {
                        map.entry(c).or_insert([lead, trail]);
                    }
                }
            }
        }
        map
    })
}

/// Encode editor text (with `\n` endings) to bytes in `encoding`,
/// applying `save_line_ending` (LF / CRLF / CR; anything else = LF).
pub fn encode_text(text: &str, encoding: &str, save_line_ending: &str) -> Result<Vec<u8>, String> {
    let eol = match save_line_ending {
        EOL_CRLF => "\r\n",
        EOL_CR => "\r",
        _ => "\n",
    };
    let with_eol;
    let body: &str = if eol == "\n" {
        text
    } else {
        with_eol = text.replace('\n', eol);
        &with_eol
    };
    match encoding {
        ENC_UTF8 => Ok(body.as_bytes().to_vec()),
        ENC_UTF8_BOM => {
            let mut out = vec![0xef, 0xbb, 0xbf];
            out.extend_from_slice(body.as_bytes());
            Ok(out)
        }
        ENC_UTF16_LE | ENC_UTF16_BE => {
            let be = encoding == ENC_UTF16_BE;
            let mut out: Vec<u8> = if be {
                vec![0xfe, 0xff]
            } else {
                vec![0xff, 0xfe]
            };
            for unit in body.encode_utf16() {
                out.extend_from_slice(&if be {
                    unit.to_be_bytes()
                } else {
                    unit.to_le_bytes()
                });
            }
            Ok(out)
        }
        ENC_EUCKR => {
            let map = euckr_encode_map();
            let mut out = Vec::with_capacity(body.len());
            for c in body.chars() {
                if (c as u32) < 0x80 {
                    out.push(c as u8);
                } else if let Some(pair) = map.get(&c) {
                    out.extend_from_slice(pair);
                } else {
                    return Err(format!(
                        "Character '{c}' (U+{:04X}) cannot be saved as EUC-KR. \
                         Change the encoding to UTF-8 (Tools menu) and save again.",
                        c as u32
                    ));
                }
            }
            Ok(out)
        }
        ENC_LATIN1 => {
            let mut out = Vec::with_capacity(body.len());
            for c in body.chars() {
                if (c as u32) <= 0xff {
                    out.push(c as u8);
                } else {
                    return Err(format!(
                        "Character '{c}' (U+{:04X}) cannot be saved as Latin-1. \
                         Change the encoding to UTF-8 (Tools menu) and save again.",
                        c as u32
                    ));
                }
            }
            Ok(out)
        }
        other => Err(format!("Unknown encoding: {other}")),
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SaveResult {
    pub path: String,
    pub size_bytes: u64,
}

/// Save text to `path` atomically: write a temp file in the same
/// folder, keep the original permissions, then rename over it.
pub fn save_file(
    path: &str,
    text: &str,
    encoding: &str,
    save_line_ending: &str,
) -> Result<SaveResult, String> {
    let bytes = encode_text(text, encoding, save_line_ending)?;
    let p = Path::new(path);
    let parent = p
        .parent()
        .filter(|d| !d.as_os_str().is_empty())
        .unwrap_or(Path::new("."));
    let tmp = parent.join(format!(".omapad-tmp-{}", std::process::id()));
    std::fs::write(&tmp, &bytes).map_err(|e| format!("{path}: {e}"))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        if let Ok(meta) = std::fs::metadata(p) {
            let _ = std::fs::set_permissions(
                &tmp,
                std::fs::Permissions::from_mode(meta.permissions().mode()),
            );
        }
    }
    if let Err(e) = std::fs::rename(&tmp, p) {
        let _ = std::fs::remove_file(&tmp);
        return Err(format!("{path}: {e}"));
    }
    Ok(SaveResult {
        path: path.to_string(),
        size_bytes: bytes.len() as u64,
    })
}


// ---------- find in files / folder listing ----------
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FolderEntry { pub path: String, pub name: String, pub is_dir: bool }
pub fn list_folder(dir: &str) -> Result<Vec<FolderEntry>, String> {
    let mut out = Vec::new();
    for e in std::fs::read_dir(dir).map_err(|e| format!("{dir}: {e}"))? {
        let e = e.map_err(|e| e.to_string())?;
        let is_dir = e.file_type().map(|t| t.is_dir()).unwrap_or(false);
        out.push(FolderEntry { path: e.path().display().to_string(),
            name: e.file_name().to_string_lossy().into_owned(), is_dir });
    }
    out.sort_by(|a,b| b.is_dir.cmp(&a.is_dir).then(a.name.to_lowercase().cmp(&b.name.to_lowercase())));
    out.truncate(2000);
    Ok(out)
}
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FileMatch { pub path: String, pub line: usize, pub text: String }
fn whole_word_at(hay: &str, start: usize, len: usize) -> bool {
    let before = hay[..start].chars().last();
    let after = hay[start+len..].chars().next();
    let word = |c: Option<char>| c.map(|c| c.is_alphanumeric() || c=='_').unwrap_or(false);
    !word(before) && !word(after)
}
/// Recursive plain-text search (case / whole-word options). Skips
/// VCS/build folders, binary and oversized files; caps results.
pub fn find_in_files(dir: &str, query: &str, case_sensitive: bool, whole_word: bool)
    -> Result<Vec<FileMatch>, String> {
    if query.is_empty() { return Ok(Vec::new()); }
    let needle = if case_sensitive { query.to_string() } else { query.to_lowercase() };
    let mut out = Vec::new();
    let mut stack = vec![PathBuf::from(dir)];
    let mut files = 0usize;
    while let Some(d) = stack.pop() {
        let entries = match std::fs::read_dir(&d) { Ok(e)=>e, Err(_)=>continue };
        for e in entries.flatten() {
            if out.len() >= 1000 || files >= 5000 { return Ok(out); }
            let path = e.path();
            let name = e.file_name().to_string_lossy().to_string();
            if e.file_type().map(|t| t.is_dir()).unwrap_or(false) {
                if !matches!(name.as_str(), ".git"|"target"|"node_modules"|".svn"|"__pycache__") {
                    stack.push(path);
                }
                continue;
            }
            files += 1;
            if e.metadata().map(|m| m.len() > MAX_FILE_BYTES).unwrap_or(true) { continue; }
            let bytes = match std::fs::read(&path) { Ok(b)=>b, Err(_)=>continue };
            if looks_binary(&bytes) && !bytes.starts_with(&[0xff,0xfe]) { continue; }
            let (text, _, _) = decode_bytes(&bytes);
            for (i, line) in text.lines().enumerate() {
                let hay = if case_sensitive { line.to_string() } else { line.to_lowercase() };
                let mut from = 0;
                while let Some(pos) = hay[from..].find(&needle) {
                    let at = from + pos;
                    if !whole_word || whole_word_at(&hay, at, needle.len()) {
                        out.push(FileMatch { path: path.display().to_string(), line: i+1,
                            text: line.trim().chars().take(240).collect() });
                        break;
                    }
                    from = at + needle.len().max(1);
                }
                if out.len() >= 1000 { break; }
            }
        }
    }
    Ok(out)
}
