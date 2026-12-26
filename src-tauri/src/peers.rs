use std::io::{BufRead, BufReader, Write};
use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tauri::State;

use crate::agents;

pub const PEER_PORT: u16 = 48620;

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn generate_token() -> String {
    use std::hash::{BuildHasher, Hasher};
    let mut out = String::new();
    for _ in 0..2 {
        let mut hasher = std::collections::hash_map::RandomState::new().build_hasher();
        hasher.write_u64(now_ms());
        hasher.write_u32(std::process::id());
        out.push_str(&format!("{:016x}", hasher.finish()));
    }
    out
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Peer {
    pub id: String,
    pub name: String,
    pub address: String,
    #[serde(default = "default_port")]
    pub port: u16,
    pub token: String,
    #[serde(default)]
    pub created_at: u64,
}

fn default_port() -> u16 {
    PEER_PORT
}

#[derive(Serialize)]
pub struct PeerState {
    pub allow: bool,
    pub port: u16,
    pub token: String,
    pub peers: Vec<Peer>,
}

#[derive(Serialize, Deserialize)]
struct PeersFile {
    #[serde(default)]
    token: String,
    #[serde(default)]
    allow: bool,
    #[serde(default)]
    peers: Vec<Peer>,
}

#[derive(Serialize, Deserialize)]
struct PeerRequest {
    token: String,
    kind: String,
    #[serde(default)]
    agent: String,
    #[serde(default)]
    prompt: String,
}

#[derive(Serialize, Deserialize)]
struct PeerReply {
    ok: bool,
    #[serde(default)]
    text: String,
}

pub struct PeerStore {
    path: PathBuf,
    work_dir: PathBuf,
    file: Mutex<PeersFile>,
    running: AtomicBool,
}

impl PeerStore {
    pub fn new(path: PathBuf, work_dir: PathBuf) -> Self {
        let mut file: PeersFile = std::fs::read_to_string(&path)
            .ok()
            .and_then(|text| serde_json::from_str(&text).ok())
            .unwrap_or_else(|| PeersFile { token: String::new(), allow: false, peers: Vec::new() });
        if file.token.trim().is_empty() {
            file.token = generate_token();
        }
        let store = Self {
            path,
            work_dir,
            file: Mutex::new(file),
            running: AtomicBool::new(false),
        };
        let _ = store.save();
        store
    }

    fn save(&self) -> Result<(), String> {
        if let Some(parent) = self.path.parent() {
            std::fs::create_dir_all(parent).map_err(|e| format!("could not create app data: {e}"))?;
        }
        let file = self.file.lock().unwrap();
        let text = serde_json::to_string_pretty(&*file).map_err(|e| e.to_string())?;
        std::fs::write(&self.path, text).map_err(|e| format!("could not save paired computers: {e}"))
    }

    fn allow(&self) -> bool {
        self.file.lock().unwrap().allow
    }

    pub fn state(&self) -> PeerState {
        let file = self.file.lock().unwrap();
        PeerState {
            allow: file.allow,
            port: PEER_PORT,
            token: file.token.clone(),
            peers: file.peers.clone(),
        }
    }

    pub fn set_allow(&self, allow: bool) -> Result<PeerState, String> {
        self.file.lock().unwrap().allow = allow;
        self.save()?;
        Ok(self.state())
    }

    pub fn add_peer(
        &self,
        name: &str,
        address: &str,
        port: u16,
        token: &str,
    ) -> Result<PeerState, String> {
        let name = name.trim();
        let address = address.trim();
        let token = token.trim();
        if address.is_empty() || address.contains("://") || address.contains(char::is_whitespace) {
            return Err("enter the other computer's address or IP".to_string());
        }
        if port == 0 {
            return Err("port must be 1 to 65535".to_string());
        }
        if token.len() < 6 {
            return Err("enter the other computer's pairing code".to_string());
        }
        let mut file = self.file.lock().unwrap();
        if file.peers.iter().any(|p| p.address == address && p.port == port) {
            return Err("this computer is already paired".to_string());
        }
        let next = file
            .peers
            .iter()
            .filter_map(|p| p.id.strip_prefix('p').and_then(|n| n.parse::<u64>().ok()))
            .max()
            .unwrap_or(0)
            + 1;
        file.peers.push(Peer {
            id: format!("p{next}"),
            name: if name.is_empty() { "Computer".to_string() } else { name.chars().take(64).collect() },
            address: address.to_string(),
            port,
            token: token.to_string(),
            created_at: now_ms(),
        });
        drop(file);
        self.save()?;
        Ok(self.state())
    }

    pub fn remove_peer(&self, id: &str) -> Result<PeerState, String> {
        self.file.lock().unwrap().peers.retain(|p| p.id != id);
        self.save()?;
        Ok(self.state())
    }

    fn peer(&self, id: &str) -> Option<Peer> {
        self.file.lock().unwrap().peers.iter().find(|p| p.id == id).cloned()
    }

    pub fn ping(&self, id: &str) -> Result<String, String> {
        let peer = self.peer(id).ok_or_else(|| "computer not found".to_string())?;
        request(
            &peer,
            &PeerRequest {
                token: peer.token.clone(),
                kind: "ping".to_string(),
                agent: String::new(),
                prompt: String::new(),
            },
        )
    }

    pub fn send_prompt(&self, id: &str, agent: &str, prompt: &str) -> Result<String, String> {
        let peer = self.peer(id).ok_or_else(|| "computer not found".to_string())?;
        request(
            &peer,
            &PeerRequest {
                token: peer.token.clone(),
                kind: "prompt".to_string(),
                agent: agent.to_string(),
                prompt: prompt.to_string(),
            },
        )
    }

    pub fn start_if_allowed(store: &Arc<Self>) {
        if !store.allow() {
            store.running.store(false, Ordering::SeqCst);
            return;
        }
        if store.running.swap(true, Ordering::SeqCst) {
            return;
        }
        let server = store.clone();
        std::thread::spawn(move || serve(server));
    }
}

fn serve(store: Arc<PeerStore>) {
    let listener = match TcpListener::bind(("0.0.0.0", PEER_PORT)) {
        Ok(listener) => listener,
        Err(e) => {
            eprintln!("could not accept paired computers on port {PEER_PORT}: {e}");
            store.running.store(false, Ordering::SeqCst);
            return;
        }
    };
    let _ = listener.set_nonblocking(true);
    while store.allow() {
        match listener.accept() {
            Ok((stream, _)) => {
                let store = store.clone();
                std::thread::spawn(move || handle(stream, store));
            }
            Err(ref e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                std::thread::sleep(Duration::from_millis(200));
            }
            Err(_) => std::thread::sleep(Duration::from_millis(500)),
        }
    }
    store.running.store(false, Ordering::SeqCst);
    PeerStore::start_if_allowed(&store);
}

fn reply(stream: &mut TcpStream, ok: bool, text: &str) {
    let body = PeerReply { ok, text: text.to_string() };
    if let Ok(line) = serde_json::to_string(&body) {
        let _ = stream.write_all(line.as_bytes());
        let _ = stream.write_all(b"\n");
        let _ = stream.flush();
    }
}

fn handle(mut stream: TcpStream, store: Arc<PeerStore>) {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(15)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(15)));
    let reader_stream = match stream.try_clone() {
        Ok(stream) => stream,
        Err(_) => return,
    };
    let mut reader = BufReader::new(reader_stream);
    let mut line = String::new();
    if reader.read_line(&mut line).is_err() {
        return;
    }
    let request: PeerRequest = match serde_json::from_str(line.trim()) {
        Ok(request) => request,
        Err(_) => {
            reply(&mut stream, false, "bad request");
            return;
        }
    };
    {
        let file = store.file.lock().unwrap();
        if !file.allow {
            reply(&mut stream, false, "this computer does not accept paired requests");
            return;
        }
        if file.token.is_empty() || file.token != request.token {
            reply(&mut stream, false, "wrong pairing code");
            return;
        }
    }
    match request.kind.as_str() {
        "ping" => reply(&mut stream, true, "pong"),
        "prompt" => {
            let prompt: String = request.prompt.chars().take(8000).collect();
            if prompt.trim().is_empty() {
                reply(&mut stream, false, "prompt is empty");
                return;
            }
            let _ = std::fs::create_dir_all(&store.work_dir);
            let work_dir = store.work_dir.to_string_lossy().to_string();
            let agent = request.agent.trim().to_lowercase();
            match agents::run_agent_blocking(&work_dir, &agent, &prompt) {
                Ok(text) => reply(&mut stream, true, &text),
                Err(err) => reply(&mut stream, false, &err),
            }
        }
        _ => reply(&mut stream, false, "unknown request"),
    }
}

