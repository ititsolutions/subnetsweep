export type DeviceType =
  | 'router' | 'switch' | 'firewall' | 'server' | 'workstation'
  | 'printer' | 'accessPoint' | 'camera' | 'phone' | 'nas' | 'unknown';

export interface SnmpInfo {
  sysName?: string; sysDescr?: string; sysLocation?: string;
  sysContact?: string; sysUptime?: string; interfaces: SnmpInterface[];
}
export interface SnmpInterface {
  index: number; name: string; description?: string; mac?: string; speed?: number;
  adminStatus: 'up' | 'down' | 'unknown'; operStatus: 'up' | 'down' | 'unknown';
}
export interface WmiInfo {
  computerName?: string; osName?: string; osVersion?: string;
  manufacturer?: string; model?: string; cpuName?: string;
  totalMemoryGb?: number; domain?: string; loggedUsers: string[];
}

export interface DiscoveredDevice {
  ip: string;
  subnet: string;
  mac?: string;
  hostname?: string;
  netbiosName?: string;
  netbiosDomain?: string;
  dnsName?: string;
  vendor?: string;
  deviceType: DeviceType;
  osGuess?: string;
  ttl?: number;
  latencyMs?: number;
  openPorts: number[];
  hasRdp: boolean;
  hasSsh: boolean;
  hasHttp: boolean;
  hasHttps: boolean;
  hasSmb: boolean;
  hasFtp: boolean;
  hasTelnet: boolean;
  httpTitle?: string;
  sharedFolders: string[];
  discoveryMethods: string[];
  snmpInfo?: SnmpInfo;
  wmiInfo?: WmiInfo;
}

export interface ScanConfig {
  subnets: string[];
  ping: boolean;
  arp: boolean;
  portScan: boolean;
  netbios: boolean;
  httpScan: boolean;
  snmp: boolean;
  wmi: boolean;
  snmpCommunity: string;
  snmpVersion: number;
  wmiUsername?: string;
  wmiPassword?: string;
  timeoutMs: number;
  portTimeoutMs: number;
  maxConcurrent: number;
  portsToScan: number[];
  portScanMode: 'list' | 'range'; // 'list' = use portsToScan, 'range' = use portRangeStart..portRangeEnd
  portRangeStart: number;          // 1–65535, inclusive
  portRangeEnd: number;            // 1–65535, inclusive, must be >= portRangeStart
}

export interface ScanProgress {
  total: number;
  completed: number;
  currentIp?: string;
  currentSubnet?: string;
  phase: 'ping' | 'arp' | 'ports' | 'netBios' | 'http' | 'snmp' | 'wmi' | 'done';
  found: number;
}

export interface NetworkInterface {
  name: string; description?: string; ipAddresses: string[];
  mac?: string; isUp: boolean; isLoopback: boolean;
}

export const DEVICE_LABELS: Record<DeviceType, string> = {
  router: 'Router', switch: 'Switch', firewall: 'Firewall', server: 'Server',
  workstation: 'Workstation', printer: 'Printer', accessPoint: 'Access Point',
  camera: 'IP Camera', phone: 'Phone / VoIP', nas: 'NAS', unknown: 'Unknown',
};

export const DEVICE_COLORS: Record<DeviceType, { bg: string; border: string; text: string }> = {
  router:      { bg: '#dbeafe', border: '#3b82f6', text: '#1e3a8a' },
  switch:      { bg: '#dcfce7', border: '#22c55e', text: '#14532d' },
  firewall:    { bg: '#fee2e2', border: '#ef4444', text: '#7f1d1d' },
  server:      { bg: '#ede9fe', border: '#8b5cf6', text: '#3b0764' },
  workstation: { bg: '#fef9c3', border: '#eab308', text: '#713f12' },
  printer:     { bg: '#f3f4f6', border: '#9ca3af', text: '#1f2937' },
  accessPoint: { bg: '#e0f2fe', border: '#0ea5e9', text: '#082f49' },
  camera:      { bg: '#fae8ff', border: '#d946ef', text: '#4a044e' },
  phone:       { bg: '#d1fae5', border: '#10b981', text: '#064e3b' },
  nas:         { bg: '#fff7ed', border: '#f97316', text: '#7c2d12' },
  unknown:     { bg: '#f3f4f6', border: '#6b7280', text: '#374151' },
};
