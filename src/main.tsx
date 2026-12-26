import { installTauriDevStub } from './tauri-dev-stub';
import './monaco-setup';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';

if (import.meta.env.DEV) installTauriDevStub();

createRoot(document.getElementById('root')!).render(<App />);
