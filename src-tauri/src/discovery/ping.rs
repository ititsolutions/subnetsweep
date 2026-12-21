use std::net::{IpAddr, SocketAddr};
use std::time::{Duration, Instant};
use anyhow::Result;
use ipnet::IpNet;
use tokio::sync::Semaphore;
use std::sync::Arc;

pub fn subnet_hosts(subnet: &str) -> Result<Vec<IpAddr>> {
    let net: IpNet = subnet.parse()?;
    Ok(match net {
        IpNet::V4(n) => n.hosts().map(IpAddr::V4).collect(),
        IpNet::V6(n) => n.hosts().map(IpAddr::V6).collect(),
    })
}

fn silent_cmd(program: &str) -> tokio::process::Command {
    let mut cmd = tokio::process::Command::new(program);
    #[cfg(target_os = "windows")]
    silent_cmd_windows(&mut cmd);
    cmd
}

#[cfg(target_os = "windows")]
fn silent_cmd_windows(cmd: &mut tokio::process::Command) {
    use std::os::windows::process::CommandExt;
    cmd.creation_flags(0x08000000);
}

/// Ping with TTL extraction — TTL hints at OS type
pub async fn ping_with_ttl(ip: IpAddr, timeout_ms: u64) -> Option<(f64, u8)> {
    let start = Instant::now();

    #[cfg(target_os = "windows")]
    let output = silent_cmd("ping")
        .args(["-n", "1", "-w", &timeout_ms.to_string(), &ip.to_string()])
        .output().await.ok()?;

    #[cfg(not(target_os = "windows"))]
    let output = silent_cmd("ping")
        .args(["-c", "1", "-W", &(timeout_ms / 1000).max(1).to_string(), &ip.to_string()])
        .output().await.ok()?;

    if !output.status.success() { return None; }

    let latency = start.elapsed().as_secs_f64() * 1000.0;
    let stdout = String::from_utf8_lossy(&output.stdout);

    // Windows ping.exe exits 0 for "Reply from <gateway>: Destination host unreachable." and
    // for "TTL expired in transit", so the exit code alone marks every address alive whenever a
    // virtual adapter (Hyper-V firewall, WSL2, VPN) answers on the subnet's behalf. Require a
    // genuine echo reply from the target itself carrying a TTL.
    #[cfg(target_os = "windows")]
    {
        let expect = format!("from {}:", ip);
        let genuine = stdout.lines().any(|l| {
            let ll = l.to_ascii_lowercase();
            (ip.is_ipv6() || ll.contains(&expect)) && ll.contains("ttl=") && !ll.contains("unreachable") && !ll.contains("expired")
        });
        if !genuine { return None; }
    }

    let ttl = parse_ttl(&stdout)?;
    Some((latency, ttl))
}

pub async fn ping_host(ip: IpAddr, timeout_ms: u64) -> Option<f64> {
    ping_with_ttl(ip, timeout_ms).await.map(|(l, _)| l)
}

fn parse_ttl(output: &str) -> Option<u8> {
    // Windows: "TTL=64" Linux: "ttl=64"
    for part in output.split_whitespace() {
        let lower = part.to_lowercase();
        if let Some(val) = lower.strip_prefix("ttl=") {
            if let Ok(n) = val.trim_end_matches(|c: char| !c.is_ascii_digit()).parse::<u8>() {
                return Some(n);
            }
        }
    }
    None
}

/// Guess OS from TTL value
pub fn guess_os_from_ttl(ttl: u8) -> &'static str {
    match ttl {
        0        => "Unknown",
        1..=64   => "Linux/Unix",
        65..=128 => "Windows",
        129..=255 => "Network OS",  // Could be any vendor — router, switch, AP, printer, UPS
    }
}

