#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod storage;
use tauri::{Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent};

#[tauri::command]
async fn open_guest(window: WebviewWindow) -> Result<(), String> {
    if window.label() != "main" {
        return Err("Only the operator can open the guest screen".into());
    }
    if let Some(guest) = window.get_webview_window("guest") {
        guest.unminimize().map_err(|e| e.to_string())?;
        return guest.set_focus().map_err(|e| e.to_string());
    }
    let current = window.current_monitor().map_err(|e| e.to_string())?;
    let other = window
        .available_monitors()
        .map_err(|e| e.to_string())?
        .into_iter()
        .find(|m| Some(m.position()) != current.as_ref().map(|c| c.position()));
    let guest = WebviewWindowBuilder::new(
        window.app_handle(),
        "guest",
        WebviewUrl::App("guest.html".into()),
    )
    .title("Photobooth | Guest display")
    .inner_size(900.0, 600.0)
    .min_inner_size(540.0, 400.0)
    .use_https_scheme(true)
    .center()
    .visible(false)
    .build()
    .map_err(|e| e.to_string())?;
    if let Some(monitor) = other {
        if guest.set_position(*monitor.position()).is_ok() {
            let _ = guest.set_fullscreen(true);
        }
    }
    guest.show().map_err(|e| e.to_string())
}

#[tauri::command]
fn guest_fullscreen(window: WebviewWindow, enabled: Option<bool>) -> Result<bool, String> {
    if window.label() != "guest" {
        return Err("Guest screen only".into());
    }
    let active = enabled.unwrap_or(!window.is_fullscreen().map_err(|e| e.to_string())?);
    window.set_fullscreen(active).map_err(|e| e.to_string())?;
    Ok(active)
}

#[tauri::command]
fn session_id() -> u32 {
    std::process::id()
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            open_guest,
            guest_fullscreen,
            session_id,
            storage::settings,
            storage::drive_ready,
            storage::open_album,
            storage::pick_folder,
            storage::save_as,
            storage::write_print,
            storage::list_prints,
            storage::read_print,
            storage::print_link
        ])
        .on_window_event(|window, event| {
            if window.label() == "main" && matches!(event, WindowEvent::Destroyed) {
                window.app_handle().exit(0);
            }
        })
        .run(tauri::generate_context!())
        .expect("Cannot launch the desktop preview");
}
