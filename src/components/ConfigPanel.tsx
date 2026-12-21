import { useState } from 'react';
import { Plus, Trash2, FolderOpen, ChevronDown, ChevronRight, Search, Clock } from 'lucide-react';
import type { ScanConfig, ScanProgress, NetworkInterface } from '../types';

export interface ScanHistoryEntry {
  id: string;
  name: string;
  scannedAt: string;
  subnets: string[];
  deviceCount: number;
  devices: any[];
  config: ScanConfig;
}

interface ConfigPanelProps {
  config: ScanConfig;
  onConfigChange: (c: Partial<ScanConfig>) => void;
  interfaces: NetworkInterface[];
  scanning: boolean;
  progress: ScanProgress | null;
  onStartScan: () => void;
  onStopScan: () => void;
  history: ScanHistoryEntry[];
  onLoadHistory: (entry: ScanHistoryEntry) => void;
  onDeleteHistory: (id: string) => void;
}

export function ConfigPanel({
  config, onConfigChange, interfaces, scanning, progress,
  onStartScan, onStopScan, history, onLoadHistory, onDeleteHistory,
}: ConfigPanelProps) {
  const [newSubnet, setNewSubnet] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);

  const addSubnet = () => {
    const s = newSubnet.trim();
    if (!s || config.subnets.includes(s)) return;
    onConfigChange({ subnets: [...config.subnets, s] });
    setNewSubnet('');
  };

  const removeSubnet = (s: string) =>
    onConfigChange({ subnets: config.subnets.filter(x => x !== s) });

  const addInterfaceSubnet = (iface: NetworkInterface) => {
    const ip = iface.ipAddresses.find(a => a.includes('.'));
    if (!ip) return;
    const parts = ip.split('.');
    if (parts.length !== 4) return;
    const subnet = `${parts[0]}.${parts[1]}.${parts[2]}.0/24`;
    if (!config.subnets.includes(subnet))
      onConfigChange({ subnets: [...config.subnets, subnet] });
  };

  const progressPct = progress
    ? Math.round((progress.completed / Math.max(progress.total, 1)) * 100) : 0;

  const phaseLabel = (p: string) => ({
    ping: 'Ping sweep', arp: 'ARP lookup', ports: 'Port scan',
    netBios: 'NetBIOS', http: 'HTTP titles', snmp: 'SNMP', wmi: 'WMI', done: 'Done',
  }[p] ?? p);

  return (
    <div style={{ width: 260, flexShrink: 0, borderRight: '1px solid var(--border)', display: 'flex', flexDirection: 'column', background: 'var(--panel-bg)' }}>
      <div style={{ flex: 1, overflowY: 'auto', padding: '12px 14px' }}>
        <Section title="Subnets (Layer 3)">
          {config.subnets.map(s => (
            <div key={s} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
              <span style={{ flex: 1, fontSize: 12, fontFamily: 'monospace', color: 'var(--text-primary)' }}>{s}</span>
              <button style={iconBtn} onClick={() => removeSubnet(s)}><Trash2 size={12} /></button>
            </div>
          ))}
          <div style={{ display: 'flex', gap: 5, marginTop: 4 }}>
            <input
              value={newSubnet}
              onChange={e => setNewSubnet(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && addSubnet()}
              placeholder="10.0.0.0/24"
              style={{ ...inputStyle, marginBottom: 0, flex: 1, fontSize: 11 }}
            />
            <button style={smallBtn} onClick={addSubnet}><Plus size={12} /></button>
          </div>
          {interfaces.length > 0 && (
            <div style={{ marginTop: 8 }}>
              <div style={labelStyle}>Quick-add from interface:</div>
              {interfaces.map(i => (
                <button
                  key={i.name}
                  style={{ ...smallBtn, marginBottom: 3, width: '100%', textAlign: 'left', justifyContent: 'flex-start', fontSize: 10 }}
                  onClick={() => addInterfaceSubnet(i)}
                >
                  + {i.name} ({i.ipAddresses[0]})
                </button>
              ))}
            </div>
          )}
        </Section>

        <Section title="Discovery Methods">
          <Toggle label="Ping sweep"  desc="Find live hosts via ICMP"    checked={config.ping}      onChange={v => onConfigChange({ ping: v })} />
          <Toggle label="ARP lookup"  desc="MAC address + vendor"         checked={config.arp}       onChange={v => onConfigChange({ arp: v })} />
          <Toggle label="Port scan"   desc="Built-in TCP port check"      checked={config.portScan}  onChange={v => onConfigChange({ portScan: v })} />
          {config.portScan && (
            <div style={{ marginLeft: 18, marginBottom: 8 }}>
              {/* Mode toggle */}
              <div style={{ display: 'flex', gap: 4, marginBottom: 6 }}>
                <button
                  onClick={() => onConfigChange({ portScanMode: 'list' })}
                  style={{
                    ...modeBtn,
                    background: config.portScanMode !== 'range' ? '#2563eb' : 'var(--input-bg)',
                    color: config.portScanMode !== 'range' ? 'white' : 'var(--text-muted)',
                    borderColor: config.portScanMode !== 'range' ? '#2563eb' : 'var(--border)',
                  }}
                >Port list</button>
                <button
                  onClick={() => onConfigChange({ portScanMode: 'range' })}
                  style={{
                    ...modeBtn,
                    background: config.portScanMode === 'range' ? '#2563eb' : 'var(--input-bg)',
                    color: config.portScanMode === 'range' ? 'white' : 'var(--text-muted)',
                    borderColor: config.portScanMode === 'range' ? '#2563eb' : 'var(--border)',
                  }}
                >Range</button>
              </div>

              {/* Port list mode */}
              {config.portScanMode !== 'range' && (
                <>
                  <div style={labelStyle}>Ports (space-separated)</div>
                  <input
                    value={config.portsToScan.join(' ')}
                    onChange={e => onConfigChange({
                      portsToScan: e.target.value.split(/[\s,]+/).map(Number).filter(n => n > 0 && n < 65536),
                    })}
                    style={{ ...inputStyle, fontSize: 10, marginBottom: 0 }}
                  />
                  <div style={{ fontSize: 9, color: 'var(--text-muted)', marginTop: 2 }}>
                    {config.portsToScan.length} ports
                  </div>
                </>
              )}

              {/* Range mode */}
              {config.portScanMode === 'range' && (
                <>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 4 }}>
                    <div style={{ flex: 1 }}>
                      <div style={labelStyle}>Start</div>
                      <input
                        type="number" min={1} max={65535}
                        value={config.portRangeStart}
                        onChange={e => {
                          const v = Math.max(1, Math.min(65535, parseInt(e.target.value) || 1));
                          onConfigChange({ portRangeStart: v });
                        }}
                        style={{ ...inputStyle, marginBottom: 0 }}
                      />
                    </div>
                    <div style={{ paddingTop: 14, color: 'var(--text-muted)' }}>–</div>
                    <div style={{ flex: 1 }}>
                      <div style={labelStyle}>End</div>
                      <input
                        type="number" min={1} max={65535}
                        value={config.portRangeEnd}
                        onChange={e => {
                          const v = Math.max(1, Math.min(65535, parseInt(e.target.value) || 1024));
                          onConfigChange({ portRangeEnd: v });
                        }}
                        style={{ ...inputStyle, marginBottom: 0 }}
                      />
                    </div>
                  </div>
                  <div style={{ fontSize: 9, color: 'var(--text-muted)' }}>
                    {Math.max(0, config.portRangeEnd - config.portRangeStart + 1).toLocaleString()} ports
                    {config.portRangeEnd - config.portRangeStart >= 999 && (
                      <span style={{ color: '#f59e0b', marginLeft: 4 }}>⚠️ slow on large ranges</span>
                    )}
                  </div>
                  {/* Quick-range presets */}
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3, marginTop: 5 }}>
                    {[
                      { label: 'Top 100',  s: 1,    e: 1024  },
                      { label: '1–5000',  s: 1,    e: 5000  },
                      { label: '1–10000', s: 1,    e: 10000 },
                      { label: 'All',      s: 1,    e: 65535 },
                    ].map(p => (
                      <button
                        key={p.label}
                        onClick={() => onConfigChange({ portRangeStart: p.s, portRangeEnd: p.e })}
                        style={{ ...modeBtn, fontSize: 9, padding: '2px 6px' }}
                      >{p.label}</button>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
          <Toggle label="NetBIOS"     desc="Windows computer names"       checked={config.netbios}   onChange={v => onConfigChange({ netbios: v })} />
          <Toggle label="HTTP scan"   desc="Grab web page titles"          checked={config.httpScan}  onChange={v => onConfigChange({ httpScan: v })} />
          <Toggle label="SNMP"        desc="Network device info"           checked={config.snmp}      onChange={v => onConfigChange({ snmp: v })} />
          {config.snmp && (
            <div style={{ marginLeft: 18, marginBottom: 8 }}>
              <div style={labelStyle}>Community</div>
              <input
                value={config.snmpCommunity}
                onChange={e => onConfigChange({ snmpCommunity: e.target.value })}
                style={{ ...inputStyle, marginBottom: 0 }}
              />
            </div>
          )}
          <Toggle label="WMI"         desc="Windows host details"          checked={config.wmi}       onChange={v => onConfigChange({ wmi: v })} />
        </Section>

        <Section title="Performance">
          <div style={labelStyle}>Ping timeout (ms)</div>
          <input type="number" value={config.timeoutMs}
            onChange={e => onConfigChange({ timeoutMs: +e.target.value || 2000 })}
            style={inputStyle} min={500} max={10000} step={500} />
          <div style={labelStyle}>Port timeout (ms)</div>
          <input type="number" value={config.portTimeoutMs}
            onChange={e => onConfigChange({ portTimeoutMs: +e.target.value || 500 })}
            style={inputStyle} min={100} max={5000} step={100} />
          <div style={labelStyle}>Max concurrent</div>
          <input type="number" value={config.maxConcurrent}
            onChange={e => onConfigChange({ maxConcurrent: +e.target.value || 128 })}
            style={inputStyle} min={16} max={512} step={16} />
        </Section>

        {/* Scan History */}
        <div style={{ marginBottom: 14 }}>
          <button
            style={{
              ...smallBtn, width: '100%', justifyContent: 'space-between',
              background: historyOpen ? '#3b82f6' : 'var(--input-bg)',
              color: historyOpen ? 'white' : 'var(--text-muted)',
              borderColor: historyOpen ? '#3b82f6' : 'var(--border)',
              marginBottom: 6,
            }}
            onClick={() => setHistoryOpen(v => !v)}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <Clock size={12} /> History
              {history.length > 0 && (
                <span style={{
                  fontSize: 9, padding: '1px 5px', borderRadius: 8,
                  background: historyOpen ? 'rgba(255,255,255,0.3)' : '#3b82f6',
                  color: 'white',
                }}>
                  {history.length}
                </span>
              )}
            </span>
            {historyOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
          </button>

          {historyOpen && (
            <div style={{ maxHeight: 200, overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 5 }}>
              {history.length === 0 ? (
                <div style={{ padding: 12, textAlign: 'center', color: 'var(--text-muted)', fontSize: 11 }}>
                  No saved scans yet.
                </div>
              ) : (
                history.map(entry => (
                  <div key={entry.id} style={{ padding: '6px 8px', borderBottom: '1px solid var(--border)', fontSize: 10 }}>
                    <div style={{ fontWeight: 600, marginBottom: 2 }}>{entry.name}</div>
                    <div style={{ color: 'var(--text-muted)', fontFamily: 'monospace', fontSize: 9 }}>
                      {entry.subnets.join(', ')} | {entry.deviceCount} devices
                    </div>
                    <div style={{ color: 'var(--text-muted)', fontSize: 9, marginBottom: 3 }}>
                      {new Date(entry.scannedAt).toLocaleString()}
                    </div>
                    <div style={{ display: 'flex', gap: 4 }}>
                      <button style={{ ...smallBtn, gap: 3, color: '#1d4ed8', fontSize: 9 }} onClick={() => onLoadHistory(entry)}>
                        <FolderOpen size={10} /> Load
                      </button>
                      <button style={{ ...smallBtn, gap: 3, color: '#dc2626', fontSize: 9 }} onClick={() => onDeleteHistory(entry.id)}>
                        <Trash2 size={10} />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>

      {/* Sticky scan button */}
      <div style={{ padding: '10px 14px', borderTop: '1px solid var(--border)', flexShrink: 0, background: 'var(--panel-bg)' }}>
        {scanning ? (
          <button style={{ ...primaryBtn, background: '#dc2626' }} onClick={onStopScan}>
            Stop Scan
          </button>
        ) : (
          <button
            style={{ ...primaryBtn, opacity: config.subnets.length === 0 ? 0.6 : 1 }}
            onClick={onStartScan}
            disabled={config.subnets.length === 0}
          >
            <Search size={14} /> Start Scan
          </button>
        )}

        {scanning && progress && (
          <div style={{ marginTop: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--text-muted)', marginBottom: 3 }}>
              <span>{phaseLabel(progress.phase)}{progress.currentSubnet ? ` | ${progress.currentSubnet}` : ''}</span>
              <span>{progress.found} found | {progressPct}%</span>
            </div>
            <div style={{ background: 'var(--border)', borderRadius: 4, height: 4, overflow: 'hidden' }}>
              <div style={{ height: '100%', width: `${progressPct}%`, background: '#3b82f6', transition: 'width 0.2s', borderRadius: 4 }} />
            </div>
            {progress.currentIp && (
              <div style={{ fontSize: 9, color: 'var(--text-muted)', marginTop: 3, fontFamily: 'monospace' }}>
                {progress.currentIp}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// Sub-components
function Toggle({ label, desc, checked, onChange }: { label: string; desc: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, marginBottom: 8, cursor: 'pointer' }}>
      <div
        onClick={() => onChange(!checked)}
        style={{ width: 32, height: 18, borderRadius: 9, marginTop: 2, flexShrink: 0, background: checked ? '#3b82f6' : 'var(--border)', position: 'relative', transition: 'background 0.2s', cursor: 'pointer' }}
      >
        <div style={{ position: 'absolute', top: 2, left: checked ? 16 : 2, width: 14, height: 14, borderRadius: '50%', background: 'white', transition: 'left 0.2s', boxShadow: '0 1px 3px rgba(0,0,0,0.2)' }} />
      </div>
      <div>
        <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-primary)' }}>{label}</div>
        <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>{desc}</div>
      </div>
    </label>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <div style={{ fontSize: 9, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--text-muted)', marginBottom: 8 }}>
        {title}
      </div>
      {children}
    </div>
  );
}

// Styles
const labelStyle: React.CSSProperties = { fontSize: 10, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)', marginBottom: 3 };
const inputStyle: React.CSSProperties = { width: '100%', boxSizing: 'border-box' as const, fontSize: 12, padding: '5px 7px', borderRadius: 5, border: '1px solid var(--border)', background: 'var(--input-bg)', color: 'var(--text-primary)', outline: 'none', marginBottom: 8 };
const primaryBtn: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 6, justifyContent: 'center', width: '100%', fontSize: 12, fontWeight: 600, color: 'white', background: '#2563eb', border: 'none', borderRadius: 7, padding: '7px 14px', cursor: 'pointer' };
const smallBtn: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, padding: '3px 8px', borderRadius: 5, border: '1px solid var(--border)', background: 'var(--input-bg)', color: 'var(--text-muted)', cursor: 'pointer', whiteSpace: 'nowrap' };
const iconBtn: React.CSSProperties = { background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', padding: 4, borderRadius: 4 };
const modeBtn: React.CSSProperties = { flex: 1, fontSize: 10, fontWeight: 600, padding: '3px 6px', borderRadius: 4, border: '1px solid var(--border)', background: 'var(--input-bg)', color: 'var(--text-muted)', cursor: 'pointer' };
