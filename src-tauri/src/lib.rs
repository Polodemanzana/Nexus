//! NEXUS desktop shell (Tauri 2).
//!
//! There is one data path, as in the browser build: the React interface calls
//! the local NEXUS HTTP API, and that service is the only code that touches
//! SQLite and the files on disk.
//!
//! The shell:
//! - starts the service as one self-contained Windows executable (Node SEA),
//!   on a free loopback port, with the user data folder in `%APPDATA%\NEXUS`;
//! - waits until it answers `/api/health`;
//! - opens the interface that is bundled inside the app (no URL is loaded from
//!   the network, no external Node install is used);
//! - stops the service when the app exits, so no orphan process stays behind;
//! - shows a local error page when the service cannot start.

use std::fs::OpenOptions;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::thread;
use std::time::{Duration, Instant};

use tauri::{AppHandle, Emitter, Manager, RunEvent, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

const SIDECAR_WINDOWS: &str = "nexus-server.exe";
const SIDECAR_UNIX: &str = "nexus-server";
const START_TIMEOUT: Duration = Duration::from_secs(30);

/// Holds the service process so it can be killed on exit.
struct ServiceProcess(Mutex<Option<Child>>);

/// Asks the OS for a free loopback port so two copies never collide.
fn pick_port() -> u16 {
    TcpListener::bind("127.0.0.1:0")
        .and_then(|listener| listener.local_addr())
        .map(|address| address.port())
        .unwrap_or(34115)
}

/// Minimal HTTP health probe: no extra dependency, no TLS, loopback only.
fn service_is_ready(port: u16) -> bool {
    let Ok(mut stream) = TcpStream::connect_timeout(
        &format!("127.0.0.1:{port}")
            .parse()
            .expect("valid socket address"),
        Duration::from_millis(400),
    ) else {
        return false;
    };
    let _ = stream.set_read_timeout(Some(Duration::from_millis(800)));
    let request =
        format!("GET /api/health HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\r\n");
    if stream.write_all(request.as_bytes()).is_err() {
        return false;
    }
    let mut response = String::new();
    let _ = stream.read_to_string(&mut response);
    response.starts_with("HTTP/1.1 200") && response.contains("\"ok\":true")
}

/// User data root. Windows: `%APPDATA%\NEXUS`. Never the install folder.
fn data_dir(app: &AppHandle) -> PathBuf {
    if let Ok(custom) = std::env::var("NEXUS_DATA_DIR") {
        if !custom.trim().is_empty() {
            return PathBuf::from(custom);
        }
    }
    if cfg!(windows) {
        if let Ok(appdata) = std::env::var("APPDATA") {
            if !appdata.trim().is_empty() {
                return PathBuf::from(appdata).join("NEXUS");
            }
        }
    }
    app.path()
        .app_data_dir()
        .map(|dir| dir.join("NEXUS"))
        .unwrap_or_else(|_| PathBuf::from(".").join("NEXUS"))
}

/// Files the service can live in, best match first.
fn sidecar_candidates(app: &AppHandle) -> Vec<PathBuf> {
    let name = if cfg!(windows) {
        SIDECAR_WINDOWS
    } else {
        SIDECAR_UNIX
    };
    let mut candidates = Vec::new();

    if let Ok(custom) = std::env::var("NEXUS_SIDECAR") {
        if !custom.trim().is_empty() {
            candidates.push(PathBuf::from(custom));
        }
    }
    // A bundled Tauri app copies external binaries next to the app executable.
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            candidates.push(dir.join(name));
        }
    }
    if let Ok(resources) = app.path().resource_dir() {
        candidates.push(resources.join(name));
    }
    // Development: `npm run sidecar:build` leaves the binary in the repo.
    candidates.push(
        Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("binaries")
            .join(name),
    );

    candidates
}

fn sidecar_path(app: &AppHandle) -> Result<PathBuf, String> {
    let candidates = sidecar_candidates(app);
    for candidate in &candidates {
        if candidate.is_file() {
            return Ok(candidate.clone());
        }
    }
    Err(format!(
        "No se encuentra el servicio local de NEXUS. Se buscó en: {}",
        candidates
            .iter()
            .map(|path| path.display().to_string())
            .collect::<Vec<_>>()
            .join(", ")
    ))
}

fn log_file(data: &Path) -> Stdio {
    let logs = data.join("logs");
    let _ = std::fs::create_dir_all(&logs);
    match OpenOptions::new()
        .create(true)
        .append(true)
        .open(logs.join("nexus-service.log"))
    {
        Ok(file) => Stdio::from(file),
        Err(_) => Stdio::null(),
    }
}

