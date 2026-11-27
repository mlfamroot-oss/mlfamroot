import {
  addDoc, collection, deleteDoc, doc, getDoc, getDocs, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where, writeBatch,
} from "firebase/firestore";
import { db, familyId as configuredFamilyId } from "./firebaseClient";

const familyCollection = (familyId, name) => collection(db, "families", familyId, name);

const normalizedName = value => String(value || "").normalize("NFKC").toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");

export function isDuplicatePerson(existing, candidate) {
  if (normalizedName(existing.name) !== normalizedName(candidate.name)) return false;
  const existingSecond = normalizedName(existing.secondName);
  const candidateSecond = normalizedName(candidate.secondName);
  if (existingSecond && candidateSecond && existingSecond !== candidateSecond) return false;
  const existingYear = existing.birthYear ? Number(existing.birthYear) : null;
  const candidateYear = candidate.birthYear ? Number(candidate.birthYear) : null;
  if (existingYear && candidateYear) return existingYear === candidateYear && (!existingSecond || !candidateSecond || existingSecond === candidateSecond);
  if (existingSecond && candidateSecond) return existingSecond === candidateSecond;
  const existingTamil = normalizedName(existing.tamil);
  const candidateTamil = normalizedName(candidate.tamil);
  return Boolean(existingTamil && candidateTamil && existingTamil === candidateTamil);
}

function mapFamilyRecords(peopleDocuments, relationshipDocuments) {
  const relationships = relationshipDocuments.map(snapshot => ({ id: snapshot.id, ...snapshot.data() }));
  const ids = new Set(peopleDocuments.map(snapshot=>snapshot.id));
  const parentMap = new Map();
  relationships.filter(r=>r.relationshipType==="parent"&&ids.has(r.fromId)&&ids.has(r.toId)).forEach(r=>{
    const list=parentMap.get(r.toId)||[];list.push(r.fromId);parentMap.set(r.toId,list);
  });
  // Compute generations from parent links only. Strongly connected parent
  // loops are collapsed into one reviewable tier so bad links can never push
  // generations toward the number of people in the database. Spouse links do
  // not move someone to a different generation.
  const childrenByParent = new Map([...ids].map(id => [id, []]));
  parentMap.forEach((parents, childId) => parents.forEach(parentId => childrenByParent.get(parentId)?.push(childId)));
  let nextIndex = 0;
  const indexById = new Map();
  const lowById = new Map();
  const stack = [];
  const onStack = new Set();
  const components = [];
  const visit = id => {
    indexById.set(id, nextIndex);
    lowById.set(id, nextIndex);
    nextIndex += 1;
    stack.push(id);
    onStack.add(id);
    (childrenByParent.get(id) || []).forEach(childId => {
      if (!indexById.has(childId)) {
        visit(childId);
        lowById.set(id, Math.min(lowById.get(id), lowById.get(childId)));
      } else if (onStack.has(childId)) {
        lowById.set(id, Math.min(lowById.get(id), indexById.get(childId)));
      }
    });
    if (lowById.get(id) === indexById.get(id)) {
      const component = [];
      let memberId;
      do {
        memberId = stack.pop();
        onStack.delete(memberId);
        component.push(memberId);
      } while (memberId !== id);
      components.push(component);
    }
  };
  ids.forEach(id => { if (!indexById.has(id)) visit(id); });
  const componentFor = new Map();
  components.forEach((component, componentId) => component.forEach(id => componentFor.set(id, componentId)));
  const componentParents = components.map(() => new Set());
  parentMap.forEach((parents, childId) => parents.forEach(parentId => {
    const childComponent = componentFor.get(childId);
    const parentComponent = componentFor.get(parentId);
    if (childComponent !== parentComponent) componentParents[childComponent].add(parentComponent);
  }));
  const componentGeneration = new Map();
  const generationFor = componentId => {
    if (componentGeneration.has(componentId)) return componentGeneration.get(componentId);
    const parents = [...componentParents[componentId]];
    const generation = parents.length ? Math.max(...parents.map(generationFor)) + 1 : 1;
    componentGeneration.set(componentId, generation);
    return generation;
  };
  components.forEach((_, componentId) => generationFor(componentId));
  const generationMemo = new Map([...ids].map(id => [id, componentGeneration.get(componentFor.get(id)) || 1]));
  const people = peopleDocuments.map(snapshot => {
    const data = snapshot.data();
    const parentIds = relationships.filter(r => r.relationshipType === "parent" && r.toId === snapshot.id).map(r => r.fromId);
    const children = relationships.filter(r => r.relationshipType === "parent" && r.fromId === snapshot.id).map(r => r.toId);
    const spouseIds = relationships.filter(r => r.relationshipType === "spouse" && (r.fromId === snapshot.id || r.toId === snapshot.id)).map(r => r.fromId === snapshot.id ? r.toId : r.fromId);
    return {
      id: snapshot.id,
      name: data.fullName || "",
      secondName: data.secondName || (()=>{
        const father=(parentIds||[]).map(id=>peopleDocuments.find(item=>item.id===id)).find(item=>item?.data().gender==="male");
        return father?.data().fullName || "";
      })(),
      storedSecondName: data.secondName ?? null,
      storedTamilName: data.tamilName ?? null,
      tamil: data.tamilName || "",
      photoData: data.photoData || "",
      gender: data.gender ? data.gender[0].toUpperCase() + data.gender.slice(1) : "Unknown",
      birthYear: data.birthYear ?? null,
      status: data.lifeStatus ? data.lifeStatus[0].toUpperCase() + data.lifeStatus.slice(1) : "Unknown",
      generation: generationMemo.get(snapshot.id) || 1,
      branch: data.branch || "Family",
      place: data.place || "",
      role: data.familyRole || "Family member",
      parentIds, spouseIds: [...new Set(spouseIds)], children: [...new Set(children)],
    };
  });
  return { people, relationships };
}

