import { useState, useEffect, useCallback, useRef } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { Toolbar } from './components/Toolbar';
import { ConfigPanel, type ScanHistoryEntry } from './components/ConfigPanel';
import { ResultsTable } from './components/ResultsTable';
import { DeviceDetailPanel } from './components/DeviceDetailPanel';
import { useScanStore } from './store/scanStore';
import type { DiscoveredDevice, NetworkInterface, ScanProgress, ScanConfig } from './types';

const HISTORY_KEY = 'subnetsweep_scan_history';
const MAX_HISTORY = 20;

function loadHistory(): ScanHistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch { return []; }
}

function saveHistory(entries: ScanHistoryEntry[]) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(entries.slice(0, MAX_HISTORY)));
  } catch {}
}

export default function App() {
  const {
    config, scanning, progress, devices, selectedIps, detailDevice,
    setConfig, setScanning, setProgress, setDevices, setSelectedIps, setDetailDevice,
  } = useScanStore();

  const [interfaces, setInterfaces] = useState<NetworkInterface[]>([]);
  const [history, setHistory] = useState<ScanHistoryEntry[]>(loadHistory);
  const scanAbort = useRef(false);

  // Init: detect local subnet
  useEffect(() => {
    invoke<NetworkInterface[]>('get_local_interfaces').then(setInterfaces).catch(console.error);
    invoke<string | null>('get_default_gateway').then(gw => {
      if (gw) {
        const parts = gw.split('.');
        if (parts.length === 4) {
          const subnet = `${parts[0]}.${parts[1]}.${parts[2]}.0/24`;
          setConfig({ subnets: [subnet] });
        }
      }
    }).catch(console.error);
  }, []);

  // Listen for scan progress events
  useEffect(() => {
    const unlisten = listen<ScanProgress>('scan-progress', e => {
      setProgress(e.payload);
      if (e.payload.phase === 'done') setScanning(false);
    });
    return () => { unlisten.then(fn => fn()); };
  }, []);

  // Start scan
  const startScan = useCallback(async () => {
    if (config.subnets.length === 0) return;
    setScanning(true);
    setProgress(null);
    setDevices([]);
    setSelectedIps(new Set());
    setDetailDevice(null);
    scanAbort.current = false;
    try {
      const result = await invoke<DiscoveredDevice[]>('scan_network', { config });
      setDevices(result);
      setSelectedIps(new Set(result.map(d => d.ip)));
      const entry: ScanHistoryEntry = {
        id: Date.now().toString(),
        name: `Scan ${new Date().toLocaleString()} - ${config.subnets.join(', ')}`,
        scannedAt: new Date().toISOString(),
        subnets: config.subnets,
        deviceCount: result.length,
        devices: result,
        config,
      };
      const updated = [entry, ...history].slice(0, MAX_HISTORY);
      setHistory(updated);
      saveHistory(updated);
    } catch (err) { console.error('Scan failed:', err); }
    finally { setScanning(false); setProgress(null); }
  }, [config, history]);

  const stopScan = useCallback(() => {
    scanAbort.current = true;
    setScanning(false);
  }, []);

  const loadHistoryEntry = useCallback((entry: ScanHistoryEntry) => {
    setDevices(entry.devices);
    setSelectedIps(new Set(entry.devices.map(d => d.ip)));
    setConfig(entry.config);
    setDetailDevice(null);
  }, []);

  const deleteHistoryEntry = useCallback((id: string) => {
    const updated = history.filter(e => e.id !== id);
    setHistory(updated);
    saveHistory(updated);
  }, [history]);

  const handleSessionLoaded = useCallback((data: { config: ScanConfig; devices: DiscoveredDevice[]; name: string }) => {
    setConfig(data.config);
    setDevices(data.devices);
    setSelectedIps(new Set(data.devices.map(d => d.ip)));
    setDetailDevice(null);
  }, []);

  const handleDeviceClick = useCallback((device: DiscoveredDevice) => {
    setDetailDevice(detailDevice?.ip === device.ip ? null : device);
  }, [detailDevice]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', background: 'var(--canvas-bg)' }}>
      <Toolbar
        scanning={scanning}
        devices={devices}
        config={config}
        selectedIps={selectedIps}
        onStartScan={startScan}
        onStopScan={stopScan}
        onSessionLoaded={handleSessionLoaded}
      />
      <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
        <ConfigPanel
          config={config}
          onConfigChange={setConfig}
          interfaces={interfaces}
          scanning={scanning}
          progress={progress}
          onStartScan={startScan}
          onStopScan={stopScan}
          history={history}
          onLoadHistory={loadHistoryEntry}
          onDeleteHistory={deleteHistoryEntry}
        />
        <ResultsTable
          devices={devices}
          selectedIps={selectedIps}
          onSelectionChange={setSelectedIps}
          onDeviceClick={handleDeviceClick}
          activeDeviceIp={detailDevice?.ip || null}
          scanning={scanning}
          subnets={config.subnets}
        />
        {detailDevice && (
          <DeviceDetailPanel
            device={detailDevice}
            onClose={() => setDetailDevice(null)}
          />
        )}
      </div>
      <div style={{
        padding: '4px 14px', borderTop: '1px solid var(--border)', background: 'var(--panel-bg)',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0,
      }}>
        <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>
          {devices.length} devices found
          {selectedIps.size > 0 ? ` | ${selectedIps.size} selected` : ''}
          {config.subnets.length > 0 ? ` | ${config.subnets.join(', ')}` : ''}
        </span>
        <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>
          {scanning ? 'Scanning...' : 'Ready'}
        </span>
      </div>
    </div>
  );
}
