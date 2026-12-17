const { Plant, User } = require('../models');
const { ANALYSIS_PLANT_MAPPING } = require('./plantNotificationService');
const { sendPlantCumulativeReportEmail } = require('./emailService');
const { getOperatingDateIST } = require('../utils/operatingDate');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const URL_PLANT_HINTS = [
  // ACL
  { pattern: /pure-salt|brine|tk-?203|tk-?204|tk-?205|tk-?207|tk-?209|acl-product|acl-300|raw-salt|pcl-tcl|cr-?202|cr-?203|cacl2/i, plant: 'ACL' },
  // SA
  { pattern: /t-?401|lsa|bicarbonate|e-?501|t-?501|sa-tk|sa-p|gas-conc/i, plant: 'SA' },
  // OFFSITE
  { pattern: /cbd|fly-ash|bottom-ash|raw-water|bfw|sewer-water|sewar-water|cooling-water|distiller-waste|vacuum-seal|vaccum-seal|dm-water/i, plant: 'OFFSITE' },
  // CO2
  { pattern: /bl-?1204|absorber|outlet-analysis|lean-analysis|lean-weekly|rich-analysis|washwater|p-?1256|reflux|tk-?1251|tk-?1252|dcc-drain|sox-drain/i, plant: 'CO2' },
];

const normalizePlantCode = (raw) => {
  if (!raw) return null;
  const upper = String(raw).trim().toUpperCase().replace(/\s+PLANT$/i, '');
  if (upper === 'OFFSET') return 'OFFSITE';
  if (['ACL', 'SA', 'OFFSITE', 'CO2'].includes(upper)) return upper;
  return upper || null;
};

const inferPlantCode = ({ reqBody = {}, originalUrl = '' } = {}) => {
  if (reqBody.plant) {
    const code = normalizePlantCode(reqBody.plant);
    if (code) return code;
  }

  const analysisType = String(reqBody.analysisType || '').trim().toLowerCase();
  if (analysisType) {
    for (const [keyword, plant] of Object.entries(ANALYSIS_PLANT_MAPPING)) {
      if (analysisType.includes(keyword)) return plant;
    }
  }

  for (const hint of URL_PLANT_HINTS) {
    if (hint.pattern.test(originalUrl)) return hint.plant;
  }

  return null;
};

const inferAnalysisName = ({ reqBody = {}, originalUrl = '' } = {}) => {
  if (reqBody.analysisType && String(reqBody.analysisType).trim()) {
    return String(reqBody.analysisType).trim();
  }
  const slug = String(originalUrl || '')
    .split('?')[0]
    .replace(/^\/api\//i, '')
    .replace(/\/.*$/, '')
    .replace(/-/g, ' ')
    .trim();
  if (!slug) return 'Plant Analysis';
  return slug.replace(/\b\w/g, (c) => c.toUpperCase());
};

const formatDisplayDate = (dateStr) => {
  if (!dateStr || typeof dateStr !== 'string') return '';
  const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) return `${match[3]}-${match[2]}-${match[1]}`;
  return dateStr;
};

const formatISTTimestamp = (val) => {
  const d = val ? new Date(val) : new Date();
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
};

/**
 * Fetches active users assigned to the exact Plant with valid email addresses.
 */
const getPlantRecipients = async (plantCode) => {
  const normalized = normalizePlantCode(plantCode);
  if (!normalized) return [];

  const codeVariants = normalized === 'OFFSITE' ? ['OFFSITE', 'OFFSET'] : [normalized];
  const plantDocs = await Plant.find({
    code: { $in: codeVariants.map((c) => new RegExp(`^${c}$`, 'i')) },
  });

  if (!plantDocs || plantDocs.length === 0) {
    return [];
  }

  const plantIds = plantDocs.map((p) => p._id);
  const users = await User.find({
    plant: { $in: plantIds },
    status: 'active',
  }).select('email');

  const emails = [];
  for (const u of users) {
    if (u.email && EMAIL_REGEX.test(String(u.email).trim())) {
      emails.push(String(u.email).trim().toLowerCase());
    }
  }

  return [...new Set(emails)];
};

/**
 * Builds the simple, clean HTML notification email (no parameter values, no cumulative data).
 */
