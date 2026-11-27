// ROOTS minimal family form (v2). Paste into script.google.com, replacing the old code.
// Run createRootsForm() ONCE to make a new form. If the sheet already exists, run installTrigger() instead.

const SHEET_NAME_TAMIL = "Tamil name (auto)";

function createRootsForm() {
  const form = FormApp.create("ROOTS - Family details")
    .setDescription("Full name, gender and living or deceased are required. Everything else is optional.")
    .setLimitOneResponsePerUser(false);

  form.addTextItem().setTitle("Full name").setRequired(true);
  form.addMultipleChoiceItem().setTitle("Gender").setChoiceValues(["Male", "Female"]).setRequired(true);
  form.addTextItem().setTitle("Birth year (optional)").setRequired(false);
  form.addMultipleChoiceItem().setTitle("Living or deceased").setChoiceValues(["Living", "Deceased"]).setRequired(true);
  form.addTextItem().setTitle("Father's name (optional)").setRequired(false);
  form.addTextItem().setTitle("Mother's name (optional)").setRequired(false);
  form.addTextItem().setTitle("Spouse's name (optional)").setRequired(false);
  // Photo: add a "File upload" question by hand in the form editor (Apps Script cannot add it).

  const ss = SpreadsheetApp.create("ROOTS - Responses");
  form.setDestination(FormApp.DestinationType.SPREADSHEET, ss.getId());
  installTrigger(ss.getId());

  Logger.log("Form (respond): " + form.getPublishedUrl());
  Logger.log("Form (edit):    " + form.getEditUrl());
  Logger.log("Sheet:          " + ss.getUrl());
}

// Run this if the sheet exists and the translation is not updating. Replaces old triggers.
function installTrigger(sheetId) {
  const id = sheetId || "1soHHxzFx0T_XpGyugjXGd1pj0C0AYA4PrVgpc1ZuNj8";
  ScriptApp.getProjectTriggers().forEach(t => {
    if (t.getHandlerFunction() === "onRootsSubmit") ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger("onRootsSubmit").forSpreadsheet(SpreadsheetApp.openById(id)).onFormSubmit().create();
  Logger.log("Translation trigger installed for sheet " + id);
}

// Fills the Tamil column from the English full name on each new response.
function onRootsSubmit(e) {
  const sheet = e.range.getSheet();
  const row = e.range.getRow();
  const lastCol = sheet.getLastColumn();
  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  const nameCol = headers.indexOf("Full name") + 1;
  if (nameCol === 0) return;
  let tamilCol = headers.indexOf(SHEET_NAME_TAMIL) + 1;
  if (tamilCol === 0) {                       // add the Tamil column once
    tamilCol = lastCol + 1;
    sheet.getRange(1, tamilCol).setValue(SHEET_NAME_TAMIL);
  }
  const name = sheet.getRange(row, nameCol).getValue();
  const tamilCell = sheet.getRange(row, tamilCol);
  if (!name || tamilCell.getValue()) return;
  try {
    tamilCell.setValue(LanguageApp.translate(String(name), "en", "ta"));
  } catch (err) {
    tamilCell.setValue("(translate failed: " + err.message + ")");
  }
}

const EXPORT_TOKEN = "change-this-to-a-long-random-word";
const EXPORT_SHEET_ID = "1uyCJp3RSgqCmA92ETSqN2yNkNe5ux6LbA35h7-BluLw";

function doGet(e) {
  const out = ContentService.createTextOutput();
  out.setMimeType(ContentService.MimeType.JSON);
  if (!e || !e.parameter || e.parameter.token !== EXPORT_TOKEN) {
    out.setContent(JSON.stringify({ error: "unauthorized" }));
    return out;
  }
  const sheet = SpreadsheetApp.openById(EXPORT_SHEET_ID).getSheets()[0];
  const values = sheet.getDataRange().getValues();
  const headers = values[0];
  const photoCol = headers.findIndex(h => /photo/i.test(String(h)));
  const rows = values.slice(1).map((r, i) => {
    const o = { row: i + 2 };
    headers.forEach((h, j) => { o[String(h)] = r[j]; });
    const link = photoCol >= 0 ? String(r[photoCol] || "") : "";
    const m = link.match(/[?&]id=([\w-]+)/) || link.match(/\/d\/([\w-]+)/);
    if (m) {
      try {
        const blob = DriveApp.getFileById(m[1]).getBlob();
        o.photoBase64 = Utilities.base64Encode(blob.getBytes());
        o.photoType = blob.getContentType();
      } catch (err) {
        o.photoError = err.message;
      }
    }
    return o;
  });
  out.setContent(JSON.stringify({ rows: rows }));
  return out;
}
