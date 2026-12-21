pub mod nmap;
pub mod ping;
pub mod snmp;
pub mod types;
pub mod wmi;

use anyhow::Result;
use std::net::IpAddr;
use tokio::sync::Semaphore;
use std::sync::Arc;

pub use types::*;

/// Resolve the effective port list from config (expands range mode to a Vec<u16>)
pub fn effective_ports(config: &ScanConfig) -> Vec<u16> {
    if config.port_scan_mode == "range" {
        let start = config.port_range_start.max(1);
        let end   = config.port_range_end.min(65535);
        if start <= end {
            return (start..=end).collect();
        }
    }
    config.ports_to_scan.clone()
}

/// Scan one or more subnets (Layer 3 aware — each subnet scanned in parallel)
pub async fn discover_subnets(
    config: &ScanConfig,
    progress_tx: tokio::sync::mpsc::Sender<ScanProgress>,
) -> Result<Vec<DiscoveredDevice>> {
    let subnets = config.subnets.clone();
    let total_subnets = subnets.len();
    let mut all_devices = Vec::new();

    for (subnet_idx, subnet) in subnets.iter().enumerate() {
        log::info!("Scanning subnet {} ({}/{})", subnet, subnet_idx + 1, total_subnets);
        let devices = scan_single_subnet(subnet, config, &progress_tx).await?;
        all_devices.extend(devices);
    }

    let _ = progress_tx.send(ScanProgress {
        total: all_devices.len(), completed: all_devices.len(),
        current_ip: None, current_subnet: None, phase: ScanPhase::Done, found: all_devices.len(),
    }).await;

    Ok(all_devices)
}

/// Backwards compat alias
pub async fn discover_subnet(
    config: &ScanConfig,
    progress_tx: tokio::sync::mpsc::Sender<ScanProgress>,
) -> Result<Vec<DiscoveredDevice>> {
    discover_subnets(config, progress_tx).await
}

async fn scan_single_subnet(
    subnet: &str,
    config: &ScanConfig,
    progress_tx: &tokio::sync::mpsc::Sender<ScanProgress>,
) -> Result<Vec<DiscoveredDevice>> {
    // Phase 1: Ping sweep
    let _ = progress_tx.send(ScanProgress {
        total: 0, completed: 0, current_ip: None,
        current_subnet: Some(subnet.to_string()), phase: ScanPhase::Ping, found: 0,
    }).await;

    let live = ping::ping_sweep(subnet, config.timeout_ms, config.max_concurrent).await?;
    let total = live.len();
    log::info!("  Ping sweep: {} live hosts in {}", total, subnet);

    if total == 0 { return Ok(vec![]); }

    // Phase 2: Enrich all live hosts concurrently
    let sem = Arc::new(Semaphore::new(config.max_concurrent));
    let mut handles = Vec::new();
    let found_count = Arc::new(std::sync::atomic::AtomicUsize::new(0));

    for (idx, (ip, latency, ttl)) in live.into_iter().enumerate() {
        let sem = sem.clone();
        let config = config.clone();
        let tx = progress_tx.clone();
        let subnet_str = subnet.to_string();
        let found = found_count.clone();

        handles.push(tokio::spawn(async move {
            let _p = sem.acquire().await.unwrap();

            let current_found = found.load(std::sync::atomic::Ordering::Relaxed);
            let _ = tx.send(ScanProgress {
                total, completed: idx, current_ip: Some(ip.to_string()),
                current_subnet: Some(subnet_str.clone()), phase: ScanPhase::Arp,
                found: current_found,
            }).await;

            let device = enrich_host(ip, latency, ttl, &subnet_str, &config).await;
            found.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
            device
        }));
    }

    let mut devices = Vec::new();
    for h in handles {
        if let Ok(d) = h.await { devices.push(d); }
    }

    // Sort by IP
    devices.sort_by(|a, b| {
        let ia: std::net::IpAddr = a.ip.parse().unwrap_or(std::net::IpAddr::V4(std::net::Ipv4Addr::UNSPECIFIED));
        let ib: std::net::IpAddr = b.ip.parse().unwrap_or(std::net::IpAddr::V4(std::net::Ipv4Addr::UNSPECIFIED));
        ia.cmp(&ib)
    });

    Ok(devices)
}