export async function loadFamily(familyId, userId) {
  const memberRef = doc(db, "families", familyId, "members", userId);
  const memberSnapshot = await getDoc(memberRef);
  const requestRef = doc(db, "families", familyId, "pending_users", userId);
  const requestSnapshot = memberSnapshot.exists() && memberSnapshot.data().status === "approved" ? null : await getDoc(requestRef);
  const request = requestSnapshot?.exists() ? { id: requestSnapshot.id, ...requestSnapshot.data() } : null;
  if (!memberSnapshot.exists()) return { member: null, request, people: [], relationships: [] };
  const member = { id: memberSnapshot.id, ...memberSnapshot.data() };
  if (member.status !== "approved") return { member, request, people: [], relationships: [] };

  const [peopleSnapshot, relationSnapshot] = await Promise.all([
    getDocs(familyCollection(familyId, "people")),
    getDocs(familyCollection(familyId, "relationships")),
  ]);
  return { member, request, ...mapFamilyRecords(peopleSnapshot.docs, relationSnapshot.docs) };
}

// Anyone may read this deliberately limited copy. Photos, birth years, status,
// gender, branch labels, locations and account metadata are never copied here.
export async function loadPublicFamily(familyId) {
  const [peopleSnapshot, relationshipSnapshot] = await Promise.all([
    getDocs(familyCollection(familyId, "public_people")),
    getDocs(familyCollection(familyId, "public_relationships")),
  ]);
  return mapFamilyRecords(peopleSnapshot.docs, relationshipSnapshot.docs);
}

export function watchFamily(familyId, onChange, onError) {
  let peopleDocuments = null;
  let relationDocuments = null;
  const publishWhenReady = () => {
    if (peopleDocuments && relationDocuments) onChange(mapFamilyRecords(peopleDocuments, relationDocuments));
  };
  const stopPeople = onSnapshot(familyCollection(familyId, "people"), snapshot => {
    peopleDocuments = snapshot.docs;
    publishWhenReady();
  }, onError);
  const stopRelationships = onSnapshot(familyCollection(familyId, "relationships"), snapshot => {
    relationDocuments = snapshot.docs;
    publishWhenReady();
  }, onError);
  return () => { stopPeople(); stopRelationships(); };
}

export function watchPublicFamily(familyId, onChange, onError) {
  let peopleDocuments = null;
  let relationDocuments = null;
  const publishWhenReady = () => {
    if (peopleDocuments && relationDocuments) onChange(mapFamilyRecords(peopleDocuments, relationDocuments));
  };
  const stopPeople = onSnapshot(familyCollection(familyId, "public_people"), snapshot => {
    peopleDocuments = snapshot.docs;
    publishWhenReady();
  }, onError);
  const stopRelationships = onSnapshot(familyCollection(familyId, "public_relationships"), snapshot => {
    relationDocuments = snapshot.docs;
    publishWhenReady();
  }, onError);
  return () => { stopPeople(); stopRelationships(); };
}

