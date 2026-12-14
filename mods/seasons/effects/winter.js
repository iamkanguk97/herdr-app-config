export default {
  layers: [
    {
      kind: "fall", shape: "dot", perMegapixel: 18.2, size: [2, 4.5], speed: [25, 40], drift: 0,
      opacity: { dark: 0.5, light: 0.65 }, sway: { amp: [4, 10], period: [3000, 6000] }, spin: null,
      colors: { dark: ["#dfe8f3"], light: ["#7f9fbf"] },
    },
    {
      kind: "fall", shape: "snowflake", perMegapixel: 9.2, size: [10, 17], speed: [50, 75], drift: 0,
      opacity: { dark: 0.85, light: 0.9 }, sway: { amp: [8, 20], period: [2500, 5500] }, spin: [9000, 16000],
      colors: { dark: ["#ffffff"], light: ["#5f86ad"] },
    },
  ],
};
