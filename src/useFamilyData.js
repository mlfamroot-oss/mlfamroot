import { useMemo } from "react";

export function useFamilyData(people, matchingIds) {
  return useMemo(() => {
    const peopleById = new Map(people.map(person => [person.id, person]));
    const links = [];
    const seenSpouses = new Set();
    const neighbors = new Map(people.map(person => [person.id, new Set()]));
    people.forEach(person => {
      (person.parentIds || []).forEach(parentId => {
        if (!peopleById.has(parentId)) return;
        links.push({ source: parentId, target: person.id, type: "parent" });
        neighbors.get(parentId)?.add(person.id);
        neighbors.get(person.id)?.add(parentId);
      });
      (person.spouseIds || []).forEach(spouseId => {
        if (!peopleById.has(spouseId)) return;
        const key = [person.id, spouseId].sort().join(":");
        if (seenSpouses.has(key)) return;
        seenSpouses.add(key);
        links.push({ source: person.id, target: spouseId, type: "spouse" });
        neighbors.get(person.id)?.add(spouseId);
        neighbors.get(spouseId)?.add(person.id);
      });
    });
    const matches = matchingIds ? new Set(matchingIds) : new Set(people.map(person => person.id));
    return {
      links,
      nodes: people.map(person => ({
        id: person.id,
        person,
        matches: matches.has(person.id),
        neighbors: [...(neighbors.get(person.id) || [])],
        degree: neighbors.get(person.id)?.size || 0,
      })),
      neighbors: new Map([...neighbors].map(([id, set]) => [id, [...set]])),
    };
  }, [people, matchingIds]);
}