async fn enrich_host(
    ip: IpAddr, latency_ms: f64, ttl: u8, subnet: &str, config: &ScanConfig,
) -> DiscoveredDevice {
    let mut d = DiscoveredDevice::new(ip.to_string(), subnet.to_string());
    d.latency_ms = Some(latency_ms);
    d.ttl = Some(ttl);
    d.os_guess = Some(ping::guess_os_from_ttl(ttl).to_string());
    d.discovery_methods.push("ping".to_string());

    // ARP for MAC address
    if config.arp {
        if let Some(mac) = ping::arp_lookup(&ip).await {
            d.vendor = ping::lookup_vendor(&mac);
            d.mac = Some(mac);
            d.discovery_methods.push("arp".to_string());
        }
    }

    // DNS + NetBIOS (parallel)
    let (dns, netbios) = tokio::join!(
        ping::resolve_hostname(&ip),
        async {
            if config.netbios { ping::netbios_lookup(&ip).await }
            else { None }
        }
    );

    if let Some(h) = dns { d.dns_name = Some(h.clone()); d.hostname = Some(h); }
    if let Some((nb_name, nb_domain)) = netbios {
        d.netbios_name = Some(nb_name.clone());
        if !nb_domain.is_empty() { d.netbios_domain = Some(nb_domain); }
        // NetBIOS name takes priority for display
        if !nb_name.is_empty() { d.hostname = Some(nb_name); }
        d.discovery_methods.push("netbios".to_string());
    }

    // Port scan (built-in) — resolves list or range from config
    if config.port_scan {
        let ports = effective_ports(config);
        if !ports.is_empty() {
            let open = ping::port_scan(ip, &ports, config.port_timeout_ms).await;
            d.has_rdp     = open.contains(&3389);
            d.has_ssh     = open.contains(&22);
            d.has_http    = open.contains(&80);
            d.has_https   = open.contains(&443);
            d.has_smb     = open.contains(&445) || open.contains(&139);
            d.has_ftp     = open.contains(&21);
            d.has_telnet  = open.contains(&23);
            d.open_ports  = open;
            if !d.open_ports.is_empty() {
                d.discovery_methods.push("port-scan".to_string());
            }
        }
    }

    // HTTP title grab
    if config.http_scan && (d.has_http || d.has_https) {
        if let Some((_https, title)) = ping::http_title(ip, config.port_timeout_ms * 3).await {
            d.http_title = Some(title);
            d.discovery_methods.push("http".to_string());
        }
    }

    // SNMP
    if config.snmp {
        match snmp::snmp_query(ip, &config.snmp_community, config.timeout_ms).await {
            Ok(info) => {
                if let Some(ref desc) = info.sys_descr {
                    d.device_type = DeviceType::from_snmp_sys_descr(desc);
                }
                if d.hostname.is_none() { d.hostname = info.sys_name.clone(); }
                d.snmp_info = Some(info);
                d.discovery_methods.push("snmp".to_string());
            }
            Err(e) => log::debug!("SNMP failed for {}: {}", ip, e),
        }
    }

    // WMI
    if config.wmi {
        match wmi::wmi_query_host(&ip.to_string(), config.wmi_username.as_deref(), config.wmi_password.as_deref()).await {
            Ok(info) => {
                if d.hostname.is_none() { d.hostname = info.computer_name.clone(); }
                if info.os_name.as_deref().map(|s| s.contains("Server")).unwrap_or(false) {
                    d.device_type = DeviceType::Server;
                } else if info.os_name.is_some() {
                    d.device_type = DeviceType::Workstation;
                }
                d.wmi_info = Some(info);
                d.discovery_methods.push("wmi".to_string());
            }
            Err(e) => log::debug!("WMI failed for {}: {}", ip, e),
        }
    }

    // Final device type classification from all gathered signals
    if d.device_type == DeviceType::Unknown {
        d.device_type = classify_device(&d);
    }

    d
}

