const crypto = require('crypto');
const mongoose = require('mongoose');
const { getOperatingDateIST } = require('../utils/operatingDate');
const { getPlantRecipients } = require('./plantCumulativeReportService');
const { sendPlantCumulativeReportEmail } = require('./emailService');
const ShiftEmailAudit = require('../models/ShiftEmailAudit');

const NON_ANALYSIS_MODELS = new Set([
  'User',
  'Company',
  'Plant',
  'SuperAdmin',
  'Report',
  'ActivityLog',
  'ShiftEmailAudit',
]);

/**
 * Determines the most recently completed shift and its operating date in Asia/Kolkata.
 * - 06:00–13:59 IST -> 3rd Shift of previous operating date
 * - 14:00–21:59 IST -> 1st Shift of current operating date
 * - 22:00–05:59 IST -> 2nd Shift of current operating date
 */
const resolveCompletedShiftIST = (now = new Date()) => {
  const d = now instanceof Date ? now : new Date(now);
  const hour = parseInt(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      hourCycle: 'h23',
      hour: '2-digit',
    }).format(d),
    10
  );

  const currentOpDate = getOperatingDateIST(d);

  if (hour >= 6 && hour < 14) {
    return { shift: '1st Shift', operatingDate: currentOpDate };
  }

  if (hour >= 14 && hour < 22) {
    return { shift: '2nd Shift', operatingDate: currentOpDate };
  }

  return { shift: '3rd Shift', operatingDate: currentOpDate };
};

const SHIFT_KEY_MAP = {
  '1st Shift': 'shift1',
  '2nd Shift': 'shift2',
  '3rd Shift': 'shift3',
};

const hasNonEmptyValues = (obj) => {
  if (!obj || typeof obj !== 'object') return false;
  return Object.values(obj).some((v) => v !== null && v !== undefined && v !== '');
};

