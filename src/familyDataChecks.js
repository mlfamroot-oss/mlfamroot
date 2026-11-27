const displayName = person => [person?.name, person?.secondName].filter(Boolean).join(" ") || "Unknown member";

/** Find actionable data-quality observations from the currently loaded family records. */
export function buildFamilyDataChecks(people) {
  const byId = new Map(people.map(person => [person.id, person]));
  const checks = [];
  const seen = new Set();
  const add = (id, personId, severity, message, tamilMessage) => {
    if (seen.has(id)) return;
    seen.add(id);
    checks.push({ id, personId, severity, message, tamilMessage });
  };

  people.forEach(child => {
    const parentIds = [...new Set(child.parentIds || [])];
    const parents = parentIds.map(id => byId.get(id)).filter(Boolean);

    if (parentIds.includes(child.id)) {
      add(`self-parent:${child.id}`, child.id, "error",
        `${displayName(child)} is recorded as their own parent.`,
        `${displayName(child)} அவர்களின் சொந்தப் பெற்றோராகப் பதிவு செய்யப்பட்டுள்ளார்.`);
    }

    parentIds.filter(id => !byId.has(id)).forEach(id => {
      add(`missing-parent:${child.id}:${id}`, child.id, "error",
        `${displayName(child)} has a parent link to a missing member record.`,
        `${displayName(child)} காணப்படாத குடும்ப உறுப்பினர் பதிவுடன் பெற்றோர் இணைப்பில் உள்ளார்.`);
    });

    if (parents.length === 1) {
      const knownParent = parents[0];
      const possibleSecondParents = [...new Set(knownParent.spouseIds || [])]
        .map(id => byId.get(id))
        .filter(person => person && person.id !== child.id && !parentIds.includes(person.id));
      possibleSecondParents.forEach(possibleParent => {
        add(`possible-parent:${child.id}:${possibleParent.id}`, child.id, "info",
          `${displayName(child)} is linked only to ${displayName(knownParent)}. Add ${displayName(possibleParent)} as the second parent if correct.`,
          `${displayName(child)} ${displayName(knownParent)} அவர்களுடன் மட்டும் இணைக்கப்பட்டுள்ளார். சரியாக இருந்தால் ${displayName(possibleParent)}-ஐ இரண்டாவது பெற்றோராகச் சேர்க்கவும்.`);
      });
    }

    const childYear = Number(child.birthYear);
    if (Number.isFinite(childYear) && childYear > 0) {
      parents.forEach(parent => {
        const parentYear = Number(parent.birthYear);
        if (!Number.isFinite(parentYear) || parentYear <= 0) return;
        const ageGap = childYear - parentYear;
        if (ageGap < 16) {
          add(`age-gap:${parent.id}:${child.id}`, parent.id, "warning",
            `${displayName(parent)}${parentYear ? ` (${parentYear})` : ""} is only ${Math.abs(ageGap)} years ${ageGap < 0 ? "younger than" : "older than"} child ${displayName(child)} (${childYear}). Check the years.`,
            `${displayName(parent)} (${parentYear}) மற்றும் குழந்தை ${displayName(child)} (${childYear}) ஆகியோரின் வயது வித்தியாசம் ${Math.abs(ageGap)} ஆண்டுகள் மட்டுமே. ஆண்டுகளைச் சரிபார்க்கவும்.`);
        } else if (ageGap > 65) {
          add(`age-gap:${parent.id}:${child.id}`, parent.id, "warning",
            `${displayName(parent)} (${parentYear}) is ${ageGap} years older than child ${displayName(child)} (${childYear}). Check the years.`,
            `${displayName(parent)} (${parentYear}) மற்றும் குழந்தை ${displayName(child)} (${childYear}) இடையே ${ageGap} ஆண்டுகள் வித்தியாசம் உள்ளது. ஆண்டுகளைச் சரிபார்க்கவும்.`);
        }
      });
    }
  });

  people.forEach(person => {
    (person.spouseIds || []).forEach(spouseId => {
      if (spouseId === person.id) {
        add(`self-spouse:${person.id}`, person.id, "error",
          `${displayName(person)} is recorded as their own spouse.`,
          `${displayName(person)} அவர்களின் சொந்தத் துணையாகப் பதிவு செய்யப்பட்டுள்ளார்.`);
      } else if (!byId.has(spouseId)) {
        add(`missing-spouse:${person.id}:${spouseId}`, person.id, "error",
          `${displayName(person)} has a spouse link to a missing member record.`,
          `${displayName(person)} காணப்படாத குடும்ப உறுப்பினர் பதிவுடன் துணைவர் இணைப்பில் உள்ளார்.`);
      }
    });
  });

  // A cycle in parent links makes generation and ancestry misleading. Walk each
  // branch with a path set and report the first person closing that cycle.
  const visited = new Set();
  const active = new Set();
  const walk = person => {
    if (!person || visited.has(person.id)) return;
    active.add(person.id);
    (person.parentIds || []).forEach(parentId => {
      if (!byId.has(parentId)) return;
      if (active.has(parentId)) {
        add(`parent-cycle:${parentId}:${person.id}`, person.id, "error",
          `A parent connection creates a loop involving ${displayName(person)}. Review this family link.`,
          `${displayName(person)} அவர்களைச் சுற்றி பெற்றோர் இணைப்பில் சுழற்சி உள்ளது. இந்த உறவைச் சரிபார்க்கவும்.`);
      } else walk(byId.get(parentId));
    });
    active.delete(person.id);
    visited.add(person.id);
  };
  people.forEach(walk);

  const duplicateGroups = new Map();
  people.forEach(person => {
    const name = displayName(person).normalize("NFKC").toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    if (!name || name === "unknown member") return;
    const key = `${name}:${Number(person.birthYear) || ""}`;
    const group = duplicateGroups.get(key) || [];
    group.push(person);
    duplicateGroups.set(key, group);
  });
  duplicateGroups.forEach(group => {
    if (group.length < 2) return;
    group.forEach(person => add(`duplicate:${person.id}`, person.id, "warning",
      `${displayName(person)} has the same name and birth year as another family member. Check that these are separate people.`,
      `${displayName(person)} அதே பெயர் மற்றும் பிறந்த ஆண்டுடன் மற்றொரு உறுப்பினருக்கும் உள்ளது. இருவரும் வேறு நபர்களா எனச் சரிபார்க்கவும்.`));
  });

  const order = { error: 0, warning: 1, info: 2 };
  return checks.sort((a, b) => order[a.severity] - order[b.severity] || a.message.localeCompare(b.message));
}
