/**
 * Treasures and Maidens — Playtest Feedback Collector (Google Apps Script)
 *
 * Setup (60 seconds):
 *   1. Open your "Treasures and Maidens — Playtest Feedback" Google Sheet.
 *   2. Click Extensions -> Apps Script.
 *   3. Replace everything in Code.gs with this file and click Save.
 *   4. Click Deploy -> New deployment -> Select type: Web app
 *        - Execute as: Me
 *        - Who has access: Anyone
 *      Click Deploy, authorize once, and copy the Web app URL (ends in /exec).
 *   5. Paste that URL into FEEDBACK_ENDPOINT in src/net/feedback.js.
 */

const SHEET_NAME = 'Feedback';

function cleanStr(val, maxLen) {
  const s = String(val == null ? '' : val).trim();
  return s.length > maxLen ? s.slice(0, maxLen) + '…' : s;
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

    const feedback = cleanStr(data.feedback, 4000);
    if (!feedback) {
      return ContentService.createTextOutput(
        JSON.stringify({ ok: false, error: 'Feedback text is required.' })
      ).setMimeType(ContentService.MimeType.JSON);
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName(SHEET_NAME) || ss.getSheets()[0];

    const ratingNum = Number(data.rating);
    const rating = Number.isFinite(ratingNum) && ratingNum >= 1 && ratingNum <= 5 ? ratingNum : '';

    sheet.appendRow([
      new Date(),
      cleanStr(data.tester || 'Anonymous', 80),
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
      cleanStr(data.userAgent || '', 260),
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
