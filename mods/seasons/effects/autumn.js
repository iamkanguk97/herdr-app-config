const colors = {
  dark: ["#e8553b", "#f08a32", "#e9b43c", "#c9442c"],
  light: ["#cc3b22", "#d86b16", "#c28b0c", "#a93522"],
};

export default {
  layers: [
    {
      kind: "fall", shape: "maple", perMegapixel: 4.5, size: [10, 14], speed: [35, 50], drift: 0.1,
      opacity: { dark: 0.6, light: 0.65 }, sway: { amp: [10, 22], period: [3000, 6000] }, spin: [5000, 9000],
      colors,
    },
    {
      kind: "fall", shape: "maple", perMegapixel: 5.4, size: [17, 24], speed: [60, 90], drift: 0.1,
      opacity: { dark: 0.9, light: 0.95 }, sway: { amp: [20, 45], period: [2600, 5000] }, spin: [2500, 6000],
      colors,
    },
  ],
};
