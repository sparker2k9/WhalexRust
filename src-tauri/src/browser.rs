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

/// Design mode: install (or remove) an element picker in the page. A click copies
/// the element selector, HTML, and key styles to the clipboard.
fn design_mode_script(enabled: bool) -> String {
    const SRC: &str = r#"
(function () {
  var KEY = '__whalePicker';
  var prior = window[KEY];
  if (prior && prior.cancel) { try { prior.cancel(); } catch (e) {} }
  window[KEY] = null;
  if (!__WHALE_ENABLED__) { return 'off'; }
  var box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;display:none;pointer-events:none;z-index:2147483646;border:2px solid #3FDC8B;background:rgba(63,220,139,0.12);';
  var tip = document.createElement('div');
  tip.textContent = 'Click an element to copy it. Esc to stop.';
  tip.style.cssText = 'position:fixed;left:12px;bottom:12px;padding:6px 10px;font:12px/1.4 monospace;color:#07100b;background:#3FDC8B;border-radius:4px;z-index:2147483647;pointer-events:none;';
  document.documentElement.appendChild(box);
  document.documentElement.appendChild(tip);
  var target = null;
  function cssEsc(v) {
    if (window.CSS && CSS.escape) { return CSS.escape(v); }
    return String(v).replace(/[^a-zA-Z0-9_-]/g, '\\$&');
  }
  function buildSelector(el) {
    if (el.id) { return '#' + cssEsc(el.id); }
    var parts = [];
    var node = el;
    while (node && node.nodeType === 1 && node !== document.documentElement) {
      var name = node.tagName.toLowerCase();
      if (node.id) { parts.unshift('#' + cssEsc(node.id)); break; }
      var cls = (node.className && typeof node.className === 'string')
        ? node.className.trim().split(/\s+/).filter(Boolean).slice(0, 2) : [];
      var index = 1;
      if (node.parentElement) {
        var kids = node.parentElement.children;
        for (var i = 0; i < kids.length; i++) { if (kids[i] === node) { index = i + 1; break; } }
      }
      parts.unshift(name + (cls.length ? '.' + cls.map(cssEsc).join('.') : '') + ':nth-child(' + index + ')');
      if (parts.length >= 5) { break; }
      node = node.parentElement;
    }
    return parts.join(' > ');
  }
  function describe(el) {
    var r = el.getBoundingClientRect();
    var cs = getComputedStyle(el);
    var want = ['display', 'position', 'width', 'height', 'margin', 'padding', 'color', 'background-color', 'font-family', 'font-size', 'font-weight', 'line-height', 'border', 'border-radius', 'gap', 'flex-direction', 'align-items', 'justify-content', 'box-shadow'];
    var styles = [];
    for (var i = 0; i < want.length; i++) {
      var v = cs.getPropertyValue(want[i]);
      if (v) { styles.push('  ' + want[i] + ': ' + v + ';'); }
    }
    var html = el.outerHTML || '';
    if (html.length > 1200) { html = html.slice(0, 1200) + '...'; }
    return [
      'Element: ' + buildSelector(el),
      'Tag: ' + el.tagName.toLowerCase(),
      'Size: ' + Math.round(r.width) + 'x' + Math.round(r.height) + ' at ' + Math.round(r.left) + ',' + Math.round(r.top),
      'Text: ' + (el.innerText || el.textContent || '').trim().slice(0, 200),
      '',
      'HTML:',
      html,
      '',
      'Styles:',
      styles.join('\n')
    ].join('\n');
  }
  function place(el) {
    var r = el.getBoundingClientRect();
    box.style.left = r.left + 'px';
    box.style.top = r.top + 'px';
    box.style.width = r.width + 'px';
    box.style.height = r.height + 'px';
    box.style.display = 'block';
  }
  function copy(text, done) {
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;';
      document.documentElement.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      ta.remove();
      done(ok);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { done(true); }, fallback);
    } else { fallback(); }
  }
  function message(text) {
    tip.textContent = text;
    setTimeout(function () { if (window[KEY]) { tip.textContent = 'Click an element to copy it. Esc to stop.'; } }, 1600);
  }
  function onMove(e) {
    var el = e.target;
    if (!el || el === box || el === tip || el.nodeType !== 1) { return; }
    target = el;
    place(el);
  }
  function onScroll() { if (target) { place(target); } }
  function onClick(e) {
    e.preventDefault();
    e.stopPropagation();
    var el = e.target;
    if (!el || el.nodeType !== 1) { return; }
    var text = describe(el);
    copy(text, function (ok) {
      api.cancel();
      var done = document.createElement('div');
      done.textContent = ok ? 'Element copied. Paste it in the chat.' : 'Copy failed. Try again.';
      done.style.cssText = 'position:fixed;left:12px;bottom:12px;padding:6px 10px;font:12px/1.4 monospace;color:#07100b;background:#3FDC8B;border-radius:4px;z-index:2147483647;pointer-events:none;';
      document.documentElement.appendChild(done);
      setTimeout(function () { done.remove(); }, 1800);
    });
  }
  function onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); api.cancel(); }
  }
  var api = {
    cancel: function () {
      window.removeEventListener('mousemove', onMove, true);
      window.removeEventListener('click', onClick, true);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('scroll', onScroll, true);
      box.remove();
      tip.remove();
      if (window[KEY] === api) { window[KEY] = null; }
    }
  };
  window[KEY] = api;
  window.addEventListener('mousemove', onMove, true);
  window.addEventListener('click', onClick, true);
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('scroll', onScroll, true);
  return 'on';
})();
"#;
    SRC.replace(
        "__WHALE_ENABLED__",
        if enabled { "true" } else { "false" },
    )
}

#[tauri::command]
pub async fn browser_pick_element(app: tauri::AppHandle, id: String, enabled: bool) -> Result<(), String> {
    let webview = app
        .get_webview(&webview_label(&id))
        .ok_or("browser pane is not open")?;
    webview
        .eval(&design_mode_script(enabled))
        .map_err(|e| e.to_string())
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
    fn design_mode_script_toggles_the_picker() {
        let on = design_mode_script(true);
        assert!(on.contains("if (!true) { return 'off'; }"));
        assert!(on.contains("__whalePicker"));
        assert!(!on.contains("__WHALE_ENABLED__"));
        let off = design_mode_script(false);
        assert!(off.contains("if (!false) { return 'off'; }"));
    }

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