pub async fn ping_sweep(subnet: &str, timeout_ms: u64, max_concurrent: usize)
    -> Result<Vec<(IpAddr, f64, u8)>>
{
    let hosts = subnet_hosts(subnet)?;
    let sem = Arc::new(Semaphore::new(max_concurrent));
    let mut handles = Vec::new();

    for ip in hosts {
        let sem = sem.clone();
        handles.push(tokio::spawn(async move {
            let _p = sem.acquire().await.unwrap();
            let r = ping_with_ttl(ip, timeout_ms).await;
            (ip, r)
        }));
    }

    let mut results = Vec::new();
    for h in handles {
        if let Ok((ip, Some((lat, ttl)))) = h.await {
            results.push((ip, lat, ttl));
        }
    }
    Ok(results)
}

/// ARP lookup for MAC address
pub async fn arp_lookup(ip: &IpAddr) -> Option<String> {
    #[cfg(target_os = "windows")]
    {
        let out = silent_cmd("arp").args(["-a", &ip.to_string()]).output().await.ok()?;
        parse_arp_windows(&String::from_utf8_lossy(&out.stdout), ip)
    }
    #[cfg(not(target_os = "windows"))]
    {
        let out = silent_cmd("arp").args(["-n", &ip.to_string()]).output().await.ok()?;
        parse_arp_linux(&String::from_utf8_lossy(&out.stdout))
    }
}

#[cfg(target_os = "windows")]
fn parse_arp_windows(output: &str, ip: &IpAddr) -> Option<String> {
    let ip_str = ip.to_string();
    for line in output.lines() {
        if line.trim_start().starts_with(&ip_str) {
            let parts: Vec<&str> = line.split_whitespace().collect();
            if parts.len() >= 2 {
                let mac = parts[1].replace('-', ":");
                if mac.len() == 17 { return Some(mac.to_uppercase()); }
            }
        }
    }
    None
}

#[cfg(not(target_os = "windows"))]
fn parse_arp_linux(output: &str) -> Option<String> {
    use regex::Regex;
    let re = Regex::new(r"([0-9A-Fa-f]{2}[:-]){5}([0-9A-Fa-f]{2})").ok()?;
    re.find(output).map(|m| m.as_str().to_uppercase())
}

/// DNS hostname resolution
pub async fn resolve_hostname(ip: &IpAddr) -> Option<String> {
    let ip_clone = *ip;
    tokio::task::spawn_blocking(move || dns_lookup::lookup_addr(&ip_clone).ok())
        .await.ok().flatten()
        .filter(|h| !h.is_empty() && h != &ip_clone.to_string())
}

/// NetBIOS name resolution (Windows `nbtstat -A`)
pub async fn netbios_lookup(ip: &IpAddr) -> Option<(String, String)> {
    #[cfg(target_os = "windows")]
    {
        let out = silent_cmd("nbtstat")
            .args(["-A", &ip.to_string()])
            .output().await.ok()?;
        parse_nbtstat(&String::from_utf8_lossy(&out.stdout))
    }
    #[cfg(not(target_os = "windows"))]
    { None }
}

fn parse_nbtstat(output: &str) -> Option<(String, String)> {
    // Parse: "COMPUTERNAME      <00>  UNIQUE   Registered"
    let mut name = None;
    let mut domain = None;
    for line in output.lines() {
        let parts: Vec<&str> = line.split_whitespace().collect();
        if parts.len() >= 3 {
            if parts[1] == "<00>" && parts[2] == "UNIQUE" {
                name = Some(parts[0].to_string());
            }
            if parts[1] == "<00>" && parts[2] == "GROUP" {
                domain = Some(parts[0].to_string());
            }
        }
    }
    name.map(|n| (n, domain.unwrap_or_default()))
}

/// TCP port check — returns true if port is open
pub async fn check_port(ip: IpAddr, port: u16, timeout_ms: u64) -> bool {
    let addr = SocketAddr::new(ip, port);
    let timeout = Duration::from_millis(timeout_ms);
    tokio::time::timeout(timeout, tokio::net::TcpStream::connect(addr))
        .await
        .map(|r| r.is_ok())
        .unwrap_or(false)
}

