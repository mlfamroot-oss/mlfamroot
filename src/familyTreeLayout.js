const NODE_GAP = 205;
const ROW_GAP = 205;

const birthYearOf = person => {
  const year = Number(person.birthYear);
  return Number.isInteger(year) && year > 0 ? year : null;
};

// Order every generation chronologically, oldest to youngest. People without
// a usable birth year stay at the end in a stable name order.
const compareBirthOrder = (a, b) => {
  const yearA = birthYearOf(a);
  const yearB = birthYearOf(b);
  if (yearA !== yearB) {
    if (yearA == null) return 1;
    if (yearB == null) return -1;
    return yearA - yearB;
  }
  return (a.name || "").localeCompare(b.name || "")
    || (a.branch || "").localeCompare(b.branch || "")
    || String(a.id).localeCompare(String(b.id));
};

// Each row is one relationship-derived generation and is ordered by birth year.
// Relationships remain explicit in the connectors; spouse links never change a
// person's generation or chronological position.
export function layoutFamilyTree(people) {
  if (!people.length) return { nodes: [], edges: [], width: 0, height: 0 };
  const byId = new Map(people.map(person => [person.id, person]));
  const generations = [...new Set(people.map(person => Math.max(1, Number(person.generation) || 1)))].sort((a, b) => a - b);
  const rows = new Map(generations.map(generation => [generation, people.filter(person => person.generation === generation).sort(compareBirthOrder)]));
  const spousePairs = [];
  const seen = new Set();
  people.forEach(person => (person.spouseIds || []).forEach(spouseId => {
    if (!byId.has(spouseId)) return;
    const key = [person.id, spouseId].sort().join(":");
    if (!seen.has(key)) { seen.add(key); spousePairs.push([person.id, spouseId]); }
  }));
  const parentIdsFor = person => (person.parentIds || []).filter(id => byId.has(id));

  const positions = new Map();
  let maxCount = 0;
  generations.forEach((generation, rowIndex) => {
    const row = rows.get(generation) || [];
    maxCount = Math.max(maxCount, row.length);
    row.forEach((person, index) => positions.set(person.id, { x: index * NODE_GAP, y: rowIndex * ROW_GAP, generation }));
  });
  const width = Math.max(700, (maxCount - 1) * NODE_GAP + 180);
  generations.forEach(generation => {
    const row = rows.get(generation) || [];
    const rowWidth = Math.max(0, (row.length - 1) * NODE_GAP);
    row.forEach((person, index) => positions.set(person.id, { x: (width - rowWidth) / 2 + index * NODE_GAP, y: generations.indexOf(generation) * ROW_GAP, generation }));
  });
  const nodes = people.map(person => ({ ...person, ...positions.get(person.id) }));
  const edges = [];
  spousePairs.forEach(([a, b]) => edges.push({ id: `s:${a}:${b}`, type: "spouse", from: a, to: b }));
  people.forEach(child => {
    const parents = parentIdsFor(child);
    if (!parents.length) return;
    const parentPositions = parents.map(id => positions.get(id)).filter(Boolean);
    const childPosition = positions.get(child.id);
    if (!parentPositions.length || !childPosition) return;
    edges.push({ id: `p:${parents.join(":")}:${child.id}`, type: "parent", from: parents[0], parents, to: child.id, sourceX: parentPositions.reduce((sum, position) => sum + position.x, 0) / parentPositions.length, sourceY: Math.max(...parentPositions.map(position => position.y)) + 28, targetX: childPosition.x, targetY: childPosition.y - 28 });
  });
  return { nodes, edges, width, height: Math.max(360, (generations.length - 1) * ROW_GAP + 150), generations };
}
