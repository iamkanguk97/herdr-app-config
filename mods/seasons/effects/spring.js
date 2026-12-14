const colors = {
  dark: ["#f6b8cf", "#f9cddd", "#ee9ebf"],
  light: ["#e0779f", "#ea93b4", "#d4608c"],
};

export default {
  layers: [
    {
      kind: "fall", shape: "petal", perMegapixel: 9.2, size: [6, 9], speed: [25, 35], drift: 0.35,
      opacity: { dark: 0.55, light: 0.6 }, sway: { amp: [6, 14], period: [3000, 6000] }, spin: [7000, 12000],
      colors,
    },
    {
      kind: "fall", shape: "petal", perMegapixel: 7, size: [11, 16], speed: [40, 60], drift: 0.35,
      opacity: { dark: 0.9, light: 0.9 }, sway: { amp: [10, 24], period: [2500, 5000] }, spin: [4000, 9000],
      colors,
    },
  ],
};