export async function publishPublicFamily(familyId, people, relationships) {
  const publicPeople = familyCollection(familyId, "public_people");
  const publicRelationships = familyCollection(familyId, "public_relationships");
  const [existingPeople, existingRelationships] = await Promise.all([
    getDocs(publicPeople),
    getDocs(publicRelationships),
  ]);
  const personIds = new Set(people.map(person => person.id));
  const safePeople = people.map(person => ({
    ref: doc(publicPeople, person.id),
    data: {
      fullName: String(person.name || ""),
      tamilName: person.storedTamilName,
      secondName: person.storedSecondName,
      generation: Math.max(1, Number(person.generation) || 1),
    },
  }));
  const safeRelationships = relationships.filter(relationship =>
    ["parent", "spouse"].includes(relationship.relationshipType)
      && personIds.has(relationship.fromId)
      && personIds.has(relationship.toId)
  ).map(relationship => ({
    ref: doc(publicRelationships, relationship.id),
    data: {
      fromId: relationship.fromId,
      toId: relationship.toId,
      relationshipType: relationship.relationshipType,
    },
  }));
  const existingPeopleById = new Map(existingPeople.docs.map(snapshot => [snapshot.id, snapshot.data()]));
  const existingRelationshipsById = new Map(existingRelationships.docs.map(snapshot => [snapshot.id, snapshot.data()]));
  const unchanged = (before, after) => before && Object.keys(after).every(key => before[key] === after[key]);
  const currentPeopleIds = new Set(safePeople.map(item => item.ref.id));
  const currentRelationshipIds = new Set(safeRelationships.map(item => item.ref.id));
  const operations = [
    ...safePeople.filter(item => !unchanged(existingPeopleById.get(item.ref.id), item.data)).map(item => ({ type: "set", ...item })),
    ...safeRelationships.filter(item => !unchanged(existingRelationshipsById.get(item.ref.id), item.data)).map(item => ({ type: "set", ...item })),
    ...existingPeople.docs.filter(snapshot => !currentPeopleIds.has(snapshot.id)).map(snapshot => ({ type: "delete", ref: snapshot.ref })),
    ...existingRelationships.docs.filter(snapshot => !currentRelationshipIds.has(snapshot.id)).map(snapshot => ({ type: "delete", ref: snapshot.ref })),
  ];
  // Public-copy rules verify each write against its private source document.
  // Keep batches small so they stay comfortably within Firestore's rules
  // document-access limits as well as its 500-write limit.
  for (let start = 0; start < operations.length; start += 10) {
    const batch = writeBatch(db);
    operations.slice(start, start + 10).forEach(operation => {
      if (operation.type === "set") batch.set(operation.ref, operation.data);
      else batch.delete(operation.ref);
    });
    await batch.commit();
  }
  return { people: safePeople.length, relationships: safeRelationships.length, changed: operations.length > 0 };
}

