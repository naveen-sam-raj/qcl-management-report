const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { ActivityLog, PlantAnalysisRecord } = require('../models');
const { getOperatingDateIST } = require('../utils/operatingDate');

router.use(protect);

const SLOTS = [
  { key: 's1_06', shift: 'SHIFT 1', time: '06:00' },
  { key: 's1_08', shift: 'SHIFT 1', time: '08:00' },
  { key: 's1_10', shift: 'SHIFT 1', time: '10:00' },
  { key: 's1_12', shift: 'SHIFT 1', time: '12:00' },
  { key: 's2_14', shift: 'SHIFT 2', time: '14:00' },
  { key: 's2_16', shift: 'SHIFT 2', time: '16:00' },
  { key: 's2_18', shift: 'SHIFT 2', time: '18:00' },
  { key: 's2_20', shift: 'SHIFT 2', time: '20:00' },
  { key: 's3_22', shift: 'SHIFT 3', time: '22:00' },
  { key: 's3_00', shift: 'SHIFT 3', time: '00:00' },
  { key: 's3_02', shift: 'SHIFT 3', time: '02:00' },
  { key: 's3_04', shift: 'SHIFT 3', time: '04:00' },
];

const SLOT_KEYS = SLOTS.map((s) => s.key);
const NUMERIC_PARAMS = ['p18', 'p44', 'nacl'];
const ALL_PARAMS = [...NUMERIC_PARAMS, 'notes'];

const PLANT_CODES = ['ACL', 'ACL Plant', 'ACL PLANT'];
const ANALYSIS_TYPE = 'ACL 300# Analysis';

const isValDiff = (o, n) => {
  const ov = o === undefined || o === null || o === '' ? null : o;
  const nv = n === undefined || n === null || n === '' ? null : n;
  if (ov === null && nv === null) return false;
  if (ov === null || nv === null) return true;
  if (!isNaN(Number(ov)) && !isNaN(Number(nv))) {
    return Number(ov) !== Number(nv);
  }
  return String(ov).trim() !== String(nv).trim();
};

const hasSlotData = (slotObj) => {
  if (!slotObj || typeof slotObj !== 'object') return false;
  return ALL_PARAMS.some((k) => {
    const v = slotObj[k];
    return v !== undefined && v !== null && String(v).trim() !== '';
  });
};

const cleanSlotObj = (raw = {}) => {
  const out = {};
  NUMERIC_PARAMS.forEach((k) => {
    const v = raw?.[k];
    out[k] = v !== undefined && v !== null && v !== '' ? String(v) : '';
  });
  out.notes = raw?.notes !== undefined && raw?.notes !== null ? String(raw.notes).trim() : '';
  return out;
};

/**
 * @desc    Retrieve ACL 300# Analysis record for a date
 * @route   GET /api/acl-300-analysis
 * @access  Private
 */
router.get('/', async (req, res) => {
  try {
    const { date } = req.query;
    if (!date) {
      return res.status(200).json({ success: true, data: [] });
    }

    const query = {
      date,
      plantCode: { $in: PLANT_CODES },
      analysisType: ANALYSIS_TYPE,
    };
    if (req.user?.company) {
      query.$or = [{ company: req.user.company }, { company: null }];
    }

    const doc = await PlantAnalysisRecord.findOne(query).sort({ createdAt: -1 }).lean();
    if (doc && doc.data) {
      return res.status(200).json({
        success: true,
        data: [{ ...doc.data, _id: doc._id, recordId: doc._id }],
        recordId: doc._id,
        emailStatus: 'disabled',
      });
    }

    return res.status(200).json({ success: true, data: [] });
  } catch (err) {
    console.error('[ACL 300# GET Error]', err);
    return res.status(500).json({ success: false, message: err.message });
  }
});

/**
 * @desc    Save or edit a single 2-hourly slot for ACL 300# Analysis
 * @route   POST /api/acl-300-analysis
 * @access  Private
 */
