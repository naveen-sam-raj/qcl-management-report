const ExcelJS = require('exceljs');

const NAVY_FILL = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FF0F1B33' },
};

const THIN_BORDER = {
  top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
};

/**
 * Formats a Date or ISO string to DD-MM-YYYY HH:mm IST.
 */
const formatISTDateTime = (val) => {
  const d = val ? new Date(val) : new Date();
  if (isNaN(d.getTime())) return '—';
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d);

  const get = (type) => parts.find((p) => p.type === type)?.value || '';
  return `${get('day')}-${get('month')}-${get('year')} ${get('hour')}:${get('minute')} IST`;
};

/**
 * Sanitizes Excel worksheet name (max 31 chars, no []:*?/\).
 */
const sanitizeSheetName = (name) => {
  const cleaned = String(name || 'Report')
    .replace(/[\[\]:*?\/\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.slice(0, 31) || 'Report';
};

const NORMAL_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCFCE7' } };
const OUT_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEE2E2' } };

/**
 * Evaluates a saved numeric value against min/max tolerance limits.
 * @returns {{ status: 'normal'|'out'|'none', display: string|number }}
 */
const evaluateTolerance = (raw, min, max) => {
  if (raw === null || raw === undefined || raw === '' || raw === '-') {
    return { status: 'none', display: '-' };
  }
  const num = Number(raw);
  if (isNaN(num) || typeof min !== 'number' || typeof max !== 'number') {
    return { status: 'none', display: raw };
  }
  if (num >= min && num <= max) {
    return { status: 'normal', display: num };
  }
  return { status: 'out', display: num };
};

/**
 * Builds an in-memory .xlsx Buffer for a single saved shift analysis record.
 * @param {Object} opts
 * @param {string} opts.plant - Plant code/name (e.g. 'ACL')
 * @param {string} opts.analysisShortName - Short analysis name (e.g. 'TK 209')
 * @param {string} opts.date - Working date YYYY-MM-DD
 * @param {string} opts.shiftCode - 'I', 'II', or 'III'
 * @param {string} opts.shiftLabel - e.g. 'I Shift'
 * @param {Date|string} opts.savedAt - Saved timestamp
 * @param {Array<{key: string, label: string, unit?: string}>} opts.parameters - Parameter config
 * @param {Object} opts.savedValues - Key-value map from saved DB record
 * @returns {Promise<Buffer>}
 */
const buildShiftExcelBuffer = async ({
  plant,
  analysisShortName,
  date,
  shiftCode,
  shiftLabel,
  savedAt,
  parameters = [],
  savedValues = {},
}) => {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'SPIC / TFL Plant Operations Management System';
  workbook.created = new Date();

  const sheetName = sanitizeSheetName(`${analysisShortName} ${shiftLabel}`);
  const sheet = workbook.addWorksheet(sheetName);

  const totalCols = Math.max(4, parameters.length + 1);

  // Row 1: Merged navy title
  sheet.mergeCells(1, 1, 1, totalCols);
  const titleCell = sheet.getCell(1, 1);
  titleCell.value = `Southern Petrochemical Industries Corporation (SPIC / TFL) – ${plant}`;
  titleCell.fill = NAVY_FILL;
  titleCell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 13 };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  sheet.getRow(1).height = 26;

  // Row 2: Blank
  sheet.addRow([]);

  // Row 3: Plant & Analysis Date
  const row3 = sheet.getRow(3);
  row3.getCell(1).value = 'Plant:';
  row3.getCell(1).font = { bold: true };
  row3.getCell(2).value = plant;
  row3.getCell(3).value = 'Analysis Date:';
  row3.getCell(3).font = { bold: true };
  row3.getCell(4).value = date;

  // Row 4: Unit / Shift & Saved At
  const row4 = sheet.getRow(4);
  row4.getCell(1).value = 'Unit / Shift:';
  row4.getCell(1).font = { bold: true };
  row4.getCell(2).value = shiftLabel;
  row4.getCell(3).value = 'Saved At:';
  row4.getCell(3).font = { bold: true };
  row4.getCell(4).value = formatISTDateTime(savedAt);

  // Row 5: Blank
  sheet.addRow([]);

  // Row 6: Navy header row
  const headerRow = sheet.getRow(6);
  const headers = [
    'SHIFT / TIME',
    ...parameters.map((p) => (p.unit ? `${p.label} (${p.unit})` : p.label)),
  ];
  headers.forEach((text, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = text;
    cell.fill = NAVY_FILL;
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = THIN_BORDER;
  });
  headerRow.height = 22;

  // Row 7: Shift code + saved values (unsaved -> '-')
  const dataRow = sheet.getRow(7);
  dataRow.getCell(1).value = shiftCode || shiftLabel;
  dataRow.getCell(1).font = { bold: true };
  dataRow.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };
  dataRow.getCell(1).border = THIN_BORDER;

  parameters.forEach((p, idx) => {
    const raw = savedValues ? savedValues[p.key] : undefined;
    const { status, display } = evaluateTolerance(raw, p.min, p.max);
    const cell = dataRow.getCell(idx + 2);
    cell.value = display;
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = THIN_BORDER;
    if (status === 'normal') {
      cell.fill = NORMAL_FILL;
      cell.font = { color: { argb: 'FF15803D' } };
    } else if (status === 'out') {
      cell.fill = OUT_FILL;
      cell.font = { color: { argb: 'FFB91C1C' }, bold: true };
    }
  });

  // Row 8: Legend / Status line
  const legendRow = sheet.getRow(8);
  legendRow.getCell(1).value = 'Legend: Green = within limit, Red = outside limit';
  legendRow.getCell(1).font = { italic: true, color: { argb: 'FF475569' }, size: 10 };

  // Row 10: Italic grey footer
  const footerRow = sheet.getRow(10);
  footerRow.getCell(1).value = `Official report generated by SPIC / TFL Plant Operations Management System. Generated: ${formatISTDateTime(new Date())}`;
  footerRow.getCell(1).font = { italic: true, color: { argb: 'FF64748B' }, size: 10 };

  // Auto-size columns
  for (let c = 1; c <= totalCols; c++) {
    sheet.getColumn(c).width = c === 1 ? 16 : 20;
  }

  return await workbook.xlsx.writeBuffer();
};

module.exports = {
  buildShiftExcelBuffer,
  evaluateTolerance,
  formatISTDateTime,
  sanitizeSheetName,
};
