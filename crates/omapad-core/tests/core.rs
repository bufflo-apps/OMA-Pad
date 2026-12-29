use omapad_core::*;

fn tmpdir(tag: &str) -> std::path::PathBuf {
    let dir = std::env::temp_dir().join(format!("omapad-test-{}-{tag}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    dir
}

#[test]
fn language_by_extension() {
    assert_eq!(language_for_path("/x/main.rs"), "Rust");
    assert_eq!(language_for_path("a.PY"), "Python");
    assert_eq!(language_for_path("app.tsx"), "TypeScript");
    assert_eq!(language_for_path("data.json"), "JSON");
    assert_eq!(language_for_path("page.html"), "HTML");
    assert_eq!(language_for_path("style.css"), "CSS");
    assert_eq!(language_for_path("run.sh"), "Shell");
    assert_eq!(language_for_path("README.md"), "Markdown");
    assert_eq!(language_for_path("Cargo.toml"), "TOML");
    assert_eq!(language_for_path("conf.yaml"), "YAML");
    assert_eq!(language_for_path("main.go"), "Go");
    assert_eq!(language_for_path("q.sql"), "SQL");
    assert_eq!(language_for_path("Dockerfile"), "Shell");
    assert_eq!(language_for_path("notes"), "Plain Text");
    assert_eq!(language_for_path("archive.zip"), "Plain Text");
}

#[test]
fn line_ending_detection() {
    assert_eq!(detect_line_endings("a\nb\n"), ("LF".into(), "LF".into()));
    assert_eq!(
        detect_line_endings("a\r\nb\r\n"),
        ("CRLF".into(), "CRLF".into())
    );
    assert_eq!(detect_line_endings("a\rb\r"), ("CR".into(), "CR".into()));
    assert_eq!(
        detect_line_endings("no newline"),
        ("None".into(), "LF".into())
    );
    // Mixed: display says Mixed, save keeps the dominant ending.
    assert_eq!(
        detect_line_endings("a\r\nb\r\nc\n"),
        ("Mixed".into(), "CRLF".into())
    );
    assert_eq!(
        detect_line_endings("a\nb\nc\r\n"),
        ("Mixed".into(), "LF".into())
    );
    assert_eq!(normalize_newlines("a\r\nb\rc\n"), "a\nb\nc\n");
}

#[test]
fn decode_utf8_and_bom() {
    let (t, enc, lossy) = decode_bytes("hello 한글\n".as_bytes());
    assert_eq!(
        (t.as_str(), enc.as_str(), lossy),
        ("hello 한글\n", "UTF-8", false)
    );
    let mut bom = vec![0xef, 0xbb, 0xbf];
    bom.extend_from_slice(b"hi");
    let (t, enc, _) = decode_bytes(&bom);
    assert_eq!((t.as_str(), enc.as_str()), ("hi", "UTF-8 BOM"));
    // Round trip keeps the BOM.
    assert_eq!(encode_text("hi", "UTF-8 BOM", "LF").unwrap(), bom);
}

#[test]
fn decode_utf16_round_trip() {
    for (enc, bom) in [("UTF-16 LE", [0xff, 0xfe]), ("UTF-16 BE", [0xfe, 0xff])] {
        let bytes = encode_text("한글 abc\n둘째 줄", enc, "CRLF").unwrap();
        assert_eq!(&bytes[..2], &bom);
        let (t, got_enc, lossy) = decode_bytes(&bytes);
        assert_eq!(got_enc, enc);
        assert!(!lossy);
        assert_eq!(t, "한글 abc\r\n둘째 줄");
    }
}

#[test]
fn decode_euckr_round_trip() {
    // "한글 테스트" in EUC-KR bytes.
    let bytes: &[u8] = &[
        0xc7, 0xd1, 0xb1, 0xdb, b' ', 0xc5, 0xd7, 0xbd, 0xba, 0xc6, 0xae, b'\n',
    ];
    let (t, enc, lossy) = decode_bytes(bytes);
    assert_eq!(enc, "EUC-KR");
    assert!(!lossy);
    assert_eq!(t, "한글 테스트\n");
    assert_eq!(encode_text(&t, "EUC-KR", "LF").unwrap(), bytes);
    // A character EUC-KR cannot hold is a clear error, not silent loss.
    assert!(encode_text("emoji 🙂", "EUC-KR", "LF").is_err());
}

#[test]
fn latin1_fallback_preserves_bytes() {
    // 0xFF alone is not UTF-8 and not valid EUC-KR.
    let bytes = b"caf\xe9 \xff\n";
    let (t, enc, lossy) = decode_bytes(bytes);
    assert_eq!(enc, "Latin-1");
    assert!(!lossy);
    assert_eq!(encode_text(&t, "Latin-1", "LF").unwrap(), bytes);
    assert!(encode_text("한", "Latin-1", "LF").is_err());
}

#[test]
fn encode_applies_line_ending() {
    assert_eq!(encode_text("a\nb", "UTF-8", "CRLF").unwrap(), b"a\r\nb");
    assert_eq!(encode_text("a\nb", "UTF-8", "CR").unwrap(), b"a\rb");
    assert_eq!(encode_text("a\nb", "UTF-8", "Mixed").unwrap(), b"a\nb");
    assert!(encode_text("a", "UTF-32", "LF").is_err());
}

#[test]
fn open_and_save_file() {
    let dir = tmpdir("open-save");
    let path = dir.join("note.txt");
    std::fs::write(&path, "one\r\ntwo\r\n").unwrap();
    let opened = open_file(path.to_str().unwrap()).unwrap();
    assert_eq!(opened.text, "one\ntwo\n");
    assert_eq!(opened.encoding, "UTF-8");
    assert_eq!(opened.line_ending, "CRLF");
    assert_eq!(opened.save_line_ending, "CRLF");
    assert_eq!(opened.line_count, 3);
    assert_eq!(opened.language, "Plain Text");

    let saved = save_file(
        path.to_str().unwrap(),
        "one\nTWO\n",
        &opened.encoding,
        &opened.save_line_ending,
    )
    .unwrap();
    assert_eq!(saved.size_bytes, 10);
    assert_eq!(std::fs::read(&path).unwrap(), b"one\r\nTWO\r\n");
    // No temp file left behind.
    assert_eq!(std::fs::read_dir(&dir).unwrap().count(), 1);
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn open_refuses_binary_folder_and_huge() {
    let dir = tmpdir("refuse");
    let bin = dir.join("blob.bin");
    std::fs::write(&bin, b"PK\x03\x04\x00\x00binary").unwrap();
    let err = open_file(bin.to_str().unwrap()).unwrap_err();
    assert!(err.contains("binary"), "{err}");

    let err = open_file(dir.to_str().unwrap()).unwrap_err();
    assert!(err.contains("folder"), "{err}");

    // Sparse file over the cap: refused by size before reading.
    let big = dir.join("big.log");
    let f = std::fs::File::create(&big).unwrap();
    f.set_len(MAX_FILE_BYTES + 1).unwrap();
    drop(f);
    let err = open_file(big.to_str().unwrap()).unwrap_err();
    assert!(err.contains("10.0 MB"), "{err}");

    let err = open_file(dir.join("missing.txt").to_str().unwrap()).unwrap_err();
    assert!(err.contains("missing.txt"), "{err}");
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn open_utf16_file_not_binary() {
    let dir = tmpdir("utf16");
    let path = dir.join("win.txt");
    let bytes = encode_text("hello\nworld", "UTF-16 LE", "CRLF").unwrap();
    std::fs::write(&path, &bytes).unwrap();
    let opened = open_file(path.to_str().unwrap()).unwrap();
    assert_eq!(opened.text, "hello\nworld");
    assert_eq!(opened.encoding, "UTF-16 LE");
    assert_eq!(opened.line_ending, "CRLF");
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn settings_defaults_and_clamp() {
    let mut s = Settings::default();
    assert_eq!(s.theme, "caramel");
    assert_eq!(s.lang, "en");
    s.font_size = 99;
    s.lang = "fr".into();
    s.normalize();
    assert_eq!(s.font_size, 28);
    assert_eq!(s.lang, "en");
    // Old state.json without the new fields still loads.
    let store: Store =
        serde_json::from_str(r#"{"settings":{"theme":"navy","lang":"ko"}}"#).unwrap();
    assert_eq!(store.settings.font_size, 14);
    assert!(!store.settings.word_wrap);
}

#[test]
fn store_round_trip() {
    let dir = tmpdir("store");
    let mut store = Store::default();
    store.settings.lang = "ko".into();
    store.settings.font_size = 16;
    save_store(&dir, &store).unwrap();
    let loaded = load_store(&dir);
    assert_eq!(loaded.settings.lang, "ko");
    assert_eq!(loaded.settings.font_size, 16);
    let _ = std::fs::remove_dir_all(&dir);
}


#[test]
fn find_in_files_and_list_folder() {
    let dir = tmpdir("find");
    std::fs::create_dir_all(dir.join("sub")).unwrap();
    std::fs::create_dir_all(dir.join(".git")).unwrap();
    std::fs::write(dir.join("a.txt"), "Hello world\nhello again\n").unwrap();
    std::fs::write(dir.join("sub/b.rs"), "fn hello() {}\n").unwrap();
    std::fs::write(dir.join(".git/c.txt"), "hello hidden\n").unwrap();
    std::fs::write(dir.join("bin.dat"), [0u8, 1, 2]).unwrap();
    let hits = find_in_files(dir.to_str().unwrap(), "hello", false, false).unwrap();
    assert_eq!(hits.len(), 3, "{hits:?}");
    let whole = find_in_files(dir.to_str().unwrap(), "hell", false, true).unwrap();
    assert_eq!(whole.len(), 0);
    let entries = list_folder(dir.to_str().unwrap()).unwrap();
    assert!(entries[0].is_dir);
    assert!(entries.iter().any(|e| e.name == "a.txt"));
    assert_eq!(language_for_path("x.php"), "PHP");
    assert_eq!(language_for_path("x.kt"), "Kotlin");
}
