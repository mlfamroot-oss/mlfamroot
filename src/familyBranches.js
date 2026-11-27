const FALLBACK_BRANCH = "Origin not recorded";
const DEFAULT_BRANCH_LABELS = new Set(["", "family", "new branch", "new family line", "family line", "unassigned"]);
const isDefaultBranch = value => DEFAULT_BRANCH_LABELS.has(String(value || "").trim().toLocaleLowerCase());
const rootLineName = person => String(person?.name || "").trim() || FALLBACK_BRANCH;
const MAX_SECONDARY = 3;

/**
 * Resolve display-only family lines (nothing is written back to Firestore).
 *  1. An explicit branch label is authoritative; placeholder labels are derived.
 *  2. A child follows the recorded father's line, else another recorded parent's.
 *  3. A man with no recorded parents starts a line named after him.
 *  4. A woman with no recorded parents who has a husband or co-parent is married in:
 *     her own line is "Origin not recorded", and her children follow her husband's line.
 *  5. secondaryBranches (drawn as rings) = the other parent's line, plus a woman's
 *     husband's line. Spouse links alone never imply parentage.
 * Returns Map<id, { branch, secondaryBranches }>.
 */
export function getFamilyLineAssignments(people) {
  const byId = new Map(people.map(person => [person.id, person]));
  const isMale = person => person?.gender === "Male";
  const isFemale = person => person?.gender === "Female";

  // Recorded spouses plus anyone who shares a child (couples not yet saved as spouses).
  const partnersOf = person => {
    const ids = new Set((person.spouseIds || []).filter(id => byId.has(id)));
    (person.children || []).forEach(childId => (byId.get(childId)?.parentIds || []).forEach(parentId => {
      if (parentId !== person.id && byId.has(parentId)) ids.add(parentId);
    }));
    return [...ids].map(id => byId.get(id)).sort((a, b) => Number(isMale(b)) - Number(isMale(a)) || String(a.id).localeCompare(String(b.id)));
  };
  const parentsOf = person => [...new Set(person.parentIds || [])].map(id => byId.get(id)).filter(Boolean);
  const isMarriedIn = person => isFemale(person) && !parentsOf(person).length && partnersOf(person).some(isMale);

  const primary = new Map();
  const resolving = new Set();

  // The line a child inherits through this parent.
  const lineThrough = parent => {
    const own = resolvePrimary(parent);
    if (own !== FALLBACK_BRANCH || !isMarriedIn(parent)) return own;
    const husband = partnersOf(parent).find(isMale);
    return husband ? resolvePrimary(husband) : own;
  };

  function resolvePrimary(person) {
    if (!person) return FALLBACK_BRANCH;
    if (primary.has(person.id)) return primary.get(person.id);
    const explicit = String(person.branch || "").trim();
    if (!isDefaultBranch(explicit)) { primary.set(person.id, explicit); return explicit; }
    if (resolving.has(person.id)) return rootLineName(person);
    resolving.add(person.id);
    const parents = parentsOf(person).sort((a, b) => Number(isMale(b)) - Number(isMale(a)) || String(a.id).localeCompare(String(b.id)));
    let result;
    if (parents.length) result = parents.map(lineThrough).find(branch => !isDefaultBranch(branch) && branch !== FALLBACK_BRANCH) || rootLineName(person);
    else result = isMarriedIn(person) ? FALLBACK_BRANCH : rootLineName(person);
    resolving.delete(person.id);
    primary.set(person.id, result);
    return result;
  }
  people.forEach(resolvePrimary);

  return new Map(people.map(person => {
    const branch = primary.get(person.id) || FALLBACK_BRANCH;
    const candidates = parentsOf(person)
      .sort((a, b) => Number(isFemale(b)) - Number(isFemale(a)) || String(a.id).localeCompare(String(b.id)))
      .map(lineThrough);
    if (isFemale(person)) partnersOf(person).filter(isMale).forEach(husband => candidates.push(resolvePrimary(husband)));
    const secondaryBranches = [...new Set(candidates.filter(line => line && line !== branch && line !== FALLBACK_BRANCH))].slice(0, MAX_SECONDARY);
    return [person.id, { branch, secondaryBranches }];
  }));
}