pub mod discovery {
    use crate::discovery::{self, types::*};
    use tauri::AppHandle;
    use tauri::Emitter;
    use tokio::sync::mpsc;
    use crate::discovery::ping;

    #[tauri::command]
    pub async fn scan_network(
        app: AppHandle,
        config: ScanConfig,
    ) -> Result<Vec<DiscoveredDevice>, String> {
        let (tx, mut rx) = mpsc::channel::<ScanProgress>(64);

        let app_clone = app.clone();
        tokio::spawn(async move {
            while let Some(progress) = rx.recv().await {
                let _ = app_clone.emit("scan-progress", &progress);
            }
        });

        discovery::discover_subnet(&config, tx)
            .await
            .map_err(|e| e.to_string())
    }

    #[tauri::command]
    pub async fn ping_host(ip: String, timeout_ms: u64) -> Result<Option<f64>, String> {
        let addr: std::net::IpAddr = ip.parse().map_err(|e: std::net::AddrParseError| e.to_string())?;
        Ok(discovery::ping::ping_host(addr, timeout_ms).await)
    }

    #[tauri::command]
    pub fn get_local_interfaces() -> Vec<NetworkInterface> {
        discovery::get_local_interfaces()
    }

    #[tauri::command]
    pub async fn snmp_walk_host(
        ip: String,
        community: String,
        timeout_ms: u64,
    ) -> Result<SnmpInfo, String> {
        let addr: std::net::IpAddr = ip.parse().map_err(|e: std::net::AddrParseError| e.to_string())?;
        discovery::snmp::snmp_query(addr, &community, timeout_ms)
            .await
            .map_err(|e| e.to_string())
    }

    #[tauri::command]
    pub async fn wmi_query_host(
        ip: String,
        username: Option<String>,
        password: Option<String>,
    ) -> Result<WmiInfo, String> {
        discovery::wmi::wmi_query_host(&ip, username.as_deref(), password.as_deref())
            .await
            .map_err(|e| e.to_string())
    }

    #[tauri::command]
    pub async fn nmap_scan(ip: String, timeout_ms: u64) -> Result<Vec<u16>, String> {
        let addr: std::net::IpAddr = ip.parse().map_err(|e: std::net::AddrParseError| e.to_string())?;
        let result = discovery::nmap::nmap_scan_host(addr, timeout_ms)
            .await
            .map_err(|e| e.to_string())?;
        Ok(result.open_ports.iter().map(|p| p.port).collect())
    }

    #[tauri::command]
    pub async fn port_scan(ip: String, ports: Vec<u16>, timeout_ms: u64) -> Result<Vec<u16>, String> {
        let addr: std::net::IpAddr = ip.parse().map_err(|e: std::net::AddrParseError| e.to_string())?;
        Ok(ping::port_scan(addr, &ports, timeout_ms).await)
    }

    #[tauri::command]
    pub async fn get_default_gateway() -> Option<String> {
        ping::get_default_gateway().await.map(|ip| ip.to_string())
    }

    #[tauri::command]
    pub async fn wake_on_lan(mac: String, broadcast: Option<String>) -> Result<(), String> {
        ping::wake_on_lan(&mac, broadcast.as_deref())
            .await
            .map_err(|e| e.to_string())
    }
}

pub mod export {
    use tauri_plugin_dialog::DialogExt;

