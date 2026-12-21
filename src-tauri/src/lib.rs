use tauri::Manager;

pub mod commands;
pub mod discovery;
pub mod export;
pub mod storage;

pub fn run() {
    env_logger::init();

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_shell::init())
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let window = window.clone();
                tauri::async_runtime::spawn(async move {
                    use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};
                    let confirmed = window.app_handle()
                        .dialog()
                        .message("Are you sure you want to exit SubnetSweep?")
                        .title("Exit SubnetSweep")
                        .buttons(MessageDialogButtons::OkCancelCustom(
                            "Exit".into(),
                            "Cancel".into(),
                        ))
                        .blocking_show();
                    if confirmed {
                        window.destroy().ok();
                    }
                });
            }
        })
        .setup(|_app| {
            #[cfg(debug_assertions)]
            if let Some(window) = _app.get_webview_window("main") {
                window.open_devtools();
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::discovery::scan_network,
            commands::discovery::ping_host,
            commands::discovery::get_local_interfaces,
            commands::discovery::snmp_walk_host,
            commands::discovery::wmi_query_host,
            commands::discovery::nmap_scan,
            commands::discovery::port_scan,
            commands::discovery::get_default_gateway,
            commands::discovery::wake_on_lan,
            commands::export::export_csv,
            commands::export::export_json,
            commands::storage::save_scan_session,
            commands::storage::load_scan_session,
            commands::system::get_app_version,
        ])
        .run(tauri::generate_context!())
        .expect("error while running SubnetSweep");
}