router.post('/', async (req, res) => {
  try {
    const payload = req.body || {};
    const { date, slotKey, shifts: incomingShifts = {} } = payload;

    if (!date) {
      return res.status(400).json({ success: false, message: 'Date is required.' });
    }

    const operatingDate = getOperatingDateIST(new Date());
    if (date !== operatingDate) {
      return res.status(400).json({
        success: false,
        message: `Date restriction enforced: ACL 300# records can only be saved for today's operating date (${operatingDate}).`,
      });
    }

    // Determine target slot
    const targetIdx = SLOT_KEYS.indexOf(slotKey);
    if (targetIdx === -1) {
      return res.status(400).json({ success: false, message: 'Invalid 2-hourly slot specified.' });
    }

    const targetMeta = SLOTS[targetIdx];
    const incomingSlot = cleanSlotObj(incomingShifts[slotKey] || payload.slotData || {});

    // Validate numeric fields
    for (const k of NUMERIC_PARAMS) {
      const val = incomingSlot[k];
      if (val !== '' && isNaN(Number(val))) {
        return res.status(400).json({
          success: false,
          message: `${targetMeta.shift} ${targetMeta.time} — ${k.toUpperCase()} must be a valid number.`,
        });
      }
    }

    if (!hasSlotData(incomingSlot)) {
      return res.status(400).json({
        success: false,
        message: `Please enter at least one measurement value or a note/reason for ${targetMeta.shift} (${targetMeta.time}).`,
      });
    }

    const query = {
      date,
      plantCode: { $in: PLANT_CODES },
      analysisType: ANALYSIS_TYPE,
    };
    if (req.user?.company) {
      query.$or = [{ company: req.user.company }, { company: null }];
    }

    const existingDoc = await PlantAnalysisRecord.findOne(query);
    const existingData = existingDoc?.data || {};
    const existingSlots = existingData.shifts || {};
    const lockedSlots = { ...(existingData.lockedSlots || {}) };
    const editedFields = { ...(existingData.editedFields || {}) };
    const editAuditHistory = Array.isArray(existingData.editAuditHistory) ? [...existingData.editAuditHistory] : [];

    // Sequential lock checks
    if (targetIdx > 0) {
      const prevKey = SLOT_KEYS[targetIdx - 1];
      if (!lockedSlots[`${prevKey}Saved`]) {
        return res.status(400).json({
          success: false,
          message: `Cannot save ${targetMeta.time} yet. Please save the previous slot (${SLOTS[targetIdx - 1].time}) first.`,
        });
      }
    }
    if (lockedSlots[slotKey] || lockedSlots[`${slotKey}Locked`]) {
      return res.status(400).json({
        success: false,
        message: `Slot ${targetMeta.time} is permanently locked.`,
      });
    }
    const isLastSlot = targetIdx === SLOT_KEYS.length - 1;
    if (isLastSlot && lockedSlots[`${slotKey}Saved`] && (lockedSlots[`${slotKey}Edits`] || 0) >= 1) {
      return res.status(400).json({
        success: false,
        message: `Slot ${targetMeta.time} is permanently locked (final edit already used).`,
      });
    }

    const prevSlotObj = cleanSlotObj(existingSlots[slotKey] || {});
    const wasAlreadySaved = Boolean(lockedSlots[`${slotKey}Saved`]);

    // Track diffs
    let changed = !wasAlreadySaved;
    if (wasAlreadySaved) {
      ALL_PARAMS.forEach((k) => {
        if (isValDiff(prevSlotObj[k], incomingSlot[k])) {
          changed = true;
          if (k !== 'notes') {
            editedFields[`${slotKey}_${k}`] = true;
          }
          editAuditHistory.push({
            slot: slotKey,
            field: k,
            oldValue: prevSlotObj[k] || null,
            newValue: incomingSlot[k] || null,
            editor: req.user?.name || 'Plant Operator',
            date,
            timestamp: new Date().toISOString(),
          });
        }
      });
    }

    if (!changed) {
      return res.status(200).json({
        success: true,
        noChange: true,
        message: 'No changes detected.',
        data: existingData,
      });
    }

    // Merge all 12 slots preserving existing saved data
    const mergedShifts = {};
    SLOTS.forEach((s) => {
      mergedShifts[s.key] = {
        ...cleanSlotObj(existingSlots[s.key] || {}),
        time: s.time,
        shift: s.shift,
      };
    });
    mergedShifts[slotKey] = {
      ...incomingSlot,
      time: targetMeta.time,
      shift: targetMeta.shift,
    };

    // Advance sequential lock state
    lockedSlots[`${slotKey}Saved`] = true;
    if (targetIdx > 0) {
      const prevKey = SLOT_KEYS[targetIdx - 1];
      lockedSlots[prevKey] = true;
      lockedSlots[`${prevKey}Locked`] = true;
    }
    if (isLastSlot && wasAlreadySaved) {
      lockedSlots[`${slotKey}Edits`] = (lockedSlots[`${slotKey}Edits`] || 0) + 1;
      lockedSlots[slotKey] = true;
      lockedSlots[`${slotKey}Locked`] = true;
    }

    const saveEventId = `save_acl300_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const updatedData = {
      id: existingData.id || `acl300_${Date.now()}`,
      lastSaveEventId: saveEventId,
      date,
      plant: 'ACL',
      unit: 'ACL 300#',
      frequency: 'Once in 2 Hrs',
      analysisType: ANALYSIS_TYPE,
      shifts: mergedShifts,
      lockedSlots,
      editedFields,
      editAuditHistory,
      isSaved: true,
      submittedBy: req.user?.name || payload.submittedBy || 'Plant Operator',
      submittedById: req.user?._id || null,
      submittedAt: new Date().toISOString(),
      company: req.user?.company?._id || req.user?.company || null,
    };

    const savedDoc = await PlantAnalysisRecord.findOneAndUpdate(
      {
        plantCode: { $in: PLANT_CODES },
        analysisType: ANALYSIS_TYPE,
        date,
      },
      {
        plantName: 'ACL Plant',
        plantCode: 'ACL',
        analysisType: ANALYSIS_TYPE,
        unit: 'ACL 300#',
        date,
        data: updatedData,
        submittedBy: updatedData.submittedBy,
        submittedById: updatedData.submittedById,
        company: updatedData.company,
        lastSaveEventId: saveEventId,
        savedAt: new Date(),
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    try {
      if (ActivityLog && req.user?._id) {
        await ActivityLog.create({
          action: 'ACL_300_ANALYSIS_SAVED',
          user: req.user._id,
          userName: req.user.name,
          details: `ACL 300# ${targetMeta.shift} (${targetMeta.time}) saved for ${date}.`,
          timestamp: new Date(),
        });
      }
    } catch {}

    return res.status(201).json({
      success: true,
      message: `Saved ${targetMeta.shift} (${targetMeta.time}) ✓`,
      data: { ...updatedData, _id: savedDoc?._id },
      recordId: savedDoc?._id,
      emailStatus: 'disabled',
    });
  } catch (err) {
    console.error('[ACL 300# POST Error]', err);
    return res.status(500).json({ success: false, message: err.message });
  }
});

router.post('/:id/retry-email', async (req, res) => {
  return res.status(200).json({
    success: true,
    emailSent: false,
    emailStatus: 'disabled',
    message: 'Email notification functionality has been removed.',
  });
});

module.exports = router;
