use std::collections::HashMap;
use std::process::Command;

use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct PortInfo {
    pub port: u16,
    /// Address the socket listens on, for example `127.0.0.1` or `[::]`.
    pub address: String,
    pub pid: u32,
    pub process: String,
    /// A URL that reaches the port from this computer.
    pub url: String,
}

fn split_last_colon(value: &str) -> Option<(&str, u16)> {
    let idx = value.rfind(':')?;
    let (host, port) = value.split_at(idx);
    let port = port.trim_start_matches(':').parse::<u16>().ok()?;
    Some((host, port))
}

/// Parse `netstat -ano` output. Only listening TCP lines are kept.
pub fn parse_netstat(text: &str) -> Vec<(String, u16, u32)> {
    let mut out = Vec::new();
    for line in text.lines() {
        let fields: Vec<&str> = line.split_whitespace().collect();
        if fields.len() < 4 || !fields[0].eq_ignore_ascii_case("tcp") {
            continue;
        }
        if !fields.iter().any(|f| f.eq_ignore_ascii_case("LISTENING")) {
            continue;
        }
        let Some((host, port)) = split_last_colon(fields[1]) else {
            continue;
        };
        if port == 0 {
            continue;
        }
        let pid = fields
            .last()
            .and_then(|v| v.parse::<u32>().ok())
            .unwrap_or(0);
        out.push((host.trim_matches(|c| c == '[' || c == ']').to_string(), port, pid));
    }
    out
}

/// Parse `tasklist /FO CSV /NH` output into pid to image name.
pub fn parse_tasklist(text: &str) -> HashMap<u32, String> {
    let mut map = HashMap::new();
    for line in text.lines() {
        let columns = split_csv(line);
        if columns.len() < 2 {
            continue;
        }
        if let Ok(pid) = columns[1].trim().parse::<u32>() {
            map.insert(pid, columns[0].trim().to_string());
        }
    }
    map
}

fn split_csv(line: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut current = String::new();
    let mut quoted = false;
    for ch in line.chars() {
        match ch {
            '"' => quoted = !quoted,
            ',' if !quoted => out.push(std::mem::take(&mut current)),
            _ => current.push(ch),
        }
    }
    out.push(current);
    out
}

fn tasklist() -> HashMap<u32, String> {
    if !cfg!(windows) {
        return HashMap::new();
    }
    Command::new("tasklist")
        .args(["/FO", "CSV", "/NH"])
        .output()
        .ok()
        .map(|out| parse_tasklist(&String::from_utf8_lossy(&out.stdout)))
        .unwrap_or_default()
}

fn listening() -> Result<Vec<(String, u16, u32)>, String> {
    if cfg!(windows) {
        let out = Command::new("netstat")
            .args(["-ano", "-p", "TCP"])
            .output()
            .map_err(|e| format!("could not run netstat: {e}"))?;
        if !out.status.success() {
            return Err("netstat failed".to_string());
        }
        return Ok(parse_netstat(&String::from_utf8_lossy(&out.stdout)));
    }
    // macOS and Linux: lsof is present on macOS and common on Linux.
    let out = Command::new("lsof")
        .args(["-nP", "-iTCP", "-sTCP:LISTEN"])
        .output()
        .map_err(|e| format!("could not run lsof: {e}"))?;
    let text = String::from_utf8_lossy(&out.stdout);
    let mut rows = Vec::new();
    for line in text.lines().skip(1) {
        let fields: Vec<&str> = line.split_whitespace().collect();
        if fields.len() < 9 {
            continue;
        }
        let Some((host, port)) = split_last_colon(fields[8]) else {
            continue;
        };
        let pid = fields[1].parse::<u32>().unwrap_or(0);
        rows.push((host.trim_matches('*').to_string(), port, pid));
    }
    Ok(rows)
}

#[tauri::command]
pub fn list_ports() -> Result<Vec<PortInfo>, String> {
    let names = tasklist();
    let mut seen = std::collections::HashSet::new();
    let mut out = Vec::new();
    for (address, port, pid) in listening()? {
        if !seen.insert((address.clone(), port)) {
            continue;
        }
        out.push(PortInfo {
            port,
            address,
            pid,
            process: names.get(&pid).cloned().unwrap_or_default(),
            url: format!("http://127.0.0.1:{port}/"),
        });
    }
    out.sort_by(|a, b| a.port.cmp(&b.port).then(a.address.cmp(&b.address)));
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_listening_tcp_lines_only() {
        let text = "  TCP    0.0.0.0:3000           0.0.0.0:0              LISTENING       4242\n  \
                    TCP    127.0.0.1:5173         0.0.0.0:0              LISTENING       99\n  \
                    TCP    127.0.0.1:5173         127.0.0.1:5200         ESTABLISHED     99\n  \
                    UDP    0.0.0.0:5353           *:*                                    12\n";
        let rows = parse_netstat(text);
        assert_eq!(
            rows,
            vec![
                ("0.0.0.0".to_string(), 3000, 4242),
                ("127.0.0.1".to_string(), 5173, 99)
            ]
        );
    }

    #[test]
    fn parses_ipv6_address() {
        let text = "  TCP    [::]:8080              [::]:0                 LISTENING       7\n";
        assert_eq!(parse_netstat(text), vec![("::".to_string(), 8080, 7)]);
    }

    #[test]
    fn parses_tasklist_csv() {
        let text = "\"node.exe\",\"4242\",\"Console\",\"1\",\"120,000 K\"\r\n\
                    \"Code.exe\",\"99\",\"Console\",\"1\",\"90,000 K\"\r\n";
        let map = parse_tasklist(text);
        assert_eq!(map.get(&4242).map(String::as_str), Some("node.exe"));
        assert_eq!(map.get(&99).map(String::as_str), Some("Code.exe"));
    }

    #[test]
    fn csv_handles_commas_inside_quotes() {
        assert_eq!(
            split_csv("\"a,b\",\"12\""),
            vec!["a,b".to_string(), "12".to_string()]
        );
    }
}
