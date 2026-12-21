use anyhow::{Context, Result};
use std::net::IpAddr;
use tokio::process::Command;

fn silent_cmd(program: &str) -> Command {
    let mut cmd = Command::new(program);
    #[cfg(target_os = "windows")]
    silent_cmd_windows(&mut cmd);
    cmd
}

#[cfg(target_os = "windows")]
fn silent_cmd_windows(cmd: &mut Command) {
    use std::os::windows::process::CommandExt;
    cmd.creation_flags(0x08000000);
}

pub async fn nmap_scan_host(ip: IpAddr, timeout_ms: u64) -> Result<NmapResult> {
    let timeout_secs = (timeout_ms / 1000).max(5);
    let output = silent_cmd("nmap")
        .args(["-sS","-O","--osscan-limit","-sV","--top-ports","100",
               "--host-timeout",&format!("{}s",timeout_secs),"-T4","-oX","-",&ip.to_string()])
        .output().await
        .context("Failed to execute nmap - ensure it is installed and in PATH")?;
    parse_nmap_xml(&String::from_utf8_lossy(&output.stdout))
}

pub async fn nmap_ping_scan(subnet: &str) -> Result<Vec<IpAddr>> {
    let output = silent_cmd("nmap")
        .args(["-sn","-T4","-oX","-",subnet])
        .output().await
        .context("Failed to execute nmap ping scan")?;
    parse_nmap_hosts(&String::from_utf8_lossy(&output.stdout))
}

#[derive(Debug)]
pub struct NmapResult {
    pub open_ports: Vec<PortInfo>,
    pub os_guess: Option<String>,
    pub os_accuracy: Option<u8>,
}

#[derive(Debug)]
pub struct PortInfo {
    pub port: u16,
    pub protocol: String,
    pub state: String,
    pub service: Option<String>,
    pub version: Option<String>,
}

fn parse_nmap_xml(xml: &str) -> Result<NmapResult> {
    use quick_xml::events::Event;
    use quick_xml::reader::Reader;

    let mut result = NmapResult { open_ports: Vec::new(), os_guess: None, os_accuracy: None };
    let mut reader = Reader::from_str(xml);
    reader.config_mut().trim_text(true);
    let mut buf = Vec::new();

    loop {
        match reader.read_event_into(&mut buf) {
            Ok(Event::Empty(e)) | Ok(Event::Start(e)) => match e.name().as_ref() {
                b"port" => {
                    result.open_ports.push(PortInfo {
                        port: attr_value(&e,"portid").and_then(|v| v.parse().ok()).unwrap_or(0),
                        protocol: attr_value(&e,"protocol").unwrap_or_default(),
                        state: String::new(), service: None, version: None,
                    });
                }
                b"state" => if let Some(p) = result.open_ports.last_mut() {
                    p.state = attr_value(&e,"state").unwrap_or_default();
                },
                b"service" => if let Some(p) = result.open_ports.last_mut() {
                    p.service = attr_value(&e,"name");
                    let prod = attr_value(&e,"product").unwrap_or_default();
                    let ver = attr_value(&e,"version").unwrap_or_default();
                    if !prod.is_empty() { p.version = Some(format!("{} {}",prod,ver).trim().to_string()); }
                },
                b"osmatch" => if result.os_guess.is_none() {
                    result.os_guess = attr_value(&e,"name");
                    result.os_accuracy = attr_value(&e,"accuracy").and_then(|v| v.parse().ok());
                },
                _ => {}
            },
            Ok(Event::Eof) | Err(_) => break,
            _ => {}
        }
        buf.clear();
    }
    result.open_ports.retain(|p| p.state == "open");
    Ok(result)
}

fn parse_nmap_hosts(xml: &str) -> Result<Vec<IpAddr>> {
    use quick_xml::events::Event;
    use quick_xml::reader::Reader;

    let mut hosts = Vec::new();
    let mut reader = Reader::from_str(xml);
    reader.config_mut().trim_text(true);
    let mut buf = Vec::new();
    let mut in_up = false;

    loop {
        match reader.read_event_into(&mut buf) {
            Ok(Event::Start(e)) if e.name().as_ref() == b"host" => { in_up = true; }
            Ok(Event::Empty(e)) if e.name().as_ref() == b"status" && in_up => {
                if attr_value(&e,"state").as_deref() != Some("up") { in_up = false; }
            }
            Ok(Event::Empty(e)) if e.name().as_ref() == b"address" && in_up => {
                if attr_value(&e,"addrtype").as_deref() == Some("ipv4") {
                    if let Some(a) = attr_value(&e,"addr") {
                        if let Ok(ip) = a.parse() { hosts.push(ip); }
                    }
                }
            }
            Ok(Event::End(e)) if e.name().as_ref() == b"host" => { in_up = false; }
            Ok(Event::Eof) | Err(_) => break,
            _ => {}
        }
        buf.clear();
    }
    Ok(hosts)
}

fn attr_value(e: &quick_xml::events::BytesStart, name: &str) -> Option<String> {
    e.attributes().flatten()
        .find(|a| a.key.as_ref() == name.as_bytes())
        .and_then(|a| String::from_utf8(a.value.to_vec()).ok())
}
