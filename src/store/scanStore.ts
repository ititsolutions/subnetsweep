import { create } from 'zustand';
import type { DiscoveredDevice, ScanConfig, ScanProgress } from '../types';

const DEFAULT_PORTS = [21, 22, 23, 25, 53, 80, 110, 139, 143, 443, 445, 3389, 5900, 5985, 5986, 8080, 8443];

export const DEFAULT_SCAN_CONFIG: ScanConfig = {
  subnets: ['192.168.1.0/24'],
  ping: true, arp: true, portScan: true, netbios: true, httpScan: true,
  snmp: false, wmi: false,
  snmpCommunity: 'public', snmpVersion: 2,
  timeoutMs: 2000, portTimeoutMs: 500, maxConcurrent: 128,
  portsToScan: DEFAULT_PORTS,
  portScanMode: 'list',
  portRangeStart: 1,
  portRangeEnd: 1024,
};

interface ScanStore {
  config: ScanConfig;
  scanning: boolean;
  progress: ScanProgress | null;
  devices: DiscoveredDevice[];
  selectedIps: Set<string>;
  detailDevice: DiscoveredDevice | null;

  setConfig: (c: Partial<ScanConfig>) => void;
  setScanning: (v: boolean) => void;
  setProgress: (v: ScanProgress | null) => void;
  setDevices: (d: DiscoveredDevice[]) => void;
  setSelectedIps: (s: Set<string>) => void;
  setDetailDevice: (d: DiscoveredDevice | null) => void;
  clearResults: () => void;
}

export const useScanStore = create<ScanStore>((set) => ({
  config: DEFAULT_SCAN_CONFIG,
  scanning: false,
  progress: null,
  devices: [],
  selectedIps: new Set(),
  detailDevice: null,

  setConfig: (c) => set((s) => ({ config: { ...s.config, ...c } })),
  setScanning: (v) => set({ scanning: v }),
  setProgress: (v) => set({ progress: v }),
  setDevices: (d) => set({ devices: d }),
  setSelectedIps: (s) => set({ selectedIps: s }),
  setDetailDevice: (d) => set({ detailDevice: d }),
  clearResults: () => set({ devices: [], selectedIps: new Set(), progress: null, detailDevice: null }),
}));