const PLANT_REQUIRED_ANALYSES = {
  ACL: [
    { label: 'Pure Salt', models: ['PureSaltAnalysis'] },
    { label: 'Brine', models: ['BrineAnalysis'] },
    { label: 'Pure Salt Sieve', models: ['PureSaltSieveAnalysis'] },
    { label: 'TK 203', models: ['Tk203Analysis', 'TK203Analysis'] },
    { label: 'TK 204', models: ['Tk204Analysis', 'TK204Analysis'] },
    { label: 'TK 205', models: ['Tk205Analysis', 'TK205Analysis'] },
    { label: 'TK 207', models: ['Tk207Analysis', 'TK207Analysis'] },
    { label: 'TK 209', models: ['Tk209Analysis', 'TK209Analysis'] },
    { label: 'ACL Product', models: ['AclProductAnalysis', 'ACLProductAnalysis'] },
    { label: 'ACL 300', models: ['Acl300Analysis', 'ACL300Analysis'] },
    { label: 'Raw Salt', models: ['RawSaltAnalysis'] },
    { label: 'PCL / TCL', models: ['PclTclAnalysis'] },
    { label: 'CR 202', models: ['Cr202Analysis', 'CR202Analysis'] },
    { label: 'CR 203', models: ['Cr203Analysis', 'CR203Analysis'] },
    { label: 'CaCl2', models: ['Cacl2Analysis', 'CaCl2Analysis'] },
  ],
  SA: [
    { label: 'TK 401', models: ['SaTk401Analysis', 'SATk401Analysis'] },
    { label: 'TK 405', models: ['SaTk405Analysis', 'SATk405Analysis'] },
    { label: 'TK 414 TSC', models: ['SaTk414TscAnalysis'] },
    { label: 'P 413 WSC', models: ['SaP413WscAnalysis'] },
    { label: 'TK 419 SC', models: ['SaTk419ScAnalysis'] },
    { label: 'P 417', models: ['SaP4171Analysis', 'SaP4172Analysis', 'SaP4173Analysis'] },
    { label: 'T 401', models: ['T401Analysis'] },
    { label: 'Bicarbonate', models: ['BicarbonateAnalysis'] },
    { label: 'Bicarbonate Moisture', models: ['BicarbonateMoisture'] },
    { label: 'LSA 500', models: ['Lsa500Analysis'] },
    { label: 'LSA', models: ['LsaAnalysis'] },
    { label: 'E 501 / T 501', models: ['E501T501Analysis'] },
    { label: 'LSA Bagging', models: ['LsaBaggingAnalysis'] },
    { label: 'LSA Bagging Sieve', models: ['LsaBaggingSieve'] },
    { label: 'Gas Conc', models: ['GasConcAnalysis'] },
  ],
  OFFSITE: [
    { label: 'DM Water', models: ['DmWaterAnalysis'] },
    { label: 'BFW', models: ['BfwAnalysis'], regex: 'Boiler Feed Water|BFW' },
    { label: 'Raw Water', models: ['RawWaterAnalysis'] },
    { label: 'CBD', models: ['CbdAnalysis'] },
    { label: 'Bottom Ash', models: ['BottomAshAnalysis'] },
    { label: 'Fly Ash', models: ['FlyAshAnalysis'] },
    { label: 'Distiller Waste', models: ['DistillerWasteAnalysis'] },
    { label: 'Vacuum Seal Water', models: ['VacuumSealWater'] },
    { label: 'Sewer Water', models: ['SewerWaterAnalysis'] },
    { label: 'Cooling Water', models: ['CoolingWaterAnalysis'] },
  ],
  CO2: [
    { label: 'BL 1204', models: ['Bl1204Analysis'] },
    { label: 'Absorber Inlet', models: ['AbsorberInletAnalysis'] },
    { label: 'Outlet', models: ['OutletAnalysis'] },
    { label: 'Lean', models: ['LeanAnalysis'] },
    { label: 'Rich', models: ['RichAnalysis'] },
    { label: 'Washwater', models: ['WashwaterAnalysis'] },
    { label: 'P 1256', models: ['P1256Analysis'] },
    { label: 'Reflux', models: ['RefluxAnalysis'] },
    { label: 'TK 1251', models: ['Tk1251Analysis'] },
    { label: 'TK 1252', models: ['Tk1252Analysis'] },
    { label: 'DCC Drain', models: ['DccDrainLiqAnalysis'] },
    { label: 'SOX Drain', models: ['SoxDrainLiqAnalysis'] },
    { label: 'Absorber Drain', models: ['AbsorberDrainLiqAnalysis'] },
  ],
};

/**
 * Returns a list of required analysis names that have NO saved entry for the given plant, date, and shift.
 */
const getMissingAnalysesForPlantDate = async (plantCode, operatingDate, shiftLabel) => {
  const required = PLANT_REQUIRED_ANALYSES[plantCode] || [];
  const shiftKey = SHIFT_KEY_MAP[shiftLabel];
  const shiftNum = shiftLabel.charAt(0); // '1', '2', '3'
  const roman = shiftNum === '1' ? 'I' : shiftNum === '2' ? 'II' : 'III';
  const missing = [];

  const isDocMatchingShift = (doc) => {
    const locked = doc.lockedShifts || doc.data?.lockedShifts || {};
    const rows = doc.rows || doc.data?.rows || {};
    const s = String(doc.shift || '').trim();
    const hasShiftSpecificKeys =
      'shift1' in rows || 'shift2' in rows || 'shift3' in rows ||
      'shift1Saved' in locked || 'shift2Saved' in locked || 'shift3Saved' in locked;

    return (
      !shiftKey ||
      !hasShiftSpecificKeys ||
      locked[`${shiftKey}Saved`] === true ||
      locked[shiftKey] === true ||
      hasNonEmptyValues(rows[shiftKey]) ||
      s.toLowerCase().includes(shiftLabel.toLowerCase()) ||
      s.toUpperCase() === roman ||
      s.toLowerCase().includes('all')
    );
  };

  // Build case-insensitive lookup of registered Mongoose models
  const modelMap = {};
  for (const [k, v] of Object.entries(mongoose.models)) {
    modelMap[k.toLowerCase()] = v;
  }

  for (const item of required) {
    let found = false;
    for (const modelName of item.models) {
      const Model = modelMap[modelName.toLowerCase()];
      if (!Model) continue;
      const paths = Model.schema?.paths || {};
      const query = paths.date ? { date: operatingDate } : paths.workingDate ? { workingDate: operatingDate } : null;
      if (!query) continue;

      try {
        const docs = await Model.find(query).lean();
        if (docs.some(isDocMatchingShift)) {
          found = true;
          break;
        }
      } catch (_) {}
    }

    // Fallback: check PlantAnalysisRecord by analysisType
    if (!found && mongoose.models.PlantAnalysisRecord) {
      try {
        const pattern = item.regex || item.label.replace(/\s+/g, '\\s*');
        const recs = await mongoose.models.PlantAnalysisRecord.find({
          date: operatingDate,
          analysisType: { $regex: new RegExp(pattern, 'i') },
        }).lean();
        if (recs.some(isDocMatchingShift)) {
          found = true;
        }
      } catch (_) {}
    }

    if (!found) {
      missing.push(item.label);
    }
  }

  return missing;
};

