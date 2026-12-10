//! NEXUS desktop shell.
//!
//! The shell starts the local NEXUS service (Node sidecar), waits until it
//! answers on loopback, and then loads that origin in a native window. The UI
//! and the service speak the same HTTP API in the browser and in the desktop
//! build, so there is exactly one data path and one place where SQL lives.

use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::thread;
use std::time::{Duration, Instant};

use tauri::{Emitter, Manager, RunEvent, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

struct ServiceProcess(Mutex<Option<Child>>);

/// Asks the OS for a free loopback port so two windows never collide.
fn pick_port() -> u16 {
    TcpListener::bind("127.0.0.1:0")
        .and_then(|listener| listener.local_addr())
        .map(|address| address.port())
        .unwrap_or(34115)
}

/// Minimal HTTP health probe: no extra dependency, no TLS, loopback only.
fn service_is_ready(port: u16) -> bool {
    let Ok(mut stream) = TcpStream::connect_timeout(
        &format!("127.0.0.1:{port}").parse().expect("valid socket address"),
        Duration::from_millis(250),
    ) else {
        return false;
    };
    let _ = stream.set_read_timeout(Some(Duration::from_millis(600)));
    let request = format!("GET /api/health HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\r\n");
    if stream.write_all(request.as_bytes()).is_err() {
        return false;
    }
    let mut response = String::new();
    let _ = stream.read_to_string(&mut response);
    response.starts_with("HTTP/1.1 200") && response.contains("\"ok\":true")
}

fn sidecar_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let resource_dir = app.path().resource_dir().map_err(|error| error.to_string())?;
    let name = if cfg!(windows) {
        "nexus-server.exe"
    } else {
        "nexus-server"
    };
    // Packaged builds put the sidecar next to the resources; a development
    // build can point at any runner through NEXUS_SIDECAR.
    if let Ok(custom) = std::env::var("NEXUS_SIDECAR") {
        return Ok(PathBuf::from(custom));
    }
    Ok(resource_dir.join(name))
}

fn data_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map(|dir| dir.join("data"))
        .map_err(|error| error.to_string())
}

fn start_service(app: &tauri::AppHandle, port: u16) -> Result<Child, String> {
    let sidecar = sidecar_path(app)?;
    let data = data_dir(app)?;
    std::fs::create_dir_all(&data).map_err(|error| error.to_string())?;

    Command::new(&sidecar)
        .env("PORT", port.to_string())
        .env("NEXUS_HOST", "127.0.0.1")
        .env("NEXUS_DATA_DIR", &data)
        .env("NODE_ENV", "production")
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|error| format!("cannot start {}: {error}", sidecar.display()))
}

fn wait_for_service(port: u16, timeout: Duration) {
    let deadline = Instant::now() + timeout;
    while Instant::now() < deadline {
        if service_is_ready(port) {
            return;
        }
        thread::sleep(Duration::from_millis(150));
    }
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
            match start_service(&handle, port) {
                Ok(child) => {
                    if let Ok(mut slot) = handle.state::<ServiceProcess>().0.lock() {
                        *slot = Some(child);
                    }
                }
                Err(error) => eprintln!("[nexus] {error}"),
            }

            wait_for_service(port, Duration::from_secs(25));

            let url = format!("http://127.0.0.1:{port}");
            WebviewWindowBuilder::new(app, "main", WebviewUrl::External(url.parse()?))
                .title("NEXUS")
                .inner_size(1280.0, 820.0)
                .min_inner_size(980.0, 620.0)
                .center()
                .build()?;

            // Global quick capture. If the desktop environment refuses it, the
            // in-app shortcut (Ctrl/Cmd + Shift + K) still works.
            let _ = handle.global_shortcut().register("CmdOrCtrl+Shift+K");

            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("NEXUS failed to start")
        .run(|app, event| {
            if let RunEvent::Exit = event {
                if let Ok(mut slot) = app.state::<ServiceProcess>().0.lock() {
                    if let Some(mut child) = slot.take() {
                        let _ = child.kill();
                        let _ = child.wait();
                    }
                }
            }
        });
}
