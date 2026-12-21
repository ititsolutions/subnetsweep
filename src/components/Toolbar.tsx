import { invoke } from '@tauri-apps/api/core';
import { useState, useEffect } from 'react';
import {
  Zap, Play, Square, Save, FolderOpen, FileDown, FileJson,
} from 'lucide-react';
import type { DiscoveredDevice, ScanConfig } from '../types';

interface ToolbarProps {
  scanning: boolean;
  devices: DiscoveredDevice[];
  config: ScanConfig;
  selectedIps: Set<string>;
  onStartScan: () => void;
  onStopScan: () => void;
  onSessionLoaded: (data: { config: ScanConfig; devices: DiscoveredDevice[]; name: string }) => void;
}

export function Toolbar({
  scanning, devices, config, selectedIps,
  onStartScan, onStopScan, onSessionLoaded,
}: ToolbarProps) {
  const [version, setVersion] = useState('');
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    invoke<string>('get_app_version').then(setVersion).catch(() => {});
  }, []);

  const showStatus = (msg: string) => {
    setStatus(msg);
    setTimeout(() => setStatus(null), 4000);
  };

  const saveSession = async () => {
    if (devices.length === 0) return;
    const session = JSON.stringify({
      savedAt: new Date().toISOString(),
      name: `${config.subnets.join(', ')} - ${new Date().toLocaleDateString()}`,
      config,
      deviceCount: devices.length,
      devices,
    });
    try {
      const path = await invoke<string>('save_scan_session', { sessionJson: session });
      showStatus(`Session saved: ${path.split(/[\\/]/).pop()}`);
    } catch (err) {
      if (String(err) !== 'Save cancelled') showStatus(`Save failed: ${err}`);
    }
  };

  const loadSession = async () => {
    try {
      const json = await invoke<string>('load_scan_session');
      const data = JSON.parse(json);
      onSessionLoaded({
        config: data.config,
        devices: data.devices,
        name: data.name || 'Loaded session',
      });
      showStatus(`Loaded: ${data.name || 'session'} (${data.devices.length} devices)`);
    } catch (err) {
      if (String(err) !== 'Load cancelled') showStatus(`Load failed: ${err}`);
    }
  };

  const exportCsv = async () => {
    try {
      const devicesJson = JSON.stringify(devices);
      const path = await invoke<string>('export_csv', { devicesJson });
      showStatus(`CSV exported: ${path.split(/[\\/]/).pop()}`);
    } catch (err) {
      if (String(err) !== 'Export cancelled') showStatus(`Export failed: ${err}`);
    }
  };

  const exportJson = async () => {
    try {
      const devicesJson = JSON.stringify(devices);
      const metaJson = JSON.stringify({
        subnets: config.subnets,
        scannedAt: new Date().toISOString(),
        deviceCount: devices.length,
      });
      const path = await invoke<string>('export_json', { devicesJson, scanMetaJson: metaJson });
      showStatus(`JSON exported: ${path.split(/[\\/]/).pop()}`);
    } catch (err) {
      if (String(err) !== 'Export cancelled') showStatus(`Export failed: ${err}`);
    }
  };

  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 6, padding: '6px 14px',
      borderBottom: '1px solid var(--border)', background: 'var(--panel-bg)', flexShrink: 0,
    }}>
      {/* Brand */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginRight: 8 }}>
        <div style={{ padding: 5, borderRadius: 6, background: '#dbeafe' }}>
          <Zap size={16} color="#1d4ed8" />
        </div>
        <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)' }}>SubnetSweep</span>
      </div>

      <Separator />

      {/* Scan control */}
      {scanning ? (
        <ToolBtn icon={<Square size={13} />} label="Stop" onClick={onStopScan} danger />
      ) : (
        <ToolBtn icon={<Play size={13} />} label="Start Scan" onClick={onStartScan} primary />
      )}

      <Separator />

      {/* Session */}
      <ToolBtn icon={<Save size={13} />} label="Save Session" onClick={saveSession} disabled={devices.length === 0} />
      <ToolBtn icon={<FolderOpen size={13} />} label="Load Session" onClick={loadSession} />

      <Separator />

      {/* Export */}
      <ToolBtn icon={<FileDown size={13} />} label="Export CSV" onClick={exportCsv} disabled={devices.length === 0} />
      <ToolBtn icon={<FileJson size={13} />} label="Export JSON" onClick={exportJson} disabled={devices.length === 0} />

      {/* Spacer */}
      <div style={{ flex: 1 }} />

      {/* Status message */}
      {status && (
        <span style={{ fontSize: 11, color: status.includes('failed') || status.includes('Failed') ? '#dc2626' : '#059669', marginRight: 8 }}>
          {status}
        </span>
      )}

      {/* Selection count */}
      {devices.length > 0 && (
        <span style={{ fontSize: 10, color: 'var(--text-muted)', marginRight: 8 }}>
          {selectedIps.size} selected / {devices.length} devices
        </span>
      )}

      {/* Version */}
      {version && (
        <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>v{version}</span>
      )}
    </div>
  );
}

function ToolBtn({ icon, label, onClick, disabled, primary, danger }: {
  icon: React.ReactNode; label: string; onClick: () => void;
  disabled?: boolean; primary?: boolean; danger?: boolean;
}) {
  let bg = 'var(--input-bg)';
  let color = 'var(--text-primary)';
  let border = 'var(--border)';
  if (primary) { bg = '#2563eb'; color = 'white'; border = '#2563eb'; }
  if (danger) { bg = '#dc2626'; color = 'white'; border = '#dc2626'; }

  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={label}
      style={{
        display: 'flex', alignItems: 'center', gap: 5,
        fontSize: 11, fontWeight: 500, padding: '4px 10px', borderRadius: 5,
        border: `1px solid ${border}`, background: bg, color,
        cursor: disabled ? 'default' : 'pointer',
        opacity: disabled ? 0.5 : 1,
        whiteSpace: 'nowrap',
      }}
    >
      {icon} {label}
    </button>
  );
}

function Separator() {
  return <div style={{ width: 1, height: 20, background: 'var(--border)', margin: '0 4px' }} />;
}
