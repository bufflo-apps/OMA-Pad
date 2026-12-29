use omapad_core::{
    data_dir, find_in_files, list_folder, load_store, open_file, save_file, save_store, FileMatch,
    FolderEntry, OpenedFile, SaveResult, Settings, Store,
};
use serde::Serialize;
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::sync::{Arc, Mutex};

struct AppState {
    store: Mutex<Store>,
    dir: PathBuf,
    /// Text files passed on the command line (file manager
    /// "Open With"). Opened once at start; nothing else is opened
    /// automatically.
    initial_paths: Vec<String>,
}

#[derive(Serialize, Clone)]
struct StateView {
    settings: Settings,
    data_path: String,
    initial_paths: Vec<String>,
}

fn which(bin: &str) -> bool {
    Command::new("sh")
        .args(["-c", &format!("command -v {bin}")])
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .map(|s| s.success())
        .unwrap_or(false)
}

fn is_arch() -> bool {
    which("pacman") && !which("apt")
}

fn run_cmd(argv: &[String]) -> Result<String, String> {
    if argv.is_empty() {
        return Err("empty command".into());
    }
    match Command::new(&argv[0]).args(&argv[1..]).output() {
        Ok(out) if out.status.success() => Ok(String::from_utf8_lossy(&out.stdout).to_string()),
        Ok(out) => {
            let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
            Err(if err.is_empty() {
                format!("{} exited with {}", argv[0], out.status)
            } else {
                format!("{}: {}", argv[0], err)
            })
        }
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            Err(format!("{} is not installed", argv[0]))
        }
        Err(e) => Err(format!("{}: {e}", argv[0])),
    }
}

fn view(state: &AppState) -> StateView {
    let store = state.store.lock().unwrap();
    StateView {
        settings: store.settings.clone(),
        data_path: state.dir.join("state.json").display().to_string(),
        initial_paths: state.initial_paths.clone(),
    }
}

#[tauri::command]
fn get_state(state: tauri::State<'_, Arc<AppState>>) -> StateView {
    view(&state)
}

#[tauri::command]
fn save_settings(
    state: tauri::State<'_, Arc<AppState>>,
    mut settings: Settings,
) -> Result<StateView, String> {
    settings.normalize();
    {
        let mut store = state.store.lock().unwrap();
        store.settings = settings;
        let _ = save_store(&state.dir, &store);
    }
    Ok(view(&state))
}

#[tauri::command]
async fn open_file_cmd(path: String) -> Result<OpenedFile, String> {
    tauri::async_runtime::spawn_blocking(move || open_file(&path))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn save_file_cmd(
    path: String,
    text: String,
    encoding: String,
    save_line_ending: String,
) -> Result<SaveResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        save_file(&path, &text, &encoding, &save_line_ending)
    })
    .await
    .map_err(|e| e.to_string())?
}

fn picker_start(current: &str) -> String {
    if PathBuf::from(current).is_dir() {
        current.to_string()
    } else {
        std::env::var("HOME").unwrap_or_else(|_| ".".into())
    }
}

fn picker_missing_error() -> String {
    format!(
        "No file picker found (kdialog/zenity). Install one: {}",
        if is_arch() {
            "sudo pacman -S kdialog"
        } else {
            "sudo apt install kdialog"
        }
    )
}

/// Multi-file open picker via kdialog (KDE) or zenity.
/// Empty = user cancelled.
#[tauri::command]
async fn pick_files_cmd(current: String) -> Result<Vec<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let start = picker_start(&current);
        if which("kdialog") {
            return match run_cmd(&[
                "kdialog".into(),
                "--getopenfilename".into(),
                start,
                "*|All files".into(),
                "--multiple".into(),
                "--separate-output".into(),
            ]) {
                Ok(out) => Ok(out
                    .lines()
                    .map(|l| l.trim().to_string())
                    .filter(|l| !l.is_empty())
                    .collect()),
                Err(_) => Ok(Vec::new()),
            };
        }
        if which("zenity") {
            return match run_cmd(&[
                "zenity".into(),
                "--file-selection".into(),
                "--multiple".into(),
                "--separator=\n".into(),
                format!("--filename={start}/"),
            ]) {
                Ok(out) => Ok(out
                    .lines()
                    .map(|l| l.trim().to_string())
                    .filter(|l| !l.is_empty())
                    .collect()),
                Err(_) => Ok(Vec::new()),
            };
        }
        Err(picker_missing_error())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Save-as picker. None = user cancelled. The picker itself asks
/// before overwriting an existing file (kdialog/zenity behaviour).
#[tauri::command]
async fn pick_save_cmd(current: String, suggested_name: String) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let start_dir = picker_start(&current);
        let start = PathBuf::from(&start_dir)
            .join(&suggested_name)
            .display()
            .to_string();
        if which("kdialog") {
            return match run_cmd(&[
                "kdialog".into(),
                "--getsavefilename".into(),
                start,
                "*|All files".into(),
            ]) {
                Ok(out) => {
                    let p = out.trim().to_string();
                    Ok(if p.is_empty() { None } else { Some(p) })
                }
                Err(_) => Ok(None),
            };
        }
        if which("zenity") {
            return match run_cmd(&[
                "zenity".into(),
                "--file-selection".into(),
                "--save".into(),
                "--confirm-overwrite".into(),
                format!("--filename={start}"),
            ]) {
                Ok(out) => {
                    let p = out.trim().to_string();
                    Ok(if p.is_empty() { None } else { Some(p) })
                }
                Err(_) => Ok(None),
            };
        }
        Err(picker_missing_error())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn find_in_files_cmd(dir: String, query: String, case_sensitive: bool, whole_word: bool)
    -> Result<Vec<FileMatch>, String> {
    tauri::async_runtime::spawn_blocking(move || find_in_files(&dir, &query, case_sensitive, whole_word))
        .await.map_err(|e| e.to_string())?
}
#[tauri::command]
async fn list_folder_cmd(dir: String) -> Result<Vec<FolderEntry>, String> {
    tauri::async_runtime::spawn_blocking(move || list_folder(&dir))
        .await.map_err(|e| e.to_string())?
}
#[tauri::command]
fn quit_app(app: tauri::AppHandle) {
    app.exit(0);
}

pub fn run() {
    let dir = data_dir();
    let store = load_store(&dir);
    // Files from the command line (file manager "Open With").
    let initial_paths: Vec<String> = std::env::args()
        .skip(1)
        .filter(|a| !a.starts_with('-'))
        .filter(|a| PathBuf::from(a).is_file())
        .collect();
    let state = Arc::new(AppState {
        store: Mutex::new(store),
        dir,
        initial_paths,
    });
    tauri::Builder::default()
        .manage(state)
        .invoke_handler(tauri::generate_handler![
            get_state,
            save_settings,
            open_file_cmd,
            save_file_cmd,
            pick_files_cmd,
            pick_save_cmd,
            find_in_files_cmd,
            list_folder_cmd,
            quit_app
        ])
        .run(tauri::generate_context!())
        .expect("error while running OMA-Pad");
}