/**
 * Checks whether the specific shift report has been saved/submitted for the given plant and operatingDate.
 */
const hasSavedReportForPlantDate = async (plantCode, operatingDate, shiftLabel) => {
  const shiftKey = SHIFT_KEY_MAP[shiftLabel];
  for (const [modelName, Model] of Object.entries(mongoose.models)) {
    if (NON_ANALYSIS_MODELS.has(modelName)) continue;
    const paths = Model.schema?.paths || {};
    if (!paths.date && !paths.workingDate) continue;

    const query = paths.date ? { date: operatingDate } : { workingDate: operatingDate };
    try {
      const docs = await Model.find(query).lean();
      for (const doc of docs) {
        const p = String(doc.plant || '').trim().toUpperCase();
        if (p && p !== plantCode && !(plantCode === 'OFFSITE' && p === 'OFFSET')) {
          continue;
        }
        if (!shiftKey) return true;

        const locked = doc.lockedShifts || doc.data?.lockedShifts || {};
        const rows = doc.rows || doc.data?.rows || {};
        if (
          locked[`${shiftKey}Saved`] === true ||
          locked[shiftKey] === true ||
          hasNonEmptyValues(rows[shiftKey]) ||
          String(doc.shift || '').toLowerCase().includes(shiftLabel.toLowerCase())
        ) {
          return true;
        }
      }
    } catch (_) {
      continue;
    }
  }
  return false;
};

const getManualShiftEmailStatus = async (plantCode, now = new Date()) => {
  const normalizedPlant = String(plantCode || '').trim().toUpperCase();
  const { shift, operatingDate } = resolveCompletedShiftIST(now);
  const [recipients, audit] = await Promise.all([
    getPlantRecipients(normalizedPlant),
    ShiftEmailAudit.findOne({ plant: normalizedPlant, operatingDate, shift }).lean(),
  ]);

  return {
    plant: normalizedPlant,
    shift,
    operatingDate,
    recipientCount: recipients.length,
    emailStatus: audit ? audit.status : 'not_sent',
    sentAt: audit?.sentAt || null,
    errorDetails: audit?.errorDetails || '',
  };
};

const normalizePlantCode = (raw) => {
  const upper = String(raw || '').trim().toUpperCase().replace(/^PLANT_/, '');
  return upper === 'OFFSET' ? 'OFFSITE' : upper;
};

