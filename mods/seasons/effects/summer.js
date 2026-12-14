export default {
  layers: [
    {
      kind: "float", shape: "glow", perMegapixel: 10, size: [14, 24],
      opacity: { dark: 1, light: 0.95 }, wander: { amp: [20, 60], period: [7000, 16000] },
      blink: { low: 0.08, period: [2200, 5200] },
      colors: { dark: ["#e3f57a", "#f0fb9e"], light: ["#b58300", "#c99a12"] },
    },
  ],
};