/// Scan multiple ports concurrently, return open ones
pub async fn port_scan(ip: IpAddr, ports: &[u16], timeout_ms: u64) -> Vec<u16> {
    let mut handles = Vec::new();
    for &port in ports {
        handles.push(tokio::spawn(async move {
            if check_port(ip, port, timeout_ms).await { Some(port) } else { None }
        }));
    }
    let mut open = Vec::new();
    for h in handles {
        if let Ok(Some(p)) = h.await { open.push(p); }
    }
    open.sort();
    open
}

/// Grab HTTP/HTTPS page title
pub async fn http_title(ip: IpAddr, timeout_ms: u64) -> Option<(bool, String)> {
    let timeout = Duration::from_millis(timeout_ms);

    // Try HTTPS first, then HTTP
    for (https, port) in &[(true, 443u16), (false, 80u16)] {
        let scheme = if *https { "https" } else { "http" };
        let url = format!("{}://{}:{}", scheme, ip, port);

        let result = tokio::time::timeout(timeout, async {
            let client = reqwest::Client::builder()
                .danger_accept_invalid_certs(true)
                .timeout(Duration::from_millis(timeout_ms))
                .build().ok()?;
            let resp = client.get(&url).send().await.ok()?;
            let body = resp.text().await.ok()?;
            extract_html_title(&body)
        }).await;

        if let Ok(Some(title)) = result {
            return Some((*https, title));
        }
    }
    None
}

fn extract_html_title(html: &str) -> Option<String> {
    let lower = html.to_lowercase();
    let start = lower.find("<title>")? + 7;
    let end = lower[start..].find("</title>")? + start;
    let title = html[start..end].trim().to_string();
    if title.is_empty() { None } else { Some(title.chars().take(100).collect()) }
}

/// Full IEEE OUI registry (MA-L 24-bit, MA-M 28-bit, MA-S 36-bit), embedded at build time from
/// resources/oui/oui.tsv (regenerate with scripts/fetch-oui.sh). Parsed once on first use.
static OUI_TSV: &str = include_str!("../../resources/oui/oui.tsv");
static OUI_MAP: std::sync::OnceLock<std::collections::HashMap<&'static str, &'static str>> = std::sync::OnceLock::new();

fn oui_map() -> &'static std::collections::HashMap<&'static str, &'static str> {
    OUI_MAP.get_or_init(|| {
        let mut m = std::collections::HashMap::with_capacity(60_000);
        for line in OUI_TSV.lines() {
            if let Some((k, v)) = line.split_once('\t') {
                m.insert(k, v);
            }
        }
        m
    })
}

/// OUI vendor lookup: longest registered prefix wins (36-bit, then 28-bit, then 24-bit).
/// Locally administered MACs (bit 1 of the first octet) are never in the registry.
pub fn lookup_vendor(mac: &str) -> Option<String> {
    let hex: String = mac.chars().filter(|c| c.is_ascii_hexdigit()).collect::<String>().to_uppercase();
    if hex.len() < 6 { return None; }
    if let Ok(first) = u8::from_str_radix(&hex[..2], 16) {
        if first & 0x02 != 0 { return Some("Locally administered".to_string()); }
    }
    let map = oui_map();
    for n in [9usize, 7, 6] {
        if hex.len() >= n {
            if let Some(v) = map.get(&hex[..n]) { return Some((*v).to_string()); }
        }
    }
    lookup_vendor_fallback(&hex[..6])
}

