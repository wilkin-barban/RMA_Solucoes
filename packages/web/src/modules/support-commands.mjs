// `/livre` (pt) ou `/libre` (es) marks this single turn for the provider. The
// command carries the question; without it the chat stays local, as before.
export function parseAskCommand(text) {
  const value = String(text ?? '').trim();
  const match = /^\/(livre|libre)(?:\s+([\s\S]*))?$/i.exec(value);
  if (!match) return null;
  return { command: match[1].toLowerCase(), question: (match[2] ?? '').trim() };
}
