import { useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { X, Copy, ChevronDown, ChevronRight, Radio } from 'lucide-react';
import type { DiscoveredDevice } from '../types';
import { DEVICE_COLORS, DEVICE_LABELS } from '../types';

const PORT_NAMES: Record<number, string> = {
  21: 'FTP', 22: 'SSH', 23: 'Telnet', 25: 'SMTP', 53: 'DNS', 80: 'HTTP',
  110: 'POP3', 139: 'NetBIOS', 143: 'IMAP', 443: 'HTTPS', 445: 'SMB',
  3389: 'RDP', 5900: 'VNC', 5985: 'WinRM', 5986: 'WinRM-S',
  8080: 'HTTP-Alt', 8443: 'HTTPS-Alt',
};

interface DeviceDetailPanelProps {
  device: DiscoveredDevice;
  onClose: () => void;
}

export function DeviceDetailPanel({ device, onClose }: DeviceDetailPanelProps) {
  const [snmpOpen, setSnmpOpen] = useState(true);
  const [wmiOpen, setWmiOpen] = useState(true);
  const [wolStatus, setWolStatus] = useState<string | null>(null);

  const colors = DEVICE_COLORS[device.deviceType];

  const sendWol = async () => {
    if (!device.mac) return;
    try {
      await invoke('wake_on_lan', { mac: device.mac });
      setWolStatus('Magic packet sent');
      setTimeout(() => setWolStatus(null), 3000);
    } catch (err) {
      setWolStatus(`Failed: ${err}`);
      setTimeout(() => setWolStatus(null), 5000);
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text).catch(() => {});
  };

  const services = [
    device.hasRdp && 'RDP', device.hasSsh && 'SSH',
    device.hasHttp && 'HTTP', device.hasHttps && 'HTTPS',
    device.hasSmb && 'SMB', device.hasFtp && 'FTP',
    device.hasTelnet && 'Telnet',
    device.openPorts.includes(5900) && 'VNC',
    device.openPorts.includes(5985) && 'WinRM',
  ].filter(Boolean) as string[];

  return (
    <div style={{ width: 300, flexShrink: 0, borderLeft: '1px solid var(--border)', background: 'var(--panel-bg)', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      {/* Header */}
      <div style={{ padding: '10px 14px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 700 }}>Device Detail</div>
        <button style={iconBtn} onClick={onClose}><X size={14} /></button>
      </div>

      {/* Scrollable content */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '12px 14px' }}>

        {/* Identity */}
        <DetailSection title="Identity">
          <div style={{ fontSize: 18, fontFamily: 'monospace', fontWeight: 700, color: colors.text, marginBottom: 6 }}>
            {device.ip}
          </div>
          {(device.hostname || device.netbiosName) && (
            <Field label="Hostname" value={device.hostname || device.netbiosName} />
          )}
          {device.netbiosDomain && <Field label="Domain" value={device.netbiosDomain} />}
          <div style={{ marginBottom: 6 }}>
            <span style={{ fontSize: 10, padding: '2px 8px', borderRadius: 8, background: colors.bg, color: colors.text, border: `1px solid ${colors.border}`, fontWeight: 600 }}>
              {DEVICE_LABELS[device.deviceType]}
            </span>
          </div>
          {device.vendor && <Field label="Vendor" value={device.vendor} />}
          {device.mac && <Field label="MAC" value={device.mac} mono />}
          {device.osGuess && <Field label="OS" value={device.osGuess} />}
          <div style={{ display: 'flex', gap: 12 }}>
            {device.ttl != null && <Field label="TTL" value={String(device.ttl)} inline />}
            {device.latencyMs != null && <Field label="Latency" value={`${device.latencyMs.toFixed(1)}ms`} inline />}
          </div>
        </DetailSection>

        {/* Services */}
        {services.length > 0 && (
          <DetailSection title="Network Services">
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 6 }}>
              {services.map(s => (
                <ServiceBadge key={s} label={s} />
              ))}
            </div>
            {device.httpTitle && <Field label="HTTP Title" value={device.httpTitle} />}
          </DetailSection>
        )}

        {/* Open Ports */}
        {device.openPorts.length > 0 && (
          <DetailSection title="Open Ports">
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
              {device.openPorts.map(p => (
                <span key={p} style={{
                  fontSize: 9, padding: '2px 6px', borderRadius: 4,
                  background: 'var(--badge-bg)', color: 'var(--text-secondary)',
                  border: '1px solid var(--border)', fontFamily: 'monospace',
                }}>
                  {p}{PORT_NAMES[p] ? ` ${PORT_NAMES[p]}` : ''}
                </span>
              ))}
            </div>
          </DetailSection>
        )}

        {/* SNMP Info */}
        {device.snmpInfo && (
          <CollapsibleSection title="SNMP Info" open={snmpOpen} onToggle={() => setSnmpOpen(v => !v)}>
            {device.snmpInfo.sysName && <Field label="sysName" value={device.snmpInfo.sysName} />}
            {device.snmpInfo.sysDescr && <Field label="sysDescr" value={device.snmpInfo.sysDescr} />}
            {device.snmpInfo.sysLocation && <Field label="sysLocation" value={device.snmpInfo.sysLocation} />}
            {device.snmpInfo.sysContact && <Field label="sysContact" value={device.snmpInfo.sysContact} />}
            {device.snmpInfo.sysUptime && <Field label="sysUptime" value={device.snmpInfo.sysUptime} />}
            {device.snmpInfo.interfaces.length > 0 && (
              <div style={{ marginTop: 6 }}>
                <div style={{ fontSize: 9, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 4 }}>INTERFACES</div>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 9 }}>
                  <thead>
                    <tr>
                      <th style={miniTh}>Name</th>
                      <th style={miniTh}>Status</th>
                      <th style={miniTh}>MAC</th>
                      <th style={miniTh}>Speed</th>
                    </tr>
                  </thead>
                  <tbody>
                    {device.snmpInfo.interfaces.map((iface, idx) => (
                      <tr key={idx}>
                        <td style={miniTd}>{iface.name}</td>
                        <td style={miniTd}>
                          <span style={{
                            fontSize: 8, padding: '0 4px', borderRadius: 3,
                            background: iface.operStatus === 'up' ? '#dcfce7' : '#fee2e2',
                            color: iface.operStatus === 'up' ? '#166534' : '#991b1b',
                          }}>
                            {iface.operStatus}
                          </span>
                        </td>
                        <td style={{ ...miniTd, fontFamily: 'monospace' }}>{iface.mac || '--'}</td>
                        <td style={miniTd}>{iface.speed ? `${(iface.speed / 1000000).toFixed(0)}M` : '--'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CollapsibleSection>
        )}

        {/* WMI Info */}
        {device.wmiInfo && (
          <CollapsibleSection title="WMI Info" open={wmiOpen} onToggle={() => setWmiOpen(v => !v)}>
            {device.wmiInfo.computerName && <Field label="Computer" value={device.wmiInfo.computerName} />}
            {device.wmiInfo.osName && <Field label="OS" value={device.wmiInfo.osName} />}
            {device.wmiInfo.osVersion && <Field label="Version" value={device.wmiInfo.osVersion} />}
            {device.wmiInfo.manufacturer && <Field label="Manufacturer" value={device.wmiInfo.manufacturer} />}
            {device.wmiInfo.model && <Field label="Model" value={device.wmiInfo.model} />}
            {device.wmiInfo.cpuName && <Field label="CPU" value={device.wmiInfo.cpuName} />}
            {device.wmiInfo.totalMemoryGb != null && <Field label="RAM" value={`${device.wmiInfo.totalMemoryGb.toFixed(1)} GB`} />}
            {device.wmiInfo.domain && <Field label="Domain" value={device.wmiInfo.domain} />}
            {device.wmiInfo.loggedUsers.length > 0 && (
              <Field label="Logged Users" value={device.wmiInfo.loggedUsers.join(', ')} />
            )}
          </CollapsibleSection>
        )}

        {/* Shared Folders */}
        {device.sharedFolders.length > 0 && (
          <DetailSection title="Shared Folders">
            {device.sharedFolders.map((f, i) => (
              <div key={i} style={{ fontSize: 11, fontFamily: 'monospace', padding: '2px 0' }}>{f}</div>
            ))}
          </DetailSection>
        )}

        {/* Discovery Methods */}
        <DetailSection title="Discovery Methods">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
            {device.discoveryMethods.map(m => (
              <span key={m} style={{
                fontSize: 9, padding: '2px 6px', borderRadius: 4,
                background: 'var(--badge-bg)', color: 'var(--text-secondary)',
                border: '1px solid var(--border)',
              }}>
                {m}
              </span>
            ))}
          </div>
        </DetailSection>

        {/* Actions */}
        <DetailSection title="Actions">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {device.mac && (
              <button style={{ ...actionBtn }} onClick={sendWol}>
                <Radio size={12} /> Wake on LAN
              </button>
            )}
            {wolStatus && (
              <div style={{ fontSize: 10, color: wolStatus.startsWith('Failed') ? '#dc2626' : '#059669' }}>
                {wolStatus}
              </div>
            )}
            <button style={actionBtn} onClick={() => copyToClipboard(device.ip)}>
              <Copy size={12} /> Copy IP
            </button>
            <button style={actionBtn} onClick={() => copyToClipboard(JSON.stringify(device, null, 2))}>
              <Copy size={12} /> Copy JSON
            </button>
          </div>
        </DetailSection>
      </div>
    </div>
  );
}

function DetailSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <div style={{ fontSize: 9, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--text-muted)', marginBottom: 6 }}>
        {title}
      </div>
      {children}
    </div>
  );
}

function CollapsibleSection({ title, open, onToggle, children }: { title: string; open: boolean; onToggle: () => void; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <button
        onClick={onToggle}
        style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 9, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--text-muted)', marginBottom: 6, background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
      >
        {open ? <ChevronDown size={10} /> : <ChevronRight size={10} />}
        {title}
      </button>
      {open && children}
    </div>
  );
}

function Field({ label, value, mono, inline }: { label: string; value?: string; mono?: boolean; inline?: boolean }) {
  if (!value) return null;
  return (
    <div style={{ marginBottom: 4, display: inline ? 'inline-block' : 'block', marginRight: inline ? 12 : 0 }}>
      <span style={{ fontSize: 9, color: 'var(--text-muted)', textTransform: 'uppercase' }}>{label}: </span>
      <span style={{ fontSize: 11, color: 'var(--text-primary)', fontFamily: mono ? 'monospace' : 'inherit' }}>{value}</span>
    </div>
  );
}

function ServiceBadge({ label }: { label: string }) {
  const colorMap: Record<string, string> = {
    RDP: '#3b82f6', SSH: '#22c55e', HTTP: '#f97316', HTTPS: '#8b5cf6',
    SMB: '#eab308', FTP: '#6b7280', Telnet: '#ef4444', VNC: '#7c3aed', WinRM: '#0891b2',
  };
  const color = colorMap[label] || '#6b7280';
  return (
    <span style={{ fontSize: 9, padding: '2px 6px', borderRadius: 4, background: color + '22', color, border: `1px solid ${color}44`, fontWeight: 700 }}>
      {label}
    </span>
  );
}

const iconBtn: React.CSSProperties = { background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', padding: 4, borderRadius: 4 };
const actionBtn: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, padding: '5px 10px', borderRadius: 5, border: '1px solid var(--border)', background: 'var(--input-bg)', color: 'var(--text-primary)', cursor: 'pointer' };
const miniTh: React.CSSProperties = { padding: '3px 4px', textAlign: 'left', fontSize: 8, fontWeight: 700, color: 'var(--text-muted)', borderBottom: '1px solid var(--border)' };
const miniTd: React.CSSProperties = { padding: '3px 4px', borderBottom: '1px solid var(--border)', fontSize: 9 };
