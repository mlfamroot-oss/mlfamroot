import React, { useState } from "react";
import { buildImportPlan, backupJson } from "./csvImport";
import { isDuplicatePerson, savePerson, saveRelationships } from "./familyRepository";

// Admin-only card for the Data & backup page: backup, preview, then import.
export default function ImportPanel({ familyId, authUser, people, relationships, isAdmin, lang }) {
  const [plan, setPlan] = useState(null);
  const [fileName, setFileName] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  if (!isAdmin) return null;
  const ta = lang === "ta";
  const today = new Date().toISOString().slice(0, 10);

  async function chooseFile(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setFileName(file.name);
    setPlan(buildImportPlan(text, people, isDuplicatePerson));
    setMessage("");
  }

  function downloadBackup() {
    const url = URL.createObjectURL(new Blob([backupJson(people, relationships)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${familyId}-backup-${today}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function runImport() {
    if (!plan) return;
    const ok = window.confirm(`Import ${plan.summary.create} new people and ${plan.summary.links} links? Download a backup first.`);
    if (!ok) return;
    setBusy(true);
    setMessage("");
    try {
      const keyToId = new Map();
      for (const p of plan.create) {
        console.log("[import] creating person", p.name);
        const saved = await savePerson(familyId, authUser, {
          name: p.name, secondName: p.secondName, tamil: p.tamilName, gender: p.gender,
          birthYear: p.birthYear, status: p.lifeStatus, role: "Family member", place: p.place,
          branch: "Family", photoData: "",
        }, { allowDuplicate: true });
        keyToId.set(p.key, saved.id);
      }
      const resolve = ref => ref.existingId || keyToId.get(ref.key);
      // Skip links that already exist (in either direction for spouses) so re-running is safe.
      const existing = new Set(relationships.map(r => `${r.fromId}|${r.toId}|${r.relationshipType}`));
      const seen = new Set();
      const rels = plan.links
        .map(l => ({ fromId: resolve(l.from), toId: resolve(l.to), relationshipType: l.relationshipType }))
        .filter(r => r.fromId && r.toId)
        .filter(r => {
          const keys = [`${r.fromId}|${r.toId}|${r.relationshipType}`];
          if (r.relationshipType === "spouse") keys.push(`${r.toId}|${r.fromId}|spouse`);
          if (keys.some(k => existing.has(k) || seen.has(k))) return false;
          seen.add(keys[0]);
          return true;
        });
      console.log("[import] links to save", rels.length, rels.slice(0, 3));
      if (rels.length) {
        try {
          await saveRelationships(familyId, authUser, rels);
        } catch (err) {
          console.error("[import] relationship save failed", err.code, err.message, rels);
          throw err;
        }
      }
      setMessage(ta ? `${plan.create.length} பேர், ${rels.length} இணைப்புகள் சேர்க்கப்பட்டன.`
        : `Imported ${plan.create.length} people and ${rels.length} links.`);
      setPlan(null);
    } catch (error) {
      console.error("[import] failed", error.code, error.message, error);
      setMessage(error.message || "Import failed. Nothing more was saved after the error.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="data-tool-card">
      <div className="data-tool-icon"><b>CSV</b></div>
      <div className="data-tool-copy">
        <h3>{ta ? "CSV இறக்குமதி" : "Import CSV"}</h3>
        <p>{ta ? "முதலில் காப்புப்பிரதி எடுக்கவும். பின்னர் கோப்பைத் தேர்ந்தெடுத்து முன்னோட்டம் பாருங்கள்."
          : "Download a backup first, then choose a CSV and review the preview before importing."}</p>
        <div className="data-tool-actions">
          <button className="secondary-btn" onClick={downloadBackup} disabled={busy}>Backup (JSON)</button>
          <input type="file" accept=".csv,text/csv" onChange={chooseFile} disabled={busy} />
        </div>
        {plan && (
          <div className="import-preview" role="status">
            <p><b>{fileName}</b></p>
            <p>Rows: {plan.summary.rows} · New: {plan.summary.create} · Duplicates (skipped): {plan.summary.duplicates} · Errors: {plan.summary.errors} · Links in file: {plan.summary.links}</p>
            {plan.duplicates.length > 0 && <p><small>Duplicates: {plan.duplicates.slice(0, 20).map(d => `${d.name} (row ${d.row})`).join(", ")}</small></p>}
            {plan.errors.length > 0 && <p><small>Errors: {plan.errors.map(e => `row ${e.row}: ${e.message}`).join("; ")}</small></p>}
            <button className="primary-btn" onClick={runImport} disabled={busy || plan.summary.create + plan.summary.links === 0}>
              {busy ? "Importing…" : "Import now"}
            </button>
          </div>
        )}
        {message && <p role="status">{message}</p>}
      </div>
    </div>
  );
}