fn classify_device(d: &DiscoveredDevice) -> DeviceType {
    // ── 1. Strong port signals (highest confidence) ──────────────────────────
    // Windows workstation / server: has RDP or SMB, TTL ~128
    if d.has_rdp && d.has_smb {
        return if d.ttl.map(|t| t > 64 && t <= 128).unwrap_or(false) {
            DeviceType::Workstation
        } else {
            DeviceType::Server
        };
    }
    if d.has_rdp {
        return DeviceType::Workstation;
    }
    if d.has_smb && !d.has_rdp {
        return if d.ttl.map(|t| t > 64 && t <= 128).unwrap_or(false) {
            DeviceType::Workstation
        } else {
            DeviceType::Server
        };
    }

    // ── 2. HTTP title (high confidence for specific keywords) ─────────────────
    if let Some(ref title) = d.http_title {
        let tl = title.to_lowercase();
        // Only classify as Router if title explicitly says so
        if tl.contains("router") || tl.contains("default gateway")
            || tl.contains("wireless router") || tl.contains("broadband router") {
            return DeviceType::Router;
        }
        if tl.contains("firewall") || tl.contains("fortigate") || tl.contains("pfsense")
            || tl.contains("sophos") || tl.contains("asa ") {
            return DeviceType::Firewall;
        }
        if tl.contains("managed switch") || tl.contains(" switch") {
            return DeviceType::Switch;
        }
        if tl.contains("access point") || tl.contains("wireless ap") || tl.contains("unifi")
            || tl.contains("aironet") {
            return DeviceType::AccessPoint;
        }
        if tl.contains("camera") || tl.contains("ipcam") || tl.contains("hikvision")
            || tl.contains("dahua") {
            return DeviceType::Camera;
        }
        if tl.contains("diskstation") || tl.contains("qnap") || tl.contains(" nas") {
            return DeviceType::NAS;
        }
        if tl.contains("printer") || tl.contains("print server") || tl.contains("laserjet") {
            return DeviceType::Printer;
        }
        if tl.contains("esxi") || tl.contains("idrac") || tl.contains("ilo")
            || tl.contains("proxmox") || tl.contains("server") {
            return DeviceType::Server;
        }
        // Any web interface without specific match = server/network device
        if d.has_http || d.has_https {
            // TTL 128 = Windows → workstation; TTL 64 = Linux → server
            return if d.ttl.map(|t| t > 64 && t <= 128).unwrap_or(false) {
                DeviceType::Workstation
            } else {
                DeviceType::Server
            };
        }
    }

    // ── 3. Vendor hints — only specific, unambiguous vendors ──────────────────
    if let Some(ref v) = d.vendor {
        let vl = v.to_lowercase();
        // Cameras (very specific OUIs)
        if vl.contains("axis comm") || vl.contains("hikvision") || vl.contains("hanwha")
            || vl.contains("dahua") || vl.contains("avigilon") {
            return DeviceType::Camera;
        }
        // NAS (very specific)
        if vl.contains("synology") || vl.contains("qnap") {
            return DeviceType::NAS;
        }
        // Printers (specific brands)
        if vl.contains("xerox") || vl.contains("brother") || vl.contains("epson")
            || vl.contains("ricoh") || vl.contains("konica") || vl.contains("kyocera") {
            return DeviceType::Printer;
        }
        // Fortinet / Palo Alto are almost exclusively firewalls
        if vl.contains("fortinet") || vl.contains("palo alto networks") {
            return DeviceType::Firewall;
        }
        // Cisco Meraki — primarily APs and switches, not routers
        if vl.contains("meraki") {
            return DeviceType::Switch;
        }
        // Ubiquiti — could be AP or switch; default to AP (most common Ubiquiti deployment)
        if vl.contains("ubiquiti") {
            return DeviceType::AccessPoint;
        }
        // Aruba — APs
        if vl.contains("aruba") {
            return DeviceType::AccessPoint;
        }
        // Generic Cisco / Juniper / HP Networking — cannot tell router vs switch
        // without more info; leave as Unknown so port/TTL logic can decide
    }

    // ── 4. SSH-only Linux/Unix → Server ──────────────────────────────────────
    if d.has_ssh && !d.has_rdp && !d.has_http && !d.has_https {
        if d.ttl.map(|t| t <= 64).unwrap_or(false) {
            return DeviceType::Server;
        }
    }

    // ── 5. HTTP/HTTPS without a title (no body we could parse) ───────────────
    if (d.has_http || d.has_https) && d.http_title.is_none() {
        return if d.ttl.map(|t| t > 64 && t <= 128).unwrap_or(false) {
            DeviceType::Workstation
        } else {
            DeviceType::Server
        };
    }

    // ── 6. TTL 255 with no other signals → generic network device (Unknown) ───
    // Don't assume Router just from TTL — could be switch, AP, printer, UPS, etc.
    // Leave as Unknown so the diagram icon reflects "we don't know"

    DeviceType::Unknown
}

impl DeviceType {
    pub fn from_snmp_sys_descr(descr: &str) -> Self {
        let l = descr.to_lowercase();
        if l.contains("router") || l.contains("ios") || l.contains("junos")
            || l.contains("gateway") { DeviceType::Router }
        else if l.contains("switch") || l.contains("catalyst") { DeviceType::Switch }
        else if l.contains("firewall") || l.contains("fortinet") || l.contains("pfsense")
            || l.contains("asa") { DeviceType::Firewall }
        else if l.contains("windows server") || l.contains("esxi") { DeviceType::Server }
        else if l.contains("windows") { DeviceType::Workstation }
        else if l.contains("printer") || l.contains("laserjet") { DeviceType::Printer }
        else if l.contains("access point") || l.contains("aironet") || l.contains("unifi") { DeviceType::AccessPoint }
        else { DeviceType::Unknown }
    }
}

pub fn get_local_interfaces() -> Vec<NetworkInterface> {
    let ifaces = if_addrs::get_if_addrs().unwrap_or_default();
    let mut map: std::collections::HashMap<String, Vec<String>> = std::collections::HashMap::new();
    for iface in &ifaces {
        map.entry(iface.name.clone()).or_default().push(iface.ip().to_string());
    }
    map.into_iter()
        .filter_map(|(name, ips)| {
            let is_loopback = ifaces.iter().find(|i| i.name == name)
                .map(|i| i.is_loopback()).unwrap_or(false);
            if is_loopback || ips.is_empty() { return None; }
            Some(NetworkInterface {
                name, description: None, ip_addresses: ips, mac: None,
                is_up: true, is_loopback,
            })
        })
        .collect()
}