fn request(peer: &Peer, request: &PeerRequest) -> Result<String, String> {
    let address = format!("{}:{}", peer.address, peer.port);
    let mut stream =
        TcpStream::connect(&address).map_err(|e| format!("could not reach {}: {e}", peer.name))?;
    let _ = stream.set_write_timeout(Some(Duration::from_secs(15)));
    let _ = stream.set_read_timeout(Some(Duration::from_secs(200)));
    let line = serde_json::to_string(request).map_err(|e| e.to_string())?;
    stream
        .write_all(line.as_bytes())
        .and_then(|_| stream.write_all(b"\n"))
        .map_err(|e| format!("could not send to {}: {e}", peer.name))?;
    let _ = stream.flush();
    let mut reader = BufReader::new(stream);
    let mut out = String::new();
    reader
        .read_line(&mut out)
        .map_err(|e| format!("no reply from {}: {e}", peer.name))?;
    let reply: PeerReply = serde_json::from_str(out.trim())
        .map_err(|_| format!("bad reply from {}", peer.name))?;
    if reply.ok {
        Ok(reply.text)
    } else if reply.text.trim().is_empty() {
        Err(format!("{} refused the request", peer.name))
    } else {
        Err(reply.text)
    }
}

#[tauri::command]
pub fn load_peer_state(store: State<Arc<PeerStore>>) -> PeerState {
    store.state()
}

