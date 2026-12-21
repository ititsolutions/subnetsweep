use anyhow::Result;
use super::types::*;

pub async fn wmi_query_host(ip: &str, username: Option<&str>, password: Option<&str>) -> Result<WmiInfo> {
    let ip = ip.to_string();
    let username = username.map(String::from);
    let password = password.map(String::from);
    tokio::task::spawn_blocking(move || do_wmi_query(&ip, username.as_deref(), password.as_deref())).await?
}

#[cfg(target_os = "windows")]
fn do_wmi_query(ip: &str, _username: Option<&str>, _password: Option<&str>) -> Result<WmiInfo> {
    use wmi::{COMLibrary, WMIConnection, Variant};
    use std::collections::HashMap;

    let com_lib = COMLibrary::new()?;
    let namespace = format!("\\\\{}\\root\\cimv2", ip);
    let wmi_con = WMIConnection::with_namespace_path(&namespace, com_lib)?;

    let mut info = WmiInfo {
        computer_name: None, os_name: None, os_version: None,
        manufacturer: None, model: None, cpu_name: None,
        total_memory_gb: None, domain: None, logged_users: Vec::new(),
    };

    // Win32_ComputerSystem
    let cs: Vec<HashMap<String, Variant>> = wmi_con
        .raw_query("SELECT Name,Manufacturer,Model,TotalPhysicalMemory,Domain FROM Win32_ComputerSystem")
        .unwrap_or_default();
    if let Some(row) = cs.first() {
        info.computer_name = variant_str(row, "Name");
        info.manufacturer  = variant_str(row, "Manufacturer");
        info.model         = variant_str(row, "Model");
        info.domain        = variant_str(row, "Domain");
        match row.get("TotalPhysicalMemory") {
            Some(Variant::UI8(n)) => { info.total_memory_gb = Some(*n as f64 / 1_073_741_824.0); }
            Some(Variant::UI4(n)) => { info.total_memory_gb = Some(*n as f64 / 1_073_741_824.0); }
            _ => {}
        }
    }

    // Win32_OperatingSystem
    let os: Vec<HashMap<String, Variant>> = wmi_con
        .raw_query("SELECT Caption,Version FROM Win32_OperatingSystem")
        .unwrap_or_default();
    if let Some(row) = os.first() {
        info.os_name    = variant_str(row, "Caption");
        info.os_version = variant_str(row, "Version");
    }

    // Win32_Processor
    let cpu: Vec<HashMap<String, Variant>> = wmi_con
        .raw_query("SELECT Name FROM Win32_Processor")
        .unwrap_or_default();
    if let Some(row) = cpu.first() {
        info.cpu_name = variant_str(row, "Name");
    }

    // Win32_LoggedOnUser
    let users: Vec<HashMap<String, Variant>> = wmi_con
        .raw_query("SELECT Antecedent FROM Win32_LoggedOnUser")
        .unwrap_or_default();
    for row in &users {
        if let Some(u) = variant_str(row, "Antecedent") {
            if let Some(name) = extract_wmi_key(&u, "Name") {
                info.logged_users.push(name);
            }
        }
    }

    Ok(info)
}

#[cfg(target_os = "windows")]
fn variant_str(row: &std::collections::HashMap<String, wmi::Variant>, key: &str) -> Option<String> {
    match row.get(key)? {
        wmi::Variant::String(s) => {
            let t = s.trim().to_string();
            if t.is_empty() { None } else { Some(t) }
        }
        _ => None,
    }
}

#[cfg(target_os = "windows")]
fn extract_wmi_key(s: &str, key: &str) -> Option<String> {
    let search = format!("{}=\"", key);
    let start = s.find(&search)? + search.len();
    let end = s[start..].find('"')? + start;
    Some(s[start..end].to_string())
}

#[cfg(not(target_os = "windows"))]
fn do_wmi_query(_ip: &str, _u: Option<&str>, _p: Option<&str>) -> Result<WmiInfo> {
    Ok(WmiInfo {
        computer_name: None, os_name: None, os_version: None,
        manufacturer: None, model: None, cpu_name: None,
        total_memory_gb: None, domain: None, logged_users: Vec::new(),
    })
}
