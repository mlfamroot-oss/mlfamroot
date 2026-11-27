export const graphTheme = {
  background: "#0d0f14",
  panel: "#151922",
  border: "#2b3140",
  text: "#e7eaf0",
  muted: "#8a93a6",
  edge: "#3a4256",
  branch: ["#34d3b6", "#f5b14a", "#a78bfa", "#f472b6", "#60a5fa", "#a3e635", "#fb7185", "#7b8497", "#4a5266"],
  generation: ["#60a5fa", "#34d3b6", "#f5b14a", "#f472b6", "#a78bfa", "#93c5fd"],
};

export function colorForPerson(person, mode) {
  if (mode === "generation") return graphTheme.generation[(Math.max(1, Number(person.generation) || 1) - 1) % graphTheme.generation.length];
  const key = person.branch || "Family";
  let hash = 0;
  for (let i = 0; i < key.length; i += 1) hash = (hash * 31 + key.charCodeAt(i)) | 0;
  return graphTheme.branch[Math.abs(hash) % graphTheme.branch.length];
}

export function colorsForBranches(branches) {
  const assigned = new Map();
  const used = new Set();
  branches.forEach(branch => {
    let hash = 0;
    for (let i = 0; i < branch.length; i += 1) hash = (hash * 31 + branch.charCodeAt(i)) | 0;
    let index = Math.abs(hash) % graphTheme.branch.length;
    for (let attempt = 0; attempt < graphTheme.branch.length && used.has(index); attempt += 1) index = (index + 1) % graphTheme.branch.length;
    assigned.set(branch, graphTheme.branch[index]);
    used.add(index);
  });
  return assigned;
}
