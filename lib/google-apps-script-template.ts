/**
 * Mã nguồn Google Apps Script (dán 1 lần duy nhất vào file Google Sheet của công ty)
 * Hỗ trợ nhiều tab nhân sự khác nhau, tự nhận diện vị trí cột theo tên tiêu đề,
 * chỉ ghi 3 cột dữ liệu thô (MSG, Chi Phí, Lượt Mua) để giữ nguyên công thức & dropdown.
 */
export const GOOGLE_APPS_SCRIPT_CODE = `// ============================================================
// AutoAds Facebook -> Google Sheet Sync (Web App)
// Dán vào: Tiện ích mở rộng (Extensions) -> Apps Script
// Sau đó bấm: Triển khai (Deploy) -> Tùy chọn triển khai mới -> Ứng dụng web
//   - Thực thi dưới dạng: Tôi (Me)
//   - Ai có quyền truy cập: Bất kỳ ai (Anyone)
// ============================================================

// (Tùy chọn) Đặt mã bảo mật nếu bạn cũng nhập mã này trên trang web AutoAds
const WEBHOOK_SECRET = "";

function normalizeText_(val) {
  if (val === null || val === undefined) return "";
  return String(val)
    .normalize("NFD")
    .replace(/[\\u0300-\\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/\\s+/g, " ")
    .trim();
}

function formatDateKey_(val) {
  if (!val) return "";
  if (Object.prototype.toString.call(val) === "[object Date]" && !isNaN(val.getTime())) {
    const tz = Session.getScriptTimeZone() || "Asia/Ho_Chi_Minh";
    return Utilities.formatDate(val, tz, "d/M/yyyy");
  }
  const s = String(val).trim();
  // Định dạng dd/MM/yyyy hoặc d/M/yyyy
  const m1 = s.match(/^0?(\\d{1,2})[\\/-]0?(\\d{1,2})[\\/-](\\d{4})$/);
  if (m1) {
    return parseInt(m1[1], 10) + "/" + parseInt(m1[2], 10) + "/" + m1[3];
  }
  // Định dạng yyyy-MM-dd
  const m2 = s.match(/^(\\d{4})-0?(\\d{1,2})-0?(\\d{1,2})$/);
  if (m2) {
    return parseInt(m2[3], 10) + "/" + parseInt(m2[2], 10) + "/" + m2[1];
  }
  return s;
}

function findHeaderRowAndCols_(values) {
  const maxScan = Math.min(values.length, 6);
  for (let r = 0; r < maxScan; r++) {
    const row = values[r];
    const cols = {};
    for (let c = 0; c < row.length; c++) {
      const h = normalizeText_(row[c]);
      if (!h) continue;
      if (h === "ngay" || h.indexOf("ngay") === 0) cols.date = c;
      else if (h === "nguon" || h.indexOf("nguon") === 0) cols.source = c;
      else if (h.indexOf("khung gio") !== -1 || h === "gio") cols.slot = c;
      else if (h.indexOf("noi dung") !== -1 || h.indexOf("dich vu") !== -1) cols.service = c;
      else if (h === "msg" || h === "tin nhan" || h === "mess" || h === "inbox") cols.msg = c;
      else if (h === "chi phi" || h === "chi tieu" || h === "spend") cols.spend = c;
      else if (h === "luot mua" || h === "don hang" || h === "purchase" || h === "don") cols.purchases = c;
      else if (h.indexOf("ten nv") !== -1 || h.indexOf("nhan su") !== -1 || h === "nv") cols.staff = c;
    }
    if (cols.date !== undefined && cols.service !== undefined && cols.spend !== undefined) {
      return { headerRowIndex: r, cols: cols };
    }
  }
  return null;
}

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents || "{}");
    if (WEBHOOK_SECRET && body.secret !== WEBHOOK_SECRET) {
      return jsonOut_({ ok: false, error: "Sai mã bảo mật (WEBHOOK_SECRET)." });
    }

    const sheetTabName = String(body.sheetTabName || "").trim();
    const items = Array.isArray(body.items) ? body.items : [];
    const appendIfMissing = Boolean(body.appendIfMissing);

    if (!sheetTabName) {
      return jsonOut_({ ok: false, error: "Thiếu tên tab Sheet (sheetTabName)." });
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let sheet = ss.getSheetByName(sheetTabName);
    if (!sheet) {
      // Thử tìm không phân biệt hoa thường / dấu
      const targetNorm = normalizeText_(sheetTabName);
      const allSheets = ss.getSheets();
      for (let i = 0; i < allSheets.length; i++) {
        if (normalizeText_(allSheets[i].getName()) === targetNorm) {
          sheet = allSheets[i];
          break;
        }
      }
    }

    if (!sheet) {
      return jsonOut_({
        ok: false,
        error: 'Không tìm thấy tab "' + sheetTabName + '" trong file Google Sheet.',
      });
    }

    const lastRow = sheet.getLastRow();
    const lastCol = Math.max(sheet.getLastColumn(), 13);
    const values = lastRow > 0 ? sheet.getRange(1, 1, lastRow, lastCol).getValues() : [];
    const headerInfo = findHeaderRowAndCols_(values);

    if (!headerInfo) {
      return jsonOut_({
        ok: false,
        error: 'Không tìm thấy dòng tiêu đề (Ngày / Nội dung / Chi Phí) trong tab "' + sheet.getName() + '".',
      });
    }

    const cols = headerInfo.cols;
    const results = [];
    let updatedCount = 0;
    let appendedCount = 0;
    let notFoundCount = 0;

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const targetDate = formatDateKey_(item.dateStr);
      const targetSlot = normalizeText_(item.timeSlot);
      const targetService = normalizeText_(item.serviceName);
      const targetSource = normalizeText_(item.source || "Facebook");
      const targetStaff = normalizeText_(item.staffLabel || "");

      let matchedRowIndex = -1;

      for (let r = headerInfo.headerRowIndex + 1; r < values.length; r++) {
        const row = values[r];
        if (formatDateKey_(row[cols.date]) !== targetDate) continue;

        if (cols.slot !== undefined && targetSlot) {
          if (normalizeText_(row[cols.slot]) !== targetSlot) continue;
        }
        if (normalizeText_(row[cols.service]) !== targetService) continue;

        if (cols.source !== undefined && targetSource) {
          const cellSource = normalizeText_(row[cols.source]);
          if (cellSource && cellSource !== targetSource) continue;
        }
        if (cols.staff !== undefined && targetStaff) {
          const cellStaff = normalizeText_(row[cols.staff]);
          if (cellStaff && cellStaff !== targetStaff) continue;
        }

        matchedRowIndex = r;
        break;
      }

      const msgVal = Number(item.msg) || 0;
      const spendVal = Math.round(Number(item.spend) || 0);
      const purchasesVal = Number(item.purchases) || 0;

      if (matchedRowIndex !== -1) {
        const sheetRowNum = matchedRowIndex + 1;
        if (cols.msg !== undefined) {
          sheet.getRange(sheetRowNum, cols.msg + 1).setValue(msgVal);
        }
        if (cols.spend !== undefined) {
          sheet.getRange(sheetRowNum, cols.spend + 1).setValue(spendVal);
        }
        if (cols.purchases !== undefined) {
          sheet.getRange(sheetRowNum, cols.purchases + 1).setValue(purchasesVal);
        }
        updatedCount++;
        results.push({
          serviceName: item.serviceName,
          status: "UPDATED",
          row: sheetRowNum,
        });
      } else if (appendIfMissing) {
        const newRow = new Array(lastCol).fill("");
        newRow[cols.date] = targetDate;
        if (cols.source !== undefined) newRow[cols.source] = item.source || "Facebook";
        if (cols.slot !== undefined) newRow[cols.slot] = item.timeSlot || "";
        newRow[cols.service] = item.serviceName;
        if (cols.msg !== undefined) newRow[cols.msg] = msgVal;
        newRow[cols.spend] = spendVal;
        if (cols.purchases !== undefined) newRow[cols.purchases] = purchasesVal;
        if (cols.staff !== undefined && item.staffLabel) newRow[cols.staff] = item.staffLabel;

        sheet.appendRow(newRow);
        appendedCount++;
        results.push({
          serviceName: item.serviceName,
          status: "APPENDED",
          row: sheet.getLastRow(),
        });
      } else {
        notFoundCount++;
        results.push({
          serviceName: item.serviceName,
          status: "NOT_FOUND",
          message: "Không tìm thấy dòng khớp (" + targetDate + " | " + item.timeSlot + " | " + item.serviceName + ")",
        });
      }
    }

    return jsonOut_({
      ok: true,
      sheetTabName: sheet.getName(),
      updatedCount: updatedCount,
      appendedCount: appendedCount,
      notFoundCount: notFoundCount,
      results: results,
    });
  } catch (err) {
    return jsonOut_({
      ok: false,
      error: err && err.message ? err.message : String(err),
    });
  }
}

function doGet() {
  return jsonOut_({
    ok: true,
    message: "AutoAds Google Sheet Webhook đang hoạt động bình thường.",
  });
}

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}
`;