/// Legacy hand-maintained list, kept only as a fallback for the handful of prefixes
/// that predate or are missing from the IEEE CSV export.
fn lookup_vendor_fallback(prefix: &str) -> Option<String> {
    let vendors: &[(&str, &str)] = &[
        ("000C29","VMware"),("005056","VMware"),("001C14","VMware"),("000569","VMware"),
        ("B827EB","Raspberry Pi"),("DCA632","Raspberry Pi"),("E45F01","Raspberry Pi"),
        ("001A2B","Cisco Systems"),("000CF1","Intel"),("001BB1","Cisco Systems"),("0050C2","Cisco Systems"),
        ("AC6462","Apple"),("3C22FB","Apple"),("A8BB50","Apple"),("F8FF37","Apple"),
        ("DC2B2A","Dell"),("F8DB88","Dell"),("18A99B","Dell"),
        ("F8DB88","HP"),("3CA82A","HP"),("805ECB","HP"),("D4BE37","HP"),
        ("080027","VirtualBox"),("0A0027","VirtualBox"),
        ("001C7F","Aruba"),("94B40B","Aruba"),
        ("F81A67","Ubiquiti"),("788A20","Ubiquiti"),("DC9FDB","Ubiquiti"),
        ("B4FBE4","Cisco Meraki"),("E2553A","Cisco Meraki"),
        ("002272","Axis (Camera)"),("ACCC8E","Axis (Camera)"),
        ("001D9E","Hikvision"),("4C6369","Hikvision"),
        ("00E04B","3Com"),("00507F","3Com"),
        ("001497","Xerox"),("000480","Xerox"),
        ("001560","Brother"),("00805F","Brother"),
        ("00A0B8","Epson"),("0026AB","Epson"),
        ("C81450","Synology"),("001132","Synology"),
        ("00118B","QNAP"),("247703","QNAP"),
        ("00226B","Fortinet"),("905C44","Fortinet"),
        ("E4956E","Palo Alto"),
        ("000AE4","Juniper"),("2896A9","Juniper"),
        ("08002B","HP (old)"),
        ("00155D","Microsoft HyperV"),
    ];
    for (oui, vendor) in vendors {
        if prefix.starts_with(oui) { return Some(vendor.to_string()); }
    }
    None
}

/// Wake-on-LAN — send magic packet via UDP broadcast
pub async fn wake_on_lan(mac: &str, broadcast: Option<&str>) -> anyhow::Result<()> {
    // Parse MAC
    let mac_bytes: Vec<u8> = mac.split([':', '-'])
        .filter_map(|s| u8::from_str_radix(s, 16).ok())
        .collect();
    if mac_bytes.len() != 6 {
        return Err(anyhow::anyhow!("Invalid MAC address: {}", mac));
    }
    // Build magic packet: 6 × 0xFF then 16 × MAC
    let mut packet = vec![0xFFu8; 6];
    for _ in 0..16 { packet.extend_from_slice(&mac_bytes); }

    let bcast = broadcast.unwrap_or("255.255.255.255");
    let target = format!("{}:9", bcast);

    let socket = tokio::net::UdpSocket::bind("0.0.0.0:0").await?;
    socket.set_broadcast(true)?;
    socket.send_to(&packet, &target).await?;
    // Send to port 7 as well for compatibility
    socket.send_to(&packet, format!("{}:7", bcast)).await?;
    Ok(())
}

/// Detect default gateway from route table
pub async fn get_default_gateway() -> Option<IpAddr> {
    #[cfg(target_os = "windows")]
    {
        let out = silent_cmd("route").args(["print", "0.0.0.0"]).output().await.ok()?;
        let s = String::from_utf8_lossy(&out.stdout);
        // Look for "0.0.0.0  0.0.0.0  <gateway>"
        for line in s.lines() {
            let parts: Vec<&str> = line.split_whitespace().collect();
            if parts.len() >= 3 && parts[0] == "0.0.0.0" && parts[1] == "0.0.0.0" {
                if let Ok(gw) = parts[2].parse::<IpAddr>() { return Some(gw); }
            }
        }
        None
    }
    #[cfg(not(target_os = "windows"))]
    {
        let out = silent_cmd("ip").args(["route", "show", "default"]).output().await.ok()?;
        let s = String::from_utf8_lossy(&out.stdout);
        for line in s.lines() {
            let parts: Vec<&str> = line.split_whitespace().collect();
            if let Some(pos) = parts.iter().position(|&p| p == "via") {
                if let Some(gw) = parts.get(pos + 1) {
                    if let Ok(ip) = gw.parse::<IpAddr>() { return Some(ip); }
                }
            }
        }
        None
    }
}
