/**
 * Treasures and Maidens — Playtest Feedback Collector (Google Apps Script)
 *
 * Security hardening included:
 *   - Strips invisible / zero-width / BiDi / Unicode Tag characters (blocks hidden-text prompt injection)
 *   - Neutralizes spreadsheet formula prefixes (=, +, -, @) with a leading apostrophe
 *   - Caps feedback length (1000 chars) and total sheet rows (2000) to limit spam/bloat
 *
 * Update existing deployment:
 *   1. Open your "Treasures and Maidens — Playtest Feedback" Google Sheet -> Extensions -> Apps Script.
 *   2. Replace Code.gs with this file and click Save.
 *   3. Click Deploy -> Manage deployments -> Edit (pencil icon) -> Version: "New version" -> Deploy.
 *      (Keeps your existing /exec URL unchanged!)
 */

const SHEET_NAME = 'Feedback';
const MAX_ROWS = 2000;

function stripInvisibleUnicode(str) {
  return String(str == null ? '' : str)
    // Unicode Tag block (U+E0000..U+E007F) — commonly abused to hide invisible prompt text
    .replace(/[\u{E0000}-\u{E007F}]/gu, '')
    // Zero-width spaces/joiners, BiDi overrides, soft hyphens, BOM, invisible math/format chars
    .replace(/[\u00AD\u034F\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFE00-\uFE0F\uFEFF]/g, '')
    // Non-printable control chars (preserve \n for readable multiline notes)
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
}

function neutralizeFormula(str) {
  if (!str) return '';
  // Prefix leading formula triggers (=, +, -, @, tab) so Google Sheets always stores plain text
  return /^[=+\-@\t\r]/.test(str) ? "'" + str : str;
}

function cleanStr(val, maxLen) {
  const cleaned = stripInvisibleUnicode(val).trim();
  const truncated = cleaned.length > maxLen ? cleaned.slice(0, maxLen) + '…' : cleaned;
  return neutralizeFormula(truncated);
}

function doGet() {
  return ContentService.createTextOutput(
    JSON.stringify({ ok: true, service: 'Treasures and Maidens Playtest Feedback' })
  ).setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    const raw = (e && e.postData && e.postData.contents) || '{}';
    const data = JSON.parse(raw);

    const feedback = cleanStr(data.feedback, 1000);
    if (!feedback) {
      return ContentService.createTextOutput(
        JSON.stringify({ ok: false, error: 'Feedback text is required.' })
      ).setMimeType(ContentService.MimeType.JSON);
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName(SHEET_NAME) || ss.getSheets()[0];
    if (sheet.getLastRow() >= MAX_ROWS) {
      return ContentService.createTextOutput(
        JSON.stringify({ ok: false, error: 'Feedback sheet cap reached.' })
      ).setMimeType(ContentService.MimeType.JSON);
    }

    const ratingNum = Number(data.rating);
    const rating = Number.isFinite(ratingNum) && ratingNum >= 1 && ratingNum <= 5 ? ratingNum : '';

    sheet.appendRow([
      new Date(),
      cleanStr(data.tester || 'Anonymous', 60),
      cleanStr(data.category || 'General', 40),
      rating,
      feedback,
      cleanStr(data.mode || '', 60),
      cleanStr(data.device || '', 80),
      cleanStr(data.roundPhase || '', 80),
      cleanStr(data.outcome || '', 120),
      cleanStr(data.playmat || '', 60),
      cleanStr(data.build || '', 40),
      'New',
      cleanStr(data.userAgent || '', 240),
    ]);

    return ContentService.createTextOutput(JSON.stringify({ ok: true })).setMimeType(
      ContentService.MimeType.JSON
    );
  } catch (err) {
    return ContentService.createTextOutput(
      JSON.stringify({ ok: false, error: String(err) })
    ).setMimeType(ContentService.MimeType.JSON);
  } finally {
    try {
      lock.releaseLock();
    } catch (_) {}
  }
}
