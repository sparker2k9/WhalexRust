import type { BotLooks } from './api';

export function BotAvatar({
  name,
  avatar,
  outfit,
  looks,
  size = 24,
}: {
  name: string;
  avatar: string;
  outfit: string;
  looks: BotLooks | null;
  size?: number;
}) {
  const initial = (name.trim()[0] ?? '?').toUpperCase();
  const badge = looks?.outfits.find((o) => o.id === outfit)?.badge;
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return (
    <span
      className={`bot-avatar c${hash % 8}`}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.52) }}
    >
      <span className="bot-avatar-face">{avatar || initial}</span>
      {badge && (
        <span className="bot-avatar-outfit" style={{ fontSize: Math.round(size * 0.45) }}>
          {badge}
        </span>
      )}
    </span>
  );
}