export async function savePerson(familyId, user, person, {allowDuplicate = false} = {}) {
  const existingPeople = allowDuplicate ? null : await getDocs(familyCollection(familyId, "people"));
  const duplicate = existingPeople?.docs.some(snapshot => {
    const data = snapshot.data();
    return isDuplicatePerson({name:data.fullName, secondName:data.secondName, tamil:data.tamilName, birthYear:data.birthYear}, person);
  });
  if (duplicate) {
    const error = new Error("DUPLICATE_PERSON");
    error.code = "roots/duplicate-person";
    throw error;
  }
  const personRef = doc(familyCollection(familyId, "people"));
  const data = {
    fullName: person.name.trim(),
    secondName: person.secondName?.trim() || null,
    tamilName: person.tamil.trim() || null,
    photoData: person.photoData || null,
    gender: (person.gender || "unknown").toLowerCase(),
    birthYear: person.birthYear ? Number(person.birthYear) : null,
    lifeStatus: (person.status || "unknown").toLowerCase(),
    generation: 1,
    branch: person.branch.trim() || "Family",
    place: person.place.trim() || null,
    familyRole: person.role || "Family member",
    createdBy: user.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  await setDoc(personRef, data);
  return {
    id: personRef.id, name: data.fullName, secondName: data.secondName || "", tamil: data.tamilName || "", photoData:data.photoData||"", gender: person.gender,
    birthYear: data.birthYear, status: person.status, generation: 1,
    branch: data.branch, place: data.place || "", role: data.familyRole,
    parentIds: [], spouseIds: [], children: [],
  };
}

export async function updatePersonPhoto(familyId, personId, photoData) {
  await updateDoc(doc(db,"families",familyId,"people",personId),{photoData:photoData||null,updatedAt:serverTimestamp()});
  return photoData||"";
}

export async function updatePerson(familyId, personId, person) {
  const fields={
    fullName:person.name.trim(),
    secondName:person.secondName?.trim()||null,
    tamilName:person.tamil?.trim()||null,
    gender:(person.gender||"unknown").toLowerCase(),
    birthYear:person.birthYear?Number(person.birthYear):null,
    lifeStatus:(person.status||"unknown").toLowerCase(),
    branch:person.branch?.trim()||"Family",
    place:person.place?.trim()||null,
    updatedAt:serverTimestamp(),
  };
  await updateDoc(doc(db,"families",familyId,"people",personId),fields);
  return fields;
}

export async function applyDerivedFieldsToExistingPeople(familyId, people) {
  for (let start = 0; start < people.length; start += 450) {
    const batch = writeBatch(db);
    people.slice(start, start + 450).forEach(person => {
      batch.update(doc(db,"families",familyId,"people",person.id), {
        secondName: person.secondName || null,
        generation: Math.max(1, Number(person.generation) || 1),
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
  }
  return people.length;
}

export async function saveRelationship(familyId, user, relationship) {
  const relation = {
    fromId: relationship.fromId,
    toId: relationship.toId,
    relationshipType: relationship.relationshipType,
    status: "approved",
    createdBy: user.uid,
    createdAt: serverTimestamp(),
  };
  const snapshot = await addDoc(familyCollection(familyId, "relationships"), relation);
  return { id: snapshot.id, ...relation };
}

export async function saveRelationships(familyId, user, relationships) {
  const batch = writeBatch(db);
  const saved = relationships.map(relationship => {
    const ref = doc(familyCollection(familyId, "relationships"));
    const data = {
      fromId: relationship.fromId,
      toId: relationship.toId,
      relationshipType: relationship.relationshipType,
      status: "approved",
      createdBy: user.uid,
      createdAt: serverTimestamp(),
    };
    batch.set(ref, data);
    return {id:ref.id,...data};
  });
  await batch.commit();
  return saved;
}

export async function updateRelationship(familyId, relationshipId, relationship) {
  const fields = {
    fromId: relationship.fromId,
    toId: relationship.toId,
    relationshipType: relationship.relationshipType,
  };
  await updateDoc(doc(db, "families", familyId, "relationships", relationshipId), fields);
  return {id:relationshipId, ...fields};
}

export async function deleteRelationship(familyId, relationshipId) {
  await deleteDoc(doc(db, "families", familyId, "relationships", relationshipId));
}

export async function deleteMemberAndRelationships(personId, familyId = configuredFamilyId) {
  if (!familyId) throw new Error("ROOTS family ID is not configured.");
  const relationships = familyCollection(familyId, "relationships");
  const [asParent, asChild] = await Promise.all([
    getDocs(query(relationships, where("fromId", "==", personId))),
    getDocs(query(relationships, where("toId", "==", personId))),
  ]);
  const links = new Map([...asParent.docs, ...asChild.docs].map(snapshot => [snapshot.id, snapshot.ref]));
  const refs = [...links.values()];
  // Firestore limits a write batch to 500 operations. Remove links in smaller chunks,
  // then delete the person only after every relationship cleanup batch succeeds.
  for (let start = 0; start < refs.length; start += 450) {
    const batch = writeBatch(db);
    refs.slice(start, start + 450).forEach(ref => batch.delete(ref));
    await batch.commit();
  }
  await deleteDoc(doc(db, "families", familyId, "people", personId));
  return {removedRelationships:refs.length};
}

export async function requestFamilyAccess(familyId, user) {
  const requestRef = doc(db, "families", familyId, "pending_users", user.uid);
  const existing = await getDoc(requestRef);
  if (existing.exists() && existing.data().status === "pending") return { id: existing.id, ...existing.data() };
  const data = {
    uid: user.uid,
    email: user.email || "",
    displayName: user.displayName || user.email || "Family member",
    status: "pending",
    role: "member",
    createdAt: existing.exists() && existing.data().createdAt ? existing.data().createdAt : serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  await setDoc(requestRef, data);
  return { id: user.uid, ...data };
}

export function watchJoinRequests(familyId, onChange, onError) {
  return onSnapshot(familyCollection(familyId, "pending_users"), snapshot => {
    onChange(snapshot.docs.map(item => ({ id: item.id, ...item.data() })).filter(item => item.status === "pending"));
  }, onError);
}

export async function approveJoinRequest(familyId, request, role, reviewerUid) {
  const batch = writeBatch(db);
  const memberRef = doc(db, "families", familyId, "members", request.uid);
  const requestRef = doc(db, "families", familyId, "pending_users", request.uid);
  batch.set(memberRef, {
    uid: request.uid,
    email: request.email || "",
    displayName: request.displayName || "Family member",
    role: role === "contributor" ? "contributor" : "member",
    status: "approved",
    approvedBy: reviewerUid,
    approvedAt: serverTimestamp(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.update(requestRef, { status: "approved", role: role === "contributor" ? "contributor" : "member", reviewedBy: reviewerUid, reviewedAt: serverTimestamp() });
  await batch.commit();
}

export async function rejectJoinRequest(familyId, requestId, reviewerUid) {
  await updateDoc(doc(db, "families", familyId, "pending_users", requestId), {
    status: "rejected",
    reviewedBy: reviewerUid,
    reviewedAt: serverTimestamp(),
  });
}
