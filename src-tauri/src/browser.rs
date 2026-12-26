use tauri::{
    Emitter, LogicalPosition, LogicalSize, Manager, Url, Webview, WebviewBuilder, WebviewUrl,
};

#[derive(Clone, serde::Serialize)]
struct NavigatedEvent {
    id: String,
    url: String,
}

fn webview_label(id: &str) -> String {
    format!("browser-{id}")
}

fn parse_url(text: &str) -> Result<Url, String> {
    text.parse::<Url>().map_err(|_| format!("Not a valid URL: {text}"))
}

fn is_local_host(text: &str) -> bool {
    let host = text.split(['/', '?', '#']).next().unwrap_or(text);
    host == "localhost"
        || host.starts_with("localhost:")
        || host.starts_with("127.0.0.1")
        || host.starts_with("0.0.0.0")
        || host.starts_with("[::1]")
}

fn normalize_url(input: &str) -> Result<String, String> {
    let text = input.trim();
    if text.is_empty() {
        return Err("Enter a URL.".to_string());
    }
    let candidate = if text.contains("://") {
        text.to_string()
    } else if is_local_host(text) {
        format!("http://{text}")
    } else {
        format!("https://{text}")
    };
    let url = parse_url(&candidate)?;
    match url.scheme() {
        "http" | "https" => Ok(url.to_string()),
        other => Err(format!("URL scheme not allowed: {other}")),
    }
}

fn set_bounds(webview: &Webview, x: f64, y: f64, width: f64, height: f64) -> Result<(), String> {
    webview
        .set_position(LogicalPosition::new(x, y))
        .map_err(|e| e.to_string())?;
    webview
        .set_size(LogicalSize::new(width.max(1.0), height.max(1.0)))
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn browser_open(
    app: tauri::AppHandle,
    id: String,
    url: String,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
) -> Result<String, String> {
    let normalized = normalize_url(&url)?;
    let label = webview_label(&id);
    if let Some(existing) = app.get_webview(&label) {
        existing.navigate(parse_url(&normalized)?).map_err(|e| e.to_string())?;
        set_bounds(&existing, x, y, width, height)?;
        existing.show().map_err(|e| e.to_string())?;
        return Ok(normalized);
    }
    let window = app.get_window("main").ok_or("main window not found")?;
    let event_id = id.clone();
    let builder = WebviewBuilder::new(label, WebviewUrl::External(parse_url(&normalized)?))
        .on_page_load(move |webview, payload| {
            let _ = webview.app_handle().emit(
                "browser://navigated",
                NavigatedEvent {
                    id: event_id.clone(),
                    url: payload.url().to_string(),
                },
            );
        });
    let webview = window
        .add_child(builder, LogicalPosition::new(x, y), LogicalSize::new(width.max(1.0), height.max(1.0)))
        .map_err(|e| e.to_string())?;
    webview.show().map_err(|e| e.to_string())?;
    Ok(normalized)
}

#[tauri::command]
pub async fn browser_navigate(app: tauri::AppHandle, id: String, url: String) -> Result<String, String> {
    let normalized = normalize_url(&url)?;
    let webview = app
        .get_webview(&webview_label(&id))
        .ok_or("browser pane is not open")?;
    webview
        .navigate(parse_url(&normalized)?)
        .map_err(|e| e.to_string())?;
    Ok(normalized)
}

#[tauri::command]
pub async fn browser_set_bounds(
    app: tauri::AppHandle,
    id: String,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
) -> Result<(), String> {
    let Some(webview) = app.get_webview(&webview_label(&id)) else {
        return Ok(());
    };
    set_bounds(&webview, x, y, width, height)
}

#[tauri::command]
pub async fn browser_set_visible(app: tauri::AppHandle, id: String, visible: bool) -> Result<(), String> {
    let Some(webview) = app.get_webview(&webview_label(&id)) else {
        return Ok(());
    };
    if visible {
        webview.show()
    } else {
        webview.hide()
    }
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn browser_action(app: tauri::AppHandle, id: String, action: String) -> Result<(), String> {
    let webview = app
        .get_webview(&webview_label(&id))
        .ok_or("browser pane is not open")?;
    let script = match action.as_str() {
        "back" => "history.back()",
        "forward" => "history.forward()",
        "reload" => "location.reload()",
        other => return Err(format!("unknown browser action: {other}")),
    };
    webview.eval(script).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn browser_close(app: tauri::AppHandle, id: String) -> Result<(), String> {
    if let Some(webview) = app.get_webview(&webview_label(&id)) {
        webview.close().map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalize_url_allows_only_web_urls() {
        assert_eq!(normalize_url("example.com").unwrap(), "https://example.com/");
        assert_eq!(
            normalize_url("localhost:5173/app").unwrap(),
            "http://localhost:5173/app"
        );
        assert_eq!(
            normalize_url("  http://127.0.0.1:3000/ ").unwrap(),
            "http://127.0.0.1:3000/"
        );
        assert_eq!(
            normalize_url("192.168.1.5:8080").unwrap(),
            "https://192.168.1.5:8080/"
        );
        assert!(normalize_url("file:///C:/Windows").is_err());
        assert!(normalize_url("javascript:alert(1)").is_err());
        assert!(normalize_url("").is_err());
    }
}
