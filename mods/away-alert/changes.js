// No herdr import: tests run this file under plain Node.

export const statuses = (agents) => new Map(agents.map((a) => [a.address, a.status]));

// Herdr says "done" for a finish nobody saw and "idle" once seen. The focused pane may go straight to "idle"
// even though the person is in another app, so both count.
const ended = (before, now) => before === "working" && (now === "done" || now === "idle");
const asks = (before, now) => now === "blocked" && before !== undefined && before !== "blocked";

export function notesFor(before, agents) {
  return agents.flatMap(({ address, status, space_name: space }) => {
    const old = before.get(address);
    if (ended(old, status)) return [{ title: "Herdr App finished", body: `${space} 작업이 끝났습니다.` }];
    if (asks(old, status)) return [{ title: "Herdr App needs you", body: `${space}에 도움을 주세요.` }];
    return [];
  });
}