const sendManualShiftEmail = async ({ plantCode, adminId, now = new Date(), emailSenderOverride = null }) => {
  const normalizedPlant = normalizePlantCode(plantCode);
  if (!['ACL', 'SA', 'OFFSITE', 'CO2'].includes(normalizedPlant)) {
    return { statusCode: 400, success: false, message: 'Invalid plant code.' };
  }

  const { shift, operatingDate } = resolveCompletedShiftIST(now);

  const missingAnalyses = await getMissingAnalysesForPlantDate(normalizedPlant, operatingDate, shift);
  if (missingAnalyses.length > 0) {
    return {
      statusCode: 400,
      success: false,
      message: `Cannot send email. Missing ${shift} entry for: ${missingAnalyses.join(', ')}`,
      missingAnalyses,
    };
  }

  const reportExists = await hasSavedReportForPlantDate(normalizedPlant, operatingDate, shift);
  if (!reportExists) {
    return {
      statusCode: 400,
      success: false,
      message: `No saved ${shift} report found for ${normalizedPlant} on ${operatingDate}.`,
    };
  }

  const recipients = await getPlantRecipients(normalizedPlant);
  if (recipients.length === 0) {
    return {
      statusCode: 400,
      success: false,
      message: `No active users with valid email addresses assigned to ${normalizedPlant}.`,
    };
  }

  // Atomic lock acquisition: only one request can transition to 'pending'
  const staleCutoff = new Date(Date.now() - 5 * 60 * 1000);
  const lockToken = crypto.randomUUID();
  let lockDoc = null;
  try {
    lockDoc = await ShiftEmailAudit.findOneAndUpdate(
      {
        plant: normalizedPlant,
        operatingDate,
        shift,
        $or: [
          { status: 'failed' },
          { status: 'pending', updatedAt: { $lt: staleCutoff } },
        ],
      },
      {
        $set: {
          status: 'pending',
          adminId,
          recipients,
          errorDetails: '',
          lockToken,
        },
      },
      { new: true }
    );

    if (!lockDoc) {
      lockDoc = await ShiftEmailAudit.create({
        plant: normalizedPlant,
        operatingDate,
        shift,
        recipients,
        adminId,
        status: 'pending',
        lockToken,
      });
    }
  } catch (lockErr) {
    if (lockErr && lockErr.code === 11000) {
      return {
        statusCode: 409,
        success: false,
        message: `Email already sent or in progress for ${normalizedPlant} - ${shift} (${operatingDate}).`,
      };
    }
    throw lockErr;
  }

  const subject = `${normalizedPlant} - ${shift} Entry Completed - ${operatingDate}`;
  const html = `
    <div style="font-family:Arial,Helvetica,sans-serif;color:#1e293b;line-height:1.6;">
      <p>Dear ${normalizedPlant} Team,</p>
      <p>This is to inform you that the ${shift} report entry for ${normalizedPlant} has been completed for ${operatingDate}.</p>
      <p>Regards,<br/>QCL Report Management System</p>
    </div>
  `.trim();

  const sender = emailSenderOverride || sendPlantCumulativeReportEmail;
  const result = await sender({ to: recipients, subject, html });

  const auditUpdate = {
    plant: normalizedPlant,
    shift,
    operatingDate,
    recipients,
    adminId,
    status: result.emailSent ? 'sent' : 'failed',
    sentAt: result.emailSent ? new Date() : null,
    errorDetails: result.emailSent ? '' : result.message || 'Email delivery failed',
  };

  const audit = await ShiftEmailAudit.findOneAndUpdate(
    { _id: lockDoc._id, status: 'pending', lockToken },
    { $set: { ...auditUpdate, lockToken: '' } },
    { new: true }
  );

  if (!audit) {
    return {
      statusCode: 409,
      success: false,
      message: 'Lock ownership was lost to a newer request; audit status not overwritten.',
    };
  }

  if (!result.emailSent) {
    return {
      statusCode: 502,
      success: false,
      message: `Email delivery failed: ${auditUpdate.errorDetails}`,
      audit,
    };
  }

  return {
    statusCode: 200,
    success: true,
    message: `Shift entry email sent to ${recipients.length} ${normalizedPlant} recipient(s).`,
    audit,
  };
};

module.exports = {
  resolveCompletedShiftIST,
  hasSavedReportForPlantDate,
  getMissingAnalysesForPlantDate,
  getManualShiftEmailStatus,
  sendManualShiftEmail,
};