    #[tauri::command]
    pub async fn export_csv(
        app: tauri::AppHandle,
        devices_json: String,
    ) -> Result<String, String> {
        let path = app.dialog()
            .file()
            .add_filter("CSV File", &["csv"])
            .set_file_name("subnetsweep-devices.csv")
            .blocking_save_file();

        let Some(path) = path else {
            return Err("Export cancelled".to_string());
        };

        let devices: Vec<serde_json::Value> = serde_json::from_str(&devices_json)
            .map_err(|e| e.to_string())?;

        let mut csv = String::new();
        csv.push_str("IP,Subnet,Hostname,NetBIOS,MAC,Vendor,Type,OS,TTL,Latency(ms),RDP,SSH,HTTP,HTTPS,SMB,FTP,Telnet,HTTP Title,Open Ports,Discovery Methods\n");

        for d in &devices {
            let field = |key: &str| -> String {
                d.get(key)
                    .and_then(|v| if v.is_null() { None } else { Some(v) })
                    .map(|v| v.as_str().unwrap_or(&v.to_string()).to_string())
                    .unwrap_or_default()
                    .replace('"', "\"\"")
            };
            let bool_field = |key: &str, label: &str| -> String {
                if d.get(key).and_then(|v| v.as_bool()).unwrap_or(false) {
                    label.to_string()
                } else {
                    String::new()
                }
            };
            let ports = d.get("openPorts")
                .and_then(|v| v.as_array())
                .map(|arr| arr.iter().filter_map(|p| p.as_u64()).map(|p| p.to_string()).collect::<Vec<_>>().join(" "))
                .unwrap_or_default();
            let methods = d.get("discoveryMethods")
                .and_then(|v| v.as_array())
                .map(|arr| arr.iter().filter_map(|p| p.as_str()).collect::<Vec<_>>().join(" "))
                .unwrap_or_default();

            csv.push_str(&format!(
                "\"{}\",\"{}\",\"{}\",\"{}\",\"{}\",\"{}\",\"{}\",\"{}\",\"{}\",\"{}\",\"{}\",\"{}\",\"{}\",\"{}\",\"{}\",\"{}\",\"{}\",\"{}\",\"{}\",\"{}\"\n",
                field("ip"), field("subnet"), field("hostname"), field("netbiosName"),
                field("mac"), field("vendor"), field("deviceType"), field("osGuess"),
                field("ttl"), field("latencyMs"),
                bool_field("hasRdp", "RDP"), bool_field("hasSsh", "SSH"),
                bool_field("hasHttp", "HTTP"), bool_field("hasHttps", "HTTPS"),
                bool_field("hasSmb", "SMB"), bool_field("hasFtp", "FTP"),
                bool_field("hasTelnet", "Telnet"),
                field("httpTitle"), ports, methods
            ));
        }

        let path_str = path.to_string();
        std::fs::write(&path_str, csv).map_err(|e| e.to_string())?;
        Ok(path_str)
    }

    #[tauri::command]
    pub async fn export_json(
        app: tauri::AppHandle,
        devices_json: String,
        scan_meta_json: String,
    ) -> Result<String, String> {
        let path = app.dialog()
            .file()
            .add_filter("JSON File", &["json"])
            .set_file_name("subnetsweep-devices.json")
            .blocking_save_file();

        let Some(path) = path else {
            return Err("Export cancelled".to_string());
        };

        let devices: serde_json::Value = serde_json::from_str(&devices_json)
            .map_err(|e| e.to_string())?;
        let meta: serde_json::Value = serde_json::from_str(&scan_meta_json)
            .unwrap_or(serde_json::json!({}));

        let output = serde_json::json!({
            "exportedAt": chrono::Utc::now().to_rfc3339(),
            "exportedBy": "SubnetSweep",
            "version": env!("CARGO_PKG_VERSION"),
            "scan": meta,
            "devices": devices,
        });

        let path_str = path.to_string();
        let json_str = serde_json::to_string_pretty(&output).map_err(|e| e.to_string())?;
        std::fs::write(&path_str, json_str).map_err(|e| e.to_string())?;
        Ok(path_str)
    }
}

pub mod storage {
    use tauri_plugin_dialog::DialogExt;

    #[tauri::command]
    pub async fn save_scan_session(
        app: tauri::AppHandle,
        session_json: String,
    ) -> Result<String, String> {
        let path = app.dialog()
            .file()
            .add_filter("NetScanner Session", &["nsscan"])
            .set_file_name("scan-session.nsscan")
            .blocking_save_file();

        let Some(path) = path else {
            return Err("Save cancelled".to_string());
        };

        let path_str = path.to_string();
        std::fs::write(&path_str, &session_json).map_err(|e| e.to_string())?;
        Ok(path_str)
    }

    #[tauri::command]
    pub async fn load_scan_session(app: tauri::AppHandle) -> Result<String, String> {
        let path = app.dialog()
            .file()
            .add_filter("NetScanner Session", &["nsscan"])
            .blocking_pick_file();

        let Some(path) = path else {
            return Err("Load cancelled".to_string());
        };

        let path_str = path.to_string();
        std::fs::read_to_string(&path_str).map_err(|e| e.to_string())
    }
}

pub mod system {
    #[tauri::command]
    pub fn get_app_version() -> String {
        env!("CARGO_PKG_VERSION").to_string()
    }
}
