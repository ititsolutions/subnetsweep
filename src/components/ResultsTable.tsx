import { useState, useMemo } from 'react';
import { Settings2 } from 'lucide-react';
import type { DiscoveredDevice } from '../types';
import { DEVICE_COLORS, DEVICE_LABELS } from '../types';

const ALL_COLUMNS = [
  { key: 'ip', label: 'IP', default: true },
  { key: 'subnet', label: 'Subnet', default: false },
  { key: 'hostname', label: 'Hostname', default: true },
  { key: 'mac', label: 'MAC', default: true },
  { key: 'vendor', label: 'Vendor', default: true },
  { key: 'deviceType', label: 'Type', default: true },
  { key: 'osGuess', label: 'OS', default: false },
  { key: 'ttl', label: 'TTL', default: false },
  { key: 'latencyMs', label: 'Latency', default: false },
  { key: 'services', label: 'Services', default: true },
  { key: 'httpTitle', label: 'HTTP Title', default: false },
  { key: 'openPorts', label: 'Ports', default: true },
  { key: 'discoveryMethods', label: 'Methods', default: false },
];

interface ResultsTableProps {
  devices: DiscoveredDevice[];
  selectedIps: Set<string>;
  onSelectionChange: (ips: Set<string>) => void;
  onDeviceClick: (device: DiscoveredDevice) => void;
  activeDeviceIp: string | null;
  scanning: boolean;
  subnets: string[];
}