const buildSimpleNotificationHtml = ({ plantName, analysisName, entryDate, savedAt }) => {
  return `
    <div style="font-family:Arial,Helvetica,sans-serif;max-width:600px;margin:0 auto;border:1px solid #cbd5e1;border-radius:6px;overflow:hidden;background:#ffffff;">
      <div style="background:#0f294a;color:#ffffff;padding:16px 20px;">
        <div style="font-size:11px;letter-spacing:1px;text-transform:uppercase;color:#93c5fd;font-weight:bold;">
          SPIC – TFL QCL Report Management System
        </div>
        <h2 style="margin:4px 0 0 0;font-size:18px;color:#ffffff;">
          QCL Analysis Saved
        </h2>
      </div>
      <div style="padding:18px 20px;">
        <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;font-size:13px;">
          <tr>
            <td style="padding:8px 10px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:bold;color:#334155;width:40%;">Plant Name</td>
            <td style="padding:8px 10px;border:1px solid #e2e8f0;color:#0f172a;">${plantName}</td>
          </tr>
          <tr>
            <td style="padding:8px 10px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:bold;color:#334155;">Analysis Name</td>
            <td style="padding:8px 10px;border:1px solid #e2e8f0;color:#0f172a;">${analysisName}</td>
          </tr>
          <tr>
            <td style="padding:8px 10px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:bold;color:#334155;">Entry Date</td>
            <td style="padding:8px 10px;border:1px solid #e2e8f0;color:#0f172a;">${entryDate}</td>
          </tr>
          <tr>
            <td style="padding:8px 10px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:bold;color:#334155;">Saved Date and Time</td>
            <td style="padding:8px 10px;border:1px solid #e2e8f0;color:#0f172a;">${savedAt}</td>
          </tr>
          <tr>
            <td style="padding:8px 10px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:bold;color:#334155;">Status</td>
            <td style="padding:8px 10px;border:1px solid #e2e8f0;">
              <span style="display:inline-block;padding:3px 10px;border-radius:12px;background:#DCFCE7;color:#15803D;font-weight:bold;font-size:12px;">
                Successfully Saved
              </span>
            </td>
          </tr>
        </table>
      </div>
      <div style="padding:10px 20px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:11px;color:#64748b;text-align:center;">
        Official notification from SPIC – TFL QCL Report Management System.
      </div>
    </div>
  `.trim();
};

/**
 * Triggers a simple plant-wise notification email after a successful Analysis Save/Update.
 * Non-blocking: logs errors and never throws.
 */
const triggerPlantCumulativeEmail = async ({ reqBody = {}, originalUrl = '' } = {}) => {
  try {
    const plantCode = inferPlantCode({ reqBody, originalUrl });
    if (!plantCode) {
      console.warn(`[Plant Email] Could not infer plant for URL: ${originalUrl}`);
      return { success: false, emailSent: false, reason: 'unknown_plant' };
    }

    const recipients = await getPlantRecipients(plantCode);
    if (recipients.length === 0) {
      console.warn(`[Plant Email] No active users with valid emails assigned to plant ${plantCode}.`);
      return { success: false, emailSent: false, reason: 'no_recipients', plantCode };
    }

    const analysisName = inferAnalysisName({ reqBody, originalUrl });
    const workingDate = (reqBody.date || reqBody.workingDate || getOperatingDateIST()).trim();
    const entryDate = formatDisplayDate(workingDate);
    const savedAt = formatISTTimestamp(new Date());

    const subject = `QCL Analysis Saved | ${plantCode} | ${analysisName}`;
    const html = buildSimpleNotificationHtml({
      plantName: plantCode,
      analysisName,
      entryDate,
      savedAt,
    });

    return await sendPlantCumulativeReportEmail({
      to: recipients,
      subject,
      html,
    });
  } catch (err) {
    console.error(`[Plant Email] Notification error: ${err.message}`);
    return { success: false, emailSent: false, message: err.message };
  }
};

module.exports = {
  inferPlantCode,
  inferAnalysisName,
  getPlantRecipients,
  buildSimpleNotificationHtml,
  triggerPlantCumulativeEmail,
};
