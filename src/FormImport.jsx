import React, { useState } from "react";
import { compressMemberPhoto } from "./memberPhotos";
import { isDuplicatePerson, savePerson, saveRelationships } from "./familyRepository";

// Paste the Web app URL from Apps Script deployment, and the same token used there.
const FORM_EXPORT_URL = "PASTE_WEB_APP_URL_HERE";
const FORM_EXPORT_TOKEN = "PASTE_SAME_TOKEN_HERE";

const norm = v => String(v || "").normalize("NFKC").toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

function base64ToFile(b64, type, name) {
  const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  return new File([bytes], name, { type: type || "image/jpeg" });
}

export default function FormImport({ familyId, authUser, people, isAdmin, lang }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [unmatched, setUnmatched] = useState([]);
  if (!isAdmin) return null;
  const ta = lang === "ta";

  async function run() {
    setBusy(true); setMessage(""); setUnmatched([]);
    try {
      const res = await fetch(`${FORM_EXPORT_URL}?token=${encodeURIComponent(FORM_EXPORT_TOKEN)}`);
      const data = await res.json();
      if (data.error) throw new Error("Export refused: " + data.error);

      const pending = data.rows.filter(r => r["Full name"] && !people.some(p => isDuplicatePerson(p, {
        name: r["Full name"], birthYear: r["Birth year (optional)"],
      })));
      const byName = new Map(people.map(p => [norm(p.name), p.id]));
      const missing = new Set();
      let created = 0;
      const nameToId = new Map();

      for (const r of pending) {
        let photoData = "";
        if (r.photoBase64) {
          try { photoData = await compressMemberPhoto(base64ToFile(r.photoBase64, r.photoType, `${r["Full name"]}.jpg`)); }
          catch { missing.add(`photo for ${r["Full name"]}`); }
        }
        const saved = await savePerson(familyId, authUser, {
          name: r["Full name"], secondName: r["Father's name (optional)"] || "", tamil: r["Tamil name (auto)"] || "",
          gender: r["Gender"] || "unknown", birthYear: r["Birth year (optional)"] || "",
          status: r["Living or deceased"] || "unknown", role: "Family member", place: "",
          branch: "Family", photoData,
        }, { allowDuplicate: true });
        nameToId.set(norm(r["Full name"]), saved.id);
        created++;
      }

      const lookup = name => nameToId.get(norm(name)) || byName.get(norm(name));
      const links = [];
      for (const r of pending) {
        const childId = nameToId.get(norm(r["Full name"]));
        [r["Father's name (optional)"], r["Mother's name (optional)"]].forEach(parentName => {
          if (!parentName) return;
          const pid = lookup(parentName);
          if (pid) links.push({ fromId: pid, toId: childId, relationshipType: "parent" });
          else missing.add(parentName);
        });
        const spouseName = r["Spouse's name (optional)"];
        if (spouseName) {
          const sid = lookup(spouseName);
          if (sid) links.push({ fromId: childId, toId: sid, relationshipType: "spouse" });
          else missing.add(spouseName);
        }
      }
      if (links.length) await saveRelationships(familyId, authUser, links);

      setUnmatched([...missing]);
      setMessage(ta ? `${created} பேர் சேர்க்கப்பட்டனர்.` : `Added ${created} people and ${links.length} links.`);
    } catch (err) {
      setMessage(err.message || "Import failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="data-tool-card">
      <div className="data-tool-copy">
        <h3>{ta ? "படிவ பதில்களை இறக்குமதி" : "Import form responses"}</h3>
        <p>{ta ? "புதிய படிவ பதில்களை சேர்க்கும்; ஏற்கனவே உள்ளவற்றைத் தவிர்க்கும்."
          : "Adds new people from the Google Form, with their photos. Existing people are skipped."}</p>
        <button className="primary-btn" onClick={run} disabled={busy}>{busy ? "Importing…" : "Import responses"}</button>
        {message && <p role="status">{message}</p>}
        {unmatched.length > 0 && <p><small>Names not found in the family (add them, then re-run): {unmatched.join(", ")}</small></p>}
      </div>
    </div>
  );
}
