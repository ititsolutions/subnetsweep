use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum DeviceType {
    Router, Switch, Firewall, Server, Workstation,
    Printer, AccessPoint, Camera, Phone, NAS, Unknown,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SnmpInfo {
    pub sys_name: Option<String>,
    pub sys_descr: Option<String>,
    pub sys_location: Option<String>,
    pub sys_contact: Option<String>,
    pub sys_uptime: Option<String>,
    pub interfaces: Vec<SnmpInterface>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SnmpInterface {
    pub index: u32,
    pub name: String,
    pub description: Option<String>,
    pub mac: Option<String>,
    pub speed: Option<u64>,
    pub admin_status: InterfaceStatus,
    pub oper_status: InterfaceStatus,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum InterfaceStatus { Up, Down, Unknown }

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WmiInfo {
    pub computer_name: Option<String>,
    pub os_name: Option<String>,
    pub os_version: Option<String>,
    pub manufacturer: Option<String>,
    pub model: Option<String>,
    pub cpu_name: Option<String>,
    pub total_memory_gb: Option<f64>,
    pub domain: Option<String>,
    pub logged_users: Vec<String>,
}

/// Extended device info — superset of Advanced IP Scanner output
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscoveredDevice {
    pub ip: String,
    pub subnet: String,             // Which subnet this was found on
    pub mac: Option<String>,
    pub hostname: Option<String>,
    pub netbios_name: Option<String>,
    pub netbios_domain: Option<String>,
    pub dns_name: Option<String>,
    pub vendor: Option<String>,
    pub device_type: DeviceType,
    pub os_guess: Option<String>,
    pub ttl: Option<u8>,            // TTL from ping — helps guess OS
    pub latency_ms: Option<f64>,
    // Port scan results
    pub open_ports: Vec<u16>,
    pub has_rdp: bool,              // Port 3389
    pub has_ssh: bool,              // Port 22
    pub has_http: bool,             // Port 80
    pub has_https: bool,            // Port 443
    pub has_smb: bool,              // Port 445
    pub has_ftp: bool,              // Port 21
    pub has_telnet: bool,           // Port 23
    pub http_title: Option<String>, // Page title from HTTP(S)
    pub shared_folders: Vec<String>,
    // Discovery methods used
    pub discovery_methods: Vec<String>,
    // Rich protocol info
    pub snmp_info: Option<SnmpInfo>,
    pub wmi_info: Option<WmiInfo>,
}

impl DiscoveredDevice {
    pub fn new(ip: String, subnet: String) -> Self {
        Self {
            ip, subnet, mac: None, hostname: None, netbios_name: None,
            netbios_domain: None, dns_name: None, vendor: None,
            device_type: DeviceType::Unknown, os_guess: None, ttl: None,
            latency_ms: None, open_ports: Vec::new(),
            has_rdp: false, has_ssh: false, has_http: false, has_https: false,
            has_smb: false, has_ftp: false, has_telnet: false,
            http_title: None, shared_folders: Vec::new(),
            discovery_methods: Vec::new(), snmp_info: None, wmi_info: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanProgress {
    pub total: usize,
    pub completed: usize,
    pub current_ip: Option<String>,
    pub current_subnet: Option<String>,
    pub phase: ScanPhase,
    pub found: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ScanPhase { Ping, Arp, Ports, NetBios, Http, Snmp, Wmi, Done }

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanConfig {
    pub subnets: Vec<String>,       // Multiple subnets for L3 support
    pub ping: bool,
    pub arp: bool,
    pub port_scan: bool,            // Replaces nmap — built-in port check
    pub netbios: bool,
    pub http_scan: bool,
    pub snmp: bool,
    pub wmi: bool,
    pub snmp_community: String,
    pub snmp_version: u8,
    pub wmi_username: Option<String>,
    pub wmi_password: Option<String>,
    pub timeout_ms: u64,
    pub port_timeout_ms: u64,       // Separate shorter timeout for ports
    pub max_concurrent: usize,
    pub ports_to_scan: Vec<u16>,    // Custom port list (used when port_scan_mode = "list")
    pub port_scan_mode: String,       // "list" | "range"
    pub port_range_start: u16,        // range start (inclusive), used when mode = "range"
    pub port_range_end: u16,          // range end (inclusive), used when mode = "range"
}

impl Default for ScanConfig {
    fn default() -> Self {
        Self {
            subnets: vec!["192.168.1.0/24".to_string()],
            ping: true, arp: true, port_scan: true,
            netbios: true, http_scan: true,
            snmp: false, wmi: false,
            snmp_community: "public".to_string(), snmp_version: 2,
            wmi_username: None, wmi_password: None,
            timeout_ms: 2000, port_timeout_ms: 500,
            max_concurrent: 128,
            // Default ports matching Advanced IP Scanner coverage
            ports_to_scan: vec![
                21, 22, 23, 25, 53, 80, 110, 139, 143, 443,
                445, 3389, 5900, 5985, 5986, 8080, 8443,
            ],
            port_scan_mode: "list".to_string(),
            port_range_start: 1,
            port_range_end: 1024,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkInterface {
    pub name: String,
    pub description: Option<String>,
    pub ip_addresses: Vec<String>,
    pub mac: Option<String>,
    pub is_up: bool,
    pub is_loopback: bool,
}

/// Detected router between subnets
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SubnetInfo {
    pub cidr: String,
    pub gateway: Option<String>,
    pub device_count: usize,
}