#[tauri::command(rename_all = "snake_case")]
pub fn add_peer(
    store: State<Arc<PeerStore>>,
    name: String,
    address: String,
    port: u16,
    token: String,
) -> Result<PeerState, String> {
    store.add_peer(&name, &address, port, &token)
}

#[tauri::command]
pub fn remove_peer(store: State<Arc<PeerStore>>, id: String) -> Result<PeerState, String> {
    store.remove_peer(&id)
}

#[tauri::command]
pub fn set_peer_allow(store: State<Arc<PeerStore>>, allow: bool) -> Result<PeerState, String> {
    let state = store.set_allow(allow)?;
    PeerStore::start_if_allowed(store.inner());
    Ok(state)
}

#[tauri::command]
pub async fn ping_peer(store: State<'_, Arc<PeerStore>>, id: String) -> Result<String, String> {
    let peers = Arc::clone(store.inner());
    tauri::async_runtime::spawn_blocking(move || peers.ping(&id))
        .await
        .map_err(|e| format!("peer task failed: {e}"))?
}

#[tauri::command]
pub async fn run_peer_prompt(
    store: State<'_, Arc<PeerStore>>,
    id: String,
    agent: String,
    prompt: String,
) -> Result<String, String> {
    let peers = Arc::clone(store.inner());
    tauri::async_runtime::spawn_blocking(move || peers.send_prompt(&id, &agent, &prompt))
        .await
        .map_err(|e| format!("peer task failed: {e}"))?
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        std::env::temp_dir().join(format!("whale-v1-{name}-{}", std::process::id()))
    }

    #[test]
    fn peers_persist_and_validate() {
        let dir = temp_dir("peers-test");
        let _ = std::fs::remove_dir_all(&dir);
        let path = dir.join("peers.json");
        let store = PeerStore::new(path.clone(), dir.join("work"));
        let state = store.state();
        assert!(!state.allow);
        assert!(!state.token.is_empty());
        assert_eq!(state.port, PEER_PORT);
        assert!(store.add_peer("", "http://box", 48620, "secret-token").is_err());
        assert!(store.add_peer("Desk", "10.0.0.5", 0, "secret-token").is_err());
        assert!(store.add_peer("Desk", "10.0.0.5", 48620, "short").is_err());
        let state = store.add_peer("Desk", "10.0.0.5", 48620, "secret-token").unwrap();
        assert_eq!(state.peers.len(), 1);
        assert_eq!(state.peers[0].id, "p1");
        assert!(store.add_peer("Desk again", "10.0.0.5", 48620, "secret-token").is_err());
        store.set_allow(true).unwrap();
        let reopened = PeerStore::new(path, dir.join("work"));
        let state = reopened.state();
        assert!(state.allow);
        assert_eq!(reopened.state().token, state.token);
        assert_eq!(reopened.state().peers.len(), 1);
        assert_eq!(reopened.state().peers[0].name, "Desk");
        assert!(reopened.remove_peer("p1").unwrap().peers.is_empty());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn peer_ping_round_trip() {
        let dir = temp_dir("peers-ping-test");
        let _ = std::fs::remove_dir_all(&dir);
        let store = PeerStore::new(dir.join("peers.json"), dir.join("work"));
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let handle = std::thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut line = String::new();
            BufReader::new(stream.try_clone().unwrap()).read_line(&mut line).unwrap();
            let request: PeerRequest = serde_json::from_str(line.trim()).unwrap();
            assert_eq!(request.kind, "ping");
            assert_eq!(request.token, "secret-token");
            stream.write_all(b"{\"ok\":true,\"text\":\"pong\"}\n").unwrap();
        });
        let state = store.add_peer("Desk", "127.0.0.1", port, "secret-token").unwrap();
        let id = state.peers[0].id.clone();
        assert_eq!(store.ping(&id).unwrap(), "pong");
        handle.join().unwrap();
        let _ = std::fs::remove_dir_all(&dir);
    }
}
