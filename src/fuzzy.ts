export function fuzzyScore(query: string, target: string): number | null {
  const q = query.toLowerCase().replace(/\s+/g, '');
  if (q.length === 0) return 0;
  const lower = target.toLowerCase();
  let cursor = 0;
  let score = 0;
  let previous = -2;
  let first = -1;
  for (let i = 0; i < q.length; i++) {
    const ch = q[i];
    let found = -1;
    for (let j = cursor; j < lower.length; j++) {
      if (lower[j] === ch) {
        found = j;
        break;
      }
    }
    if (found === -1) return null;
    if (first === -1) first = found;
    const prevChar = found > 0 ? target[found - 1] : '/';
    const boundary = '/\\-_. '.includes(prevChar);
    const upperBonus =
      target[found] !== lower[found] && prevChar === prevChar.toLowerCase() ? 4 : 0;
    score += 8 + (found === previous + 1 ? 10 : 0) + (boundary ? 8 : 0) + upperBonus;
    previous = found;
    cursor = found + 1;
  }
  const baseStart = Math.max(target.lastIndexOf('/'), target.lastIndexOf('\\')) + 1;
  if (first >= baseStart) score += 15;
  score -= target.length * 0.05;
  return score;
}
