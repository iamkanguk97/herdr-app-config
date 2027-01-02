// No herdr import: tests run this file under plain Node.
// A card is { terminal, at }. What it says comes from the agent's status now, so it never tells old news.

export const CARDS_KEY = "agent-cards.cards";
export const FINISHED_FOR = 20_000;
// A notification can come before agents() has the status it is about.
export const GRACE = 3000;

export function cardFrom(note, now) {
  const terminal = note?.action?.name === "agent.focus" ? note.action.args?.terminal : null;
  return terminal ? { terminal, at: now } : null;
}

export const add = (cards, card) => [card, ...cards.filter((c) => c.terminal !== card.terminal)];
export const remove = (cards, card) => cards.filter((c) => c.terminal !== card.terminal || c.at !== card.at);

// active: Herdr is the active window. shown: how long the card has been on screen while it was.
export function stateOf(card, agent, { active, shown, now }) {
  if (!agent || (agent.focused && active)) return "over";
  if (agent.status === "blocked") return "asks";
  if (agent.status === "done") return shown < FINISHED_FOR ? "finished" : "over";
  return now - card.at < GRACE ? "soon" : "over";
}

const SIGN = /^[^\p{L}\p{N}\s]\s+/u;
const PATH = /^[~/]/;

// Agents put a sign and a space before the title, and some set only their own name or the folder.
export function taskOf({ title, space_name, program }) {
  const task = (title ?? "").trim().replace(SIGN, "");
  const known = [space_name, program?.name].some((name) => name?.toLowerCase() === task.toLowerCase());
  return known || PATH.test(task) ? "" : task;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export function ageOf(ms) {
  if (ms < MINUTE) return "방금";
  if (ms < HOUR) return `${Math.floor(ms / MINUTE)}분`;
  if (ms < DAY) return `${Math.floor(ms / HOUR)}시간`;
  return `${Math.floor(ms / DAY)}일`;
}
