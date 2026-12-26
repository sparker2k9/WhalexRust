import { useState } from 'react';

interface SettingsProps {
  fontSize: number;
  termFontSize: number;
  onFontSize: (n: number) => void;
  onTermFontSize: (n: number) => void;
  onClose: () => void;
}

export function Settings({ fontSize, termFontSize, onFontSize, onTermFontSize, onClose }: SettingsProps) {
  const [e, setE] = useState(fontSize);
  const [t, setT] = useState(termFontSize);
  return (
    <div className="palette-backdrop" onClick={onClose}>
      <div className="palette" onClick={(ev) => ev.stopPropagation()} style={{ width: 360 }}>
        <div style={{ padding: 14, fontSize: 14, fontWeight: 600 }}>Settings</div>
        <div style={{ padding: '0 14px 14px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <span>Editor font size</span>
            <input
              type="number"
              min={10}
              max={24}
              value={e}
              onChange={(ev) => {
                const n = parseInt(ev.target.value, 10);
                if (!Number.isNaN(n)) {
                  setE(n);
                  onFontSize(n);
                }
              }}
              style={{ width: 60 }}
            />
          </label>
          <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <span>Terminal font size</span>
            <input
              type="number"
              min={10}
              max={24}
              value={t}
              onChange={(ev) => {
                const n = parseInt(ev.target.value, 10);
                if (!Number.isNaN(n)) {
                  setT(n);
                  onTermFontSize(n);
                }
              }}
              style={{ width: 60 }}
            />
          </label>
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button className="primary" onClick={onClose}>
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
