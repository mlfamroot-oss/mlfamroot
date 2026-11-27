// Admin CSV import: parse, preview, duplicate matching, backup. No Firestore writes here.
// Pass your isDuplicatePerson (from familyRepository.js) as `isDuplicate`.

export function parseCsv(text) {
  const rows = [];
  let row = [], cell = "", quoted = false;
  const s = String(text || "").replace(/^\uFEFF/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell.replace(/\r$/, "")); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [headers = [], ...body] = rows.filter(r => r.some(v => v.trim()));
  return body.map(r => Object.fromEntries(headers.map((h, i) => [h.trim(), (r[i] ?? "").trim()])));
}

const split = v => String(v || "").split("|").map(x => x.trim()).filter(Boolean);

export function buildImportPlan(csvText, existingPeople, isDuplicate) {
  const records = parseCsv(csvText);
  const plan = { create: [], duplicates: [], errors: [], links: [] };
  const csvToPerson = new Map(); // CSV id -> existing or new key

  records.forEach((r, n) => {
    const name = r.fullName || r.name;
    if (!name) { plan.errors.push({ row: n + 2, message: "Missing fullName" }); return; }
    const candidate = { name, secondName: r.secondName, tamil: r.tamilName, birthYear: r.birthYear };
    const match = existingPeople.find(p => isDuplicate(p, candidate));
    if (match) {
      plan.duplicates.push({ row: n + 2, name, matchId: match.id });
      csvToPerson.set(r.id, { existingId: match.id });
    } else {
      const key = `new-${n}`;
      plan.create.push({ key, name, secondName: r.secondName || "", tamilName: r.tamilName || "",
        gender: r.gender || "unknown", birthYear: r.birthYear || "", lifeStatus: r.lifeStatus || "unknown",
        place: r.place || "", branch: "Family" /* branch is derived; never import labels */ });
      csvToPerson.set(r.id, { key });
    }
  });

  const ref = id => csvToPerson.get(id);
  records.forEach(r => {
    const from = ref(r.id);
    if (!from) return;
    split(r.parents).forEach(p => plan.links.push({ fromCsv: p, toCsv: r.id, relationshipType: "parent" }));
    split(r.spouses).forEach(s => { if (r.id < s) plan.links.push({ fromCsv: r.id, toCsv: s, relationshipType: "spouse" }); });
  });
  plan.links = plan.links.filter(l => csvToPerson.has(l.fromCsv) && csvToPerson.has(l.toCsv))
    .map(l => ({ ...l, from: csvToPerson.get(l.fromCsv), to: csvToPerson.get(l.toCsv) }));
  plan.summary = { rows: records.length, create: plan.create.length, duplicates: plan.duplicates.length, errors: plan.errors.length, links: plan.links.length };
  return plan;
}

export function backupJson(people, relationships) {
  return JSON.stringify({ exportedAt: new Date().toISOString(), people, relationships }, null, 2);
}