export function ResultsTable({
  devices, selectedIps, onSelectionChange, onDeviceClick, activeDeviceIp, scanning, subnets,
}: ResultsTableProps) {
  const [filter, setFilter] = useState('');
  const [hideInactive, setHideInactive] = useState(false);
  const [macOnly, setMacOnly] = useState(false);
  const [sortCol, setSortCol] = useState<string>('ip');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [visibleCols, setVisibleCols] = useState<Set<string>>(
    new Set(ALL_COLUMNS.filter(c => c.default).map(c => c.key))
  );
  const [colPickerOpen, setColPickerOpen] = useState(false);

  const isInactive = (d: DiscoveredDevice) =>
    !d.hostname && !d.netbiosName && !d.mac && d.openPorts.length === 0;

  const filteredDevices = useMemo(() => {
    return devices.filter(d => {
      if (hideInactive && isInactive(d)) return false;
      if (macOnly && !d.mac) return false;
      if (!filter) return true;
      const f = filter.toLowerCase();
      return d.ip.includes(f)
        || (d.hostname || '').toLowerCase().includes(f)
        || (d.mac || '').toLowerCase().includes(f)
        || (d.vendor || '').toLowerCase().includes(f)
        || (d.netbiosName || '').toLowerCase().includes(f)
        || d.subnet.includes(f)
        || (d.httpTitle || '').toLowerCase().includes(f);
    }).sort((a, b) => {
      let va = String((a as any)[sortCol] ?? '');
      let vb = String((b as any)[sortCol] ?? '');
      if (sortCol === 'ip') { va = ip2n(a.ip).toString(); vb = ip2n(b.ip).toString(); }
      const cmp = va.localeCompare(vb, undefined, { numeric: true });
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [devices, filter, hideInactive, macOnly, sortCol, sortDir]);

  const sortDevices = (col: string) => {
    if (sortCol === col) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortCol(col); setSortDir('asc'); }
  };

  const toggleCol = (key: string) => {
    setVisibleCols(prev => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  };

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      {/* Toolbar */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 6,
        padding: '7px 12px', borderBottom: '1px solid var(--border)', flexShrink: 0,
      }}>
        <input
          value={filter}
          onChange={e => setFilter(e.target.value)}
          placeholder="Filter by IP, hostname, vendor..."
          style={{ ...inputStyle, marginBottom: 0, flex: 1, fontSize: 11 }}
        />
        <span style={{ fontSize: 11, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
          {filteredDevices.length} devices
        </span>
        {devices.length > 0 && (
          <>
            <button
              style={{ ...smallBtn, background: macOnly ? '#059669' : 'var(--input-bg)', color: macOnly ? 'white' : 'var(--text-muted)', borderColor: macOnly ? '#059669' : 'var(--border)' }}
              onClick={() => setMacOnly(v => !v)}
              title="Show only devices with a resolved MAC address"
            >
              MAC only
            </button>
            <button
              style={{ ...smallBtn, background: hideInactive ? '#3b82f6' : 'var(--input-bg)', color: hideInactive ? 'white' : 'var(--text-muted)', borderColor: hideInactive ? '#3b82f6' : 'var(--border)' }}
              onClick={() => setHideInactive(v => !v)}
            >
              {hideInactive ? 'Active only' : 'Show all'}
            </button>
            <button style={smallBtn} onClick={() => onSelectionChange(new Set(filteredDevices.map(d => d.ip)))}>All</button>
            <button style={smallBtn} onClick={() => onSelectionChange(new Set())}>None</button>
          </>
        )}
        <div style={{ position: 'relative' }}>
          <button style={smallBtn} onClick={() => setColPickerOpen(v => !v)} title="Choose columns">
            <Settings2 size={13} />
          </button>
          {colPickerOpen && (
            <div style={{
              position: 'absolute', right: 0, top: '100%', marginTop: 4, zIndex: 10,
              background: 'var(--panel-bg)', border: '1px solid var(--border)', borderRadius: 6,
              padding: 8, width: 160, boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
            }}>
              {ALL_COLUMNS.map(c => (
                <label key={c.key} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, padding: '2px 0', cursor: 'pointer' }}>
                  <input type="checkbox" checked={visibleCols.has(c.key)} onChange={() => toggleCol(c.key)} />
                  {c.label}
                </label>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Table */}
      <div style={{ flex: 1, overflowY: 'auto', overflowX: 'auto' }}>
        {devices.length === 0 && !scanning && (
          <div style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: 12, padding: '60px 20px' }}>
            Configure subnets and click "Start Scan", or load a previous scan from History.
          </div>
        )}
        {scanning && devices.length === 0 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--text-muted)', fontSize: 12, padding: 20 }}>
            <div style={spinner} /> Scanning {subnets.join(', ')}...
          </div>
        )}
        {filteredDevices.length > 0 && (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
            <thead style={{ position: 'sticky', top: 0, background: 'var(--panel-bg)', zIndex: 1 }}>
              <tr>
                <th style={th}>
                  <input
                    type="checkbox"
                    checked={filteredDevices.length > 0 && filteredDevices.every(d => selectedIps.has(d.ip))}
                    onChange={e => onSelectionChange(e.target.checked ? new Set(filteredDevices.map(d => d.ip)) : new Set())}
                  />
                </th>
                {visibleCols.has('ip') && <ThSort col="ip" label="IP" sortCol={sortCol} sortDir={sortDir} onClick={sortDevices} />}
                {visibleCols.has('subnet') && <ThSort col="subnet" label="Subnet" sortCol={sortCol} sortDir={sortDir} onClick={sortDevices} />}
                {visibleCols.has('hostname') && <ThSort col="hostname" label="Hostname" sortCol={sortCol} sortDir={sortDir} onClick={sortDevices} />}
                {visibleCols.has('mac') && <ThSort col="mac" label="MAC" sortCol={sortCol} sortDir={sortDir} onClick={sortDevices} />}
                {visibleCols.has('vendor') && <ThSort col="vendor" label="Vendor" sortCol={sortCol} sortDir={sortDir} onClick={sortDevices} />}
                {visibleCols.has('deviceType') && <ThSort col="deviceType" label="Type" sortCol={sortCol} sortDir={sortDir} onClick={sortDevices} />}
                {visibleCols.has('osGuess') && <ThSort col="osGuess" label="OS" sortCol={sortCol} sortDir={sortDir} onClick={sortDevices} />}
                {visibleCols.has('ttl') && <ThSort col="ttl" label="TTL" sortCol={sortCol} sortDir={sortDir} onClick={sortDevices} />}
                {visibleCols.has('latencyMs') && <ThSort col="latencyMs" label="Latency" sortCol={sortCol} sortDir={sortDir} onClick={sortDevices} />}
                {visibleCols.has('services') && <th style={th}>Services</th>}
                {visibleCols.has('httpTitle') && <th style={{ ...th, maxWidth: 160 }}>HTTP Title</th>}
                {visibleCols.has('openPorts') && <th style={th}>Ports</th>}
                {visibleCols.has('discoveryMethods') && <th style={th}>Methods</th>}
              </tr>
            </thead>
            <tbody>
              {filteredDevices.map((d, i) => {
                const colors = DEVICE_COLORS[d.deviceType];
                const isSel = selectedIps.has(d.ip);
                const isActive = activeDeviceIp === d.ip;
                return (
                  <tr
                    key={d.ip}
                    onClick={() => onDeviceClick(d)}
                    style={{
                      background: isSel ? colors.bg : i % 2 === 0 ? 'var(--input-bg)' : 'transparent',
                      cursor: 'pointer',
                      borderLeft: isActive ? '3px solid #3b82f6' : '3px solid transparent',
                    }}
                  >
                    <td style={td}>
                      <input
                        type="checkbox" checked={isSel}
                        onClick={e => e.stopPropagation()}
                        onChange={() => {
                          const n = new Set(selectedIps);
                          n.has(d.ip) ? n.delete(d.ip) : n.add(d.ip);
                          onSelectionChange(n);
                        }}
                      />
                    </td>
                    {visibleCols.has('ip') && <td style={{ ...td, fontFamily: 'monospace', fontWeight: 600, color: colors.text }}>{d.ip}</td>}
                    {visibleCols.has('subnet') && <td style={{ ...td, fontFamily: 'monospace', fontSize: 10 }}>{d.subnet}</td>}
                    {visibleCols.has('hostname') && <td style={{ ...td, maxWidth: 140 }}>{d.hostname || d.netbiosName || <span style={{ color: 'var(--text-muted)' }}>--</span>}</td>}
                    {visibleCols.has('mac') && <td style={{ ...td, fontFamily: 'monospace', fontSize: 10 }}>{d.mac || '--'}</td>}
                    {visibleCols.has('vendor') && <td style={td}>{d.vendor || '--'}</td>}
                    {visibleCols.has('deviceType') && (
                      <td style={td}>
                        <span style={{ fontSize: 10, padding: '2px 6px', borderRadius: 8, background: colors.bg, color: colors.text, border: `1px solid ${colors.border}`, whiteSpace: 'nowrap' }}>
                          {DEVICE_LABELS[d.deviceType]}
                        </span>
                      </td>
                    )}
                    {visibleCols.has('osGuess') && <td style={{ ...td, fontSize: 10 }}>{d.osGuess || '--'}</td>}
                    {visibleCols.has('ttl') && <td style={{ ...td, textAlign: 'right' }}>{d.ttl ?? '--'}</td>}
                    {visibleCols.has('latencyMs') && <td style={{ ...td, textAlign: 'right' }}>{d.latencyMs != null ? `${d.latencyMs.toFixed(0)}ms` : '--'}</td>}
                    {visibleCols.has('services') && (
                      <td style={{ ...td, whiteSpace: 'nowrap' }}>
                        {d.hasRdp    && <Badge label="RDP"    color="#3b82f6" />}
                        {d.hasSsh    && <Badge label="SSH"    color="#22c55e" />}
                        {d.hasHttp   && <Badge label="HTTP"   color="#f97316" />}
                        {d.hasHttps  && <Badge label="HTTPS"  color="#8b5cf6" />}
                        {d.hasSmb    && <Badge label="SMB"    color="#eab308" />}
                        {d.hasFtp    && <Badge label="FTP"    color="#6b7280" />}
                        {d.hasTelnet && <Badge label="TELNET" color="#ef4444" />}
                        {d.openPorts.includes(5900) && <Badge label="VNC"   color="#7c3aed" />}
                        {d.openPorts.includes(5985) && <Badge label="WINRM" color="#0891b2" />}
                      </td>
                    )}
                    {visibleCols.has('httpTitle') && (
                      <td style={{ ...td, maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 10 }} title={d.httpTitle}>
                        {d.httpTitle || '--'}
                      </td>
                    )}
                    {visibleCols.has('openPorts') && (
                      <td style={{ ...td, fontSize: 10, fontFamily: 'monospace', color: 'var(--text-muted)' }}>
                        {d.openPorts.join(' ') || '--'}
                      </td>
                    )}
                    {visibleCols.has('discoveryMethods') && (
                      <td style={{ ...td, fontSize: 10, color: 'var(--text-muted)' }}>
                        {d.discoveryMethods.join(', ') || '--'}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

function ThSort({ col, label, sortCol, sortDir, onClick }: { col: string; label: string; sortCol: string; sortDir: string; onClick: (c: string) => void }) {
  return (
    <th style={{ ...th, cursor: 'pointer', whiteSpace: 'nowrap' }} onClick={() => onClick(col)}>
      {label} {sortCol === col ? (sortDir === 'asc' ? '\u2191' : '\u2193') : ''}
    </th>
  );
}

function Badge({ label, color }: { label: string; color: string }) {
  return (
    <span style={{ fontSize: 8, padding: '1px 4px', borderRadius: 3, background: color + '22', color, border: `1px solid ${color}44`, marginRight: 2, fontWeight: 700 }}>
      {label}
    </span>
  );
}

function ip2n(ip: string): number {
  return ip.split('.').reduce((acc, o) => (acc << 8) + parseInt(o, 10), 0) >>> 0;
}

const inputStyle: React.CSSProperties = { width: '100%', boxSizing: 'border-box' as const, fontSize: 12, padding: '5px 7px', borderRadius: 5, border: '1px solid var(--border)', background: 'var(--input-bg)', color: 'var(--text-primary)', outline: 'none', marginBottom: 8 };
const smallBtn: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, padding: '3px 8px', borderRadius: 5, border: '1px solid var(--border)', background: 'var(--input-bg)', color: 'var(--text-muted)', cursor: 'pointer', whiteSpace: 'nowrap' };
const th: React.CSSProperties = { padding: '6px 8px', textAlign: 'left', fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', borderBottom: '1px solid var(--border)', whiteSpace: 'nowrap' };
const td: React.CSSProperties = { padding: '5px 8px', borderBottom: '1px solid var(--border)', fontSize: 11 };
const spinner: React.CSSProperties = { width: 12, height: 12, border: '2px solid var(--border)', borderTopColor: '#3b82f6', borderRadius: '50%', animation: 'spin 0.7s linear infinite', flexShrink: 0 };
