import React from "react";

// Google Form and Sheet links. Change these here if the form is recreated.
export const FORM_LINKS = {
  respond: "https://docs.google.com/forms/d/e/1FAIpQLSfb7VqN7MB3rOGsezVZkCG4aUTgRw4n4qH-KT3OflhYWPkg8w/viewform",
  edit: "https://docs.google.com/forms/d/1US2On7zLv0154E4Ie9yUA8JSN_zH-H16bAO02xP47Z4/edit",
  responses: "https://docs.google.com/spreadsheets/d/1uyCJp3RSgqCmA92ETSqN2yNkNe5ux6LbA35h7-BluLw/edit",
};

// Shown to everyone on the overview page. Admin-only links appear only for owners and admins.
export default function FormLinks({ isAdmin, lang }) {
  const ta = lang === "ta";
  return (
    <div className="panel simple-page form-links-card">
      <div className="panel-heading">
        <div>
          <h2>{ta ? "உங்கள் விவரங்களைப் புதுப்பிக்கவும்" : "Update your details"}</h2>
          <p>{ta ? "உங்கள் விவரங்களை Google படிவத்தில் சமர்ப்பிக்கவும்." : "Fill in or correct your family details using the Google Form."}</p>
        </div>
      </div>
      <div className="data-tool-actions">
        <a className="primary-btn" href={FORM_LINKS.respond} target="_blank" rel="noopener noreferrer">
          {ta ? "படிவத்தைத் திற" : "Open the form"}
        </a>
      </div>
      {isAdmin && (
        <div className="data-tool-actions" style={{ marginTop: 12 }}>
          <small>{ta ? "நிர்வாகிகளுக்கு மட்டும்" : "Admins only"}</small>
          <a className="secondary-btn" href={FORM_LINKS.edit} target="_blank" rel="noopener noreferrer">
            {ta ? "படிவத்தைத் திருத்து" : "Edit the form"}
          </a>
          <a className="secondary-btn" href={FORM_LINKS.responses} target="_blank" rel="noopener noreferrer">
            {ta ? "பதில்கள் (Sheet)" : "Responses sheet"}
          </a>
        </div>
      )}
    </div>
  );
}
