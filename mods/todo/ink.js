// No herdr import: tests run this file under plain Node.

const READABLE = 4.5;
const HEX = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i;

const parts = (hex) => [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));

function light(color) {
  const [r, g, b] = parts(HEX.exec(color)[1]).map((part) => {
    const x = part / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a, b) {
  const [dark, bright] = [light(a), light(b)].sort((x, y) => x - y);
  return (bright + 0.05) / (dark + 0.05);
}

export function over(color, ground) {
  const [top, under] = [HEX.exec(color), HEX.exec(ground)];
  if (!top?.[2] || !under) return color;
  const alpha = parseInt(top[2], 16) / 255;
  const below = parts(under[1]);
  return `#${parts(top[1]).map((part, i) => Math.round(part * alpha + below[i] * (1 - alpha)).toString(16).padStart(2, "0")).join("")}`;
}

// On a ground that is still see-through nothing can be measured, and the ink stays.
export function inkOn(ink, ground, other) {
  const solid = HEX.test(ink) && HEX.exec(ground)?.[2] === undefined && HEX.test(ground);
  return solid && contrast(ink, ground) < READABLE ? other : ink;
}
