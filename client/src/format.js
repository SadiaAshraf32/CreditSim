export const rs = (n) => (n === null || n === undefined ? "-" : "Rs " + Math.round(n).toLocaleString("en-PK"));

export const duration = (months) => {
  if (months === null || months === undefined) return "Never (within 50 years)";
  const y = Math.floor(months / 12), m = months % 12;
  if (y === 0) return `${m} month${m === 1 ? "" : "s"}`;
  if (m === 0) return `${y} year${y === 1 ? "" : "s"}`;
  return `${y} yr ${m} mo`;
};

export const pct = (n) => `${Number(n).toFixed(2).replace(/\.?0+$/, "")}%`;
