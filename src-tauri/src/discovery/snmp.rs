use anyhow::Result;
use std::net::IpAddr;

use super::types::*;

const OID_SYS_DESCR:    &[u32] = &[1,3,6,1,2,1,1,1,0];
const OID_SYS_NAME:     &[u32] = &[1,3,6,1,2,1,1,5,0];
const OID_SYS_LOCATION: &[u32] = &[1,3,6,1,2,1,1,6,0];
const OID_SYS_CONTACT:  &[u32] = &[1,3,6,1,2,1,1,4,0];
const OID_SYS_UPTIME:   &[u32] = &[1,3,6,1,2,1,1,3,0];

pub async fn snmp_query(ip: IpAddr, community: &str, timeout_ms: u64) -> Result<SnmpInfo> {
    let addr = format!("{}:161", ip);
    let community = community.to_string();
    tokio::task::spawn_blocking(move || query_blocking(&addr, &community, timeout_ms)).await?
}

fn query_blocking(addr: &str, community: &str, timeout_ms: u64) -> Result<SnmpInfo> {
    use snmp::SyncSession;
    use std::time::Duration;

    let timeout = Duration::from_millis(timeout_ms);
    let mut sess = SyncSession::new(addr, community.as_bytes(), Some(timeout), 0)
        .map_err(|e| anyhow::anyhow!("SNMP session: {:?}", e))?;

    let mut info = SnmpInfo {
        sys_name: None, sys_descr: None, sys_location: None,
        sys_contact: None, sys_uptime: None, interfaces: vec![],
    };

    // Query each OID individually — the snmp 0.2.x get() takes a single OID &[u32]
    let queries: &[(&[u32], &str)] = &[
        (OID_SYS_DESCR,    "descr"),
        (OID_SYS_NAME,     "name"),
        (OID_SYS_LOCATION, "location"),
        (OID_SYS_CONTACT,  "contact"),
        (OID_SYS_UPTIME,   "uptime"),
    ];

    for (oid, field) in queries {
        if let Ok(resp) = sess.get(oid) {
            if let Some((_o, val)) = resp.varbinds.into_iter().next() {
                match *field {
                    "descr"    => info.sys_descr    = octet_to_string(&val),
                    "name"     => info.sys_name     = octet_to_string(&val),
                    "location" => info.sys_location = octet_to_string(&val),
                    "contact"  => info.sys_contact  = octet_to_string(&val),
                    "uptime"   => info.sys_uptime   = timeticks_to_string(&val),
                    _ => {}
                }
            }
        }
    }

    Ok(info)
}

fn octet_to_string(val: &snmp::Value) -> Option<String> {
    if let snmp::Value::OctetString(bytes) = val {
        String::from_utf8(bytes.to_vec()).ok()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
    } else { None }
}

fn timeticks_to_string(val: &snmp::Value) -> Option<String> {
    if let snmp::Value::Timeticks(t) = val {
        let secs = t / 100;
        Some(format!("{}d {}h {}m", secs / 86400, (secs % 86400) / 3600, (secs % 3600) / 60))
    } else { None }
}
