import { fuzzyScore } from './fuzzy';

export interface Command {
  id: string;
  title: string;
  hint?: string;
  keywords?: string;
  run: () => void;
}

export function filterCommands(commands: Command[], query: string): Command[] {
  const text = query.trim();
  if (!text) return commands;
  const scored: Array<{ command: Command; score: number }> = [];
  for (const command of commands) {
    const titleScore = fuzzyScore(text, command.title) ?? 0;
    const keywordScore = command.keywords ? (fuzzyScore(text, command.keywords) ?? 0) : 0;
    const score = Math.max(titleScore, keywordScore);
    if (score > 0) scored.push({ command, score });
  }
  scored.sort((a, b) => b.score - a.score || a.command.title.localeCompare(b.command.title));
  return scored.map((item) => item.command);
}
