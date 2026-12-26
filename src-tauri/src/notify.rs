use serde::Serialize;
use std::process::Command;

/// Escape text for the XML body of a Windows toast.
pub fn xml_escape(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for ch in text.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&apos;"),
            _ => out.push(ch),
        }
    }
    out
}

/// Shorten text to about `max` characters, on a character boundary.
pub fn shorten(text: &str, max: usize) -> String {
    let clean = text.split_whitespace().collect::<Vec<_>>().join(" ");
    if clean.chars().count() <= max {
        return clean;
    }
    let mut out: String = clean.chars().take(max.saturating_sub(1)).collect();
    out.push('…');
    out
}

/// A PowerShell script that shows one toast. The app id is the built-in
/// Windows PowerShell one, because Windows only shows toasts from a known app.
pub fn toast_script(title: &str, body: &str) -> String {
    let title = xml_escape(title);
    let body = xml_escape(body);
    format!(
        r#"$ErrorActionPreference = 'Stop'
try {{
  [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType=WindowsRuntime] > $null
  [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom, ContentType=WindowsRuntime] > $null
  $xml = '<toast><visual><binding template="ToastGeneric"><text>{title}</text><text>{body}</text></binding></visual></toast>'
  $doc = New-Object Windows.Data.Xml.Dom.XmlDocument
  $doc.LoadXml($xml)
  $toast = New-Object Windows.UI.Notifications.ToastNotification $doc
  $aumid = '{{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}}\WindowsPowerShell\v1.0\powershell.exe'
  [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($aumid).Show($toast)
}} catch {{
}}
"#
    )
}

/// Base64 of a UTF-16LE string, as `powershell -EncodedCommand` wants.
pub fn base64_utf16le(text: &str) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut bytes = Vec::with_capacity(text.len() * 2);
    for unit in text.encode_utf16() {
        bytes.push((unit & 0xff) as u8);
        bytes.push((unit >> 8) as u8);
    }
    let mut out = String::new();
    for chunk in bytes.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = *chunk.get(1).unwrap_or(&0) as u32;
        let b2 = *chunk.get(2).unwrap_or(&0) as u32;
        let triple = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[((triple >> 18) & 0x3f) as usize] as char);
        out.push(TABLE[((triple >> 12) & 0x3f) as usize] as char);
        out.push(if chunk.len() > 1 {
            TABLE[((triple >> 6) & 0x3f) as usize] as char
        } else {
            '='
        });
        out.push(if chunk.len() > 2 {
            TABLE[(triple & 0x3f) as usize] as char
        } else {
            '='
        });
    }
    out
}

/// Quote text for a single-quoted PowerShell string.
pub fn ps_quote(text: &str) -> String {
    format!("'{}'", text.replace('\'', "''"))
}

fn run(mut command: Command) -> Result<(), String> {
    let mut child = command.spawn().map_err(|e| e.to_string())?;
    // The helper must not wait for a long time.
    std::thread::spawn(move || {
        let _ = child.wait();
    });
    Ok(())
}

/// Show a desktop notification. Never steals focus.
pub fn show(title: &str, body: &str) -> Result<(), String> {
    if title.trim().is_empty() {
        return Err("Notification title is empty.".to_string());
    }
    let title = shorten(title, 60);
    let body = shorten(body, 180);

    if cfg!(target_os = "windows") {
        let script = toast_script(&title, &body);
        let encoded = base64_utf16le(&script);
        let mut command = Command::new("powershell.exe");
        command.args([
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-EncodedCommand",
            &encoded,
        ]);
        #[cfg(target_os = "windows")]
        {
            use std::os::windows::process::CommandExt;
            // CREATE_NO_WINDOW: no console window flashes up.
            command.creation_flags(0x0800_0000);
        }
        return run(command);
    }

    if cfg!(target_os = "macos") {
        let script = format!(
            "display notification \"{}\" with title \"{}\"",
            body.replace('\\', "\\\\").replace('"', "\\\""),
            title.replace('\\', "\\\\").replace('"', "\\\"")
        );
        let mut command = Command::new("osascript");
        command.args(["-e", &script]);
        return run(command);
    }

    let mut command = Command::new("notify-send");
    command.args([&title, &body]);
    run(command)
}

#[derive(Clone, Debug, Serialize)]
pub struct NotifyResult {
    pub shown: bool,
}

#[tauri::command]
pub fn notify(title: String, body: String) -> Result<NotifyResult, String> {
    show(&title, &body)?;
    Ok(NotifyResult { shown: true })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn escapes_xml_characters() {
        assert_eq!(xml_escape("a & b < c > d \" e '"), "a &amp; b &lt; c &gt; d &quot; e &apos;");
    }

    #[test]
    fn script_contains_escaped_text() {
        let script = toast_script("Bot & co", "used <b>tags</b>");
        assert!(script.contains("<text>Bot &amp; co</text>"));
        assert!(script.contains("<text>used &lt;b&gt;tags&lt;/b&gt;</text>"));
        assert!(script.contains("CreateToastNotifier"));
    }

    #[test]
    fn shortens_on_char_boundary() {
        assert_eq!(shorten("hello world", 20), "hello world");
        assert_eq!(shorten("hello    world", 20), "hello world");
        assert_eq!(shorten("äöüäöü", 4), "äöü…");
    }

    #[test]
    fn base64_matches_known_values() {
        // "A" in UTF-16LE is 0x41 0x00, so the base64 of "A\0" is "QQA=".
        assert_eq!(base64_utf16le("A"), "QQA=");
        assert_eq!(base64_utf16le("AB"), "QQBCAA==");
        assert_eq!(base64_utf16le(""), "");
        assert_eq!(base64_utf16le("Hi!"), "SABpACEA");
        assert_eq!(base64_utf16le("Whale"), "VwBoAGEAbABlAA==");
    }

    #[test]
    fn rejects_empty_title() {
        assert!(show("   ", "body").is_err());
    }
}