fn start_service(app: &AppHandle, port: u16, data: &Path) -> Result<Child, String> {
    let sidecar = sidecar_path(app)?;
    std::fs::create_dir_all(data)
        .map_err(|error| format!("No se pudo crear {}: {error}", data.display()))?;

    let stdout = log_file(data);
    let stderr = log_file(data);

    let mut command = Command::new(&sidecar);
    command
        .env("PORT", port.to_string())
        .env("NEXUS_HOST", "127.0.0.1")
        .env("NEXUS_DATA_DIR", data)
        .env("NEXUS_DESKTOP", "1")
        .env("NEXUS_PARENT_PID", std::process::id().to_string())
        .env("NODE_ENV", "production")
        .stdin(Stdio::piped())
        .stdout(stdout)
        .stderr(stderr);

    // The sidecar is a console executable (Node SEA). Without this flag,
    // Windows opens a black console window next to the NEXUS window.
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }

    command
        .spawn()
        .map_err(|error| format!("No se pudo iniciar {}: {error}", sidecar.display()))
}

fn wait_for_service(port: u16) -> bool {
    let deadline = Instant::now() + START_TIMEOUT;
    while Instant::now() < deadline {
        if service_is_ready(port) {
            return true;
        }
        thread::sleep(Duration::from_millis(200));
    }
    false
}

fn stop_service(app: &AppHandle) {
    if let Ok(mut slot) = app.state::<ServiceProcess>().0.lock() {
        if let Some(mut child) = slot.take() {
            let _ = child.kill();
            let _ = child.wait();
        }
    }
}

/// JSON string literal for the init scripts, so a path cannot break the script.
fn js_string(value: &str) -> String {
    serde_json::to_string(value).unwrap_or_else(|_| "\"\"".to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let port = pick_port();

    tauri::Builder::default()
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _shortcut, event| {
                    if event.state() == ShortcutState::Pressed {
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.unminimize();
                            let _ = window.show();
                            let _ = window.set_focus();
                            let _ = window.emit("nexus-capture", ());
                        }
                    }
                })
                .build(),
        )
        .manage(ServiceProcess(Mutex::new(None)))
        .setup(move |app| {
            let handle = app.handle().clone();
            let data = data_dir(&handle);

            // `tauri dev` serves the interface from Vite, which proxies the API
            // to the development service. Only a packaged app starts its own.
            if cfg!(debug_assertions) {
                WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                    .title("NEXUS")
                    .inner_size(1280.0, 820.0)
                    .min_inner_size(980.0, 620.0)
                    .center()
                    .build()?;
                let _ = handle.global_shortcut().register("CmdOrCtrl+Shift+K");
                return Ok(());
            }

            let mut failure: Option<String> = None;
            match start_service(&handle, port, &data) {
                Ok(child) => {
                    if let Ok(mut slot) = handle.state::<ServiceProcess>().0.lock() {
                        *slot = Some(child);
                    }
                    if !wait_for_service(port) {
                        failure = Some(format!(
                            "El servicio local no respondió en el puerto {port} después de {} segundos.",
                            START_TIMEOUT.as_secs()
                        ));
                    }
                }
                Err(error) => failure = Some(error),
            }

            let log_path = data.join("logs").join("nexus-service.log");
            match failure {
                Some(reason) => {
                    let script = format!(
                        "window.__NEXUS_ERROR__ = {}; window.__NEXUS_DATA_DIR__ = {}; window.__NEXUS_LOG__ = {};",
                        js_string(&reason),
                        js_string(&data.display().to_string()),
                        js_string(&log_path.display().to_string())
                    );
                    WebviewWindowBuilder::new(app, "main", WebviewUrl::App("desktop-error.html".into()))
                        .title("NEXUS — no se pudo iniciar")
                        .inner_size(760.0, 560.0)
                        .min_inner_size(520.0, 400.0)
                        .center()
                        .devtools(true)
                        .initialization_script(&script)
                        .build()?;
                }
                None => {
                    let script = format!(
                        "window.__NEXUS_API_BASE__ = {}; window.__NEXUS_DESKTOP__ = true;",
                        js_string(&format!("http://127.0.0.1:{port}"))
                    );
                    WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                        .title("NEXUS")
                        .inner_size(1280.0, 820.0)
                        .min_inner_size(980.0, 620.0)
                        .center()
                        .resizable(true)
                        .maximizable(true)
                        // F12 in the installed app: a failing window can be read
                        // instead of showing one flat colour.
                        .devtools(true)
                        .initialization_script(&script)
                        .build()?;
                }
            }

            // Optional global quick capture. If Windows refuses the shortcut,
            // the in-app one (Ctrl + Mayús + K) still works.
            let _ = handle.global_shortcut().register("CmdOrCtrl+Shift+K");

            Ok(())
        })
        .on_window_event(|window, event| {
            if matches!(event, tauri::WindowEvent::Destroyed) {
                stop_service(window.app_handle());
            }
        })
        .build(tauri::generate_context!())
        .expect("NEXUS failed to start")
        .run(|app, event| {
            if let RunEvent::Exit = event {
                stop_service(app);
            }
        });
}
