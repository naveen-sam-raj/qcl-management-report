const express = require('express');
const router = express.Router();
const ExtraSample = require('../models/ExtraSample');
const { protect } = require('../middleware/auth');
const { authorizeRoles } = require('../middleware/rbac');

router.use(protect);

/**
 * Normalize analysis key for consistent lookups across routes & URLs
 */
const normalizeKey = (val) =>
  String(val || '')
    .trim()
    .toLowerCase();

/**
 * @route   GET /api/extra-samples
 * @desc    Fetch extra samples for a given plantId, analysisType, and date (admin & view-only users)
 */
router.get('/', async (req, res) => {
  try {
    const plantId = normalizeKey(req.query.plantId);
    const analysisType = normalizeKey(req.query.analysisType);
    const date = String(req.query.date || '').trim();

    if (!plantId || !analysisType) {
      return res.status(400).json({
        success: false,
        message: 'plantId and analysisType are required.',
      });
    }

    const filter = { plantId, analysisType };
    if (date) {
      filter.date = date;
    }
    if (req.user?.company) {
      filter.$or = [{ company: req.user.company }, { company: { $exists: false } }, { company: null }];
    }

    const samples = await ExtraSample.find(filter).sort({ createdAt: 1 }).lean();

    return res.status(200).json({
      success: true,
      count: samples.length,
      data: samples,
    });
  } catch (err) {
    console.error('[ExtraSample GET Error]', err);
    return res.status(500).json({
      success: false,
      message: err.message || 'Failed to fetch extra samples.',
    });
  }
});

/**
 * @route   POST /api/extra-samples
 * @desc    Create a new extra sample (Admins only)
 */
router.post('/', authorizeRoles('company_admin', 'super_admin'), async (req, res) => {
  try {
    const plantId = normalizeKey(req.body.plantId);
    const analysisType = normalizeKey(req.body.analysisType);
    const date = String(req.body.date || '').trim();
    const sampleLabel = String(req.body.sampleLabel || '').trim();
    const time = String(req.body.time || '').trim();
    const notes = String(req.body.notes || '').trim();
    const rawParams = Array.isArray(req.body.parameters) ? req.body.parameters : [];

    if (!plantId || !analysisType || !date || !sampleLabel) {
      return res.status(400).json({
        success: false,
        message: 'plantId, analysisType, date, and sampleLabel are required.',
      });
    }

    const parameters = rawParams
      .map((p) => ({
        name: String(p?.name || '').trim(),
        value: String(p?.value ?? '').trim(),
        unit: String(p?.unit || '').trim(),
      }))
      .filter((p) => p.name !== '');

    const hasAnyValue = parameters.some((p) => p.value !== '');
    if (!hasAnyValue && !notes) {
      return res.status(400).json({
        success: false,
        message: 'Please enter at least one parameter value or a note/reason.',
      });
    }

    const created = await ExtraSample.create({
      company: req.user?.company || null,
      plantId,
      analysisType,
      date,
      sampleLabel,
      time,
      parameters,
      notes,
      enteredBy: req.user?.name || req.user?.username || 'Admin',
    });

    return res.status(201).json({
      success: true,
      message: 'Extra sample saved successfully.',
      data: created,
    });
  } catch (err) {
    console.error('[ExtraSample POST Error]', err);
    return res.status(500).json({
      success: false,
      message: err.message || 'Failed to save extra sample.',
    });
  }
});

/**
 * @route   PUT /api/extra-samples/:id
 * @desc    Update an existing extra sample (Admins only)
 */
router.put('/:id', authorizeRoles('company_admin', 'super_admin'), async (req, res) => {
  try {
    const sample = await ExtraSample.findById(req.params.id);
    if (!sample) {
      return res.status(404).json({
        success: false,
        message: 'Extra sample not found.',
      });
    }

    const sampleLabel = req.body.sampleLabel !== undefined ? String(req.body.sampleLabel).trim() : sample.sampleLabel;
    const time = req.body.time !== undefined ? String(req.body.time).trim() : sample.time;
    const notes = req.body.notes !== undefined ? String(req.body.notes).trim() : sample.notes;
    const parameters = Array.isArray(req.body.parameters)
      ? req.body.parameters
          .map((p) => ({
            name: String(p?.name || '').trim(),
            value: String(p?.value ?? '').trim(),
            unit: String(p?.unit || '').trim(),
          }))
          .filter((p) => p.name !== '')
      : sample.parameters;

    if (!sampleLabel) {
      return res.status(400).json({
        success: false,
        message: 'sampleLabel is required.',
      });
    }

    const hasAnyValue = parameters.some((p) => p.value !== '');
    if (!hasAnyValue && !notes) {
      return res.status(400).json({
        success: false,
        message: 'Please enter at least one parameter value or a note/reason.',
      });
    }

    sample.sampleLabel = sampleLabel;
    sample.time = time;
    sample.notes = notes;
    sample.parameters = parameters;
    sample.enteredBy = req.user?.name || req.user?.username || sample.enteredBy;
    await sample.save();

    return res.status(200).json({
      success: true,
      message: 'Extra sample updated successfully.',
      data: sample,
    });
  } catch (err) {
    console.error('[ExtraSample PUT Error]', err);
    return res.status(500).json({
      success: false,
      message: err.message || 'Failed to update extra sample.',
    });
  }
});

/**
 * @route   DELETE /api/extra-samples/:id
 * @desc    Delete an extra sample (Admins only)
 */
router.delete('/:id', authorizeRoles('company_admin', 'super_admin'), async (req, res) => {
  try {
    const deleted = await ExtraSample.findByIdAndDelete(req.params.id);
    if (!deleted) {
      return res.status(404).json({
        success: false,
        message: 'Extra sample not found.',
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Extra sample deleted.',
    });
  } catch (err) {
    console.error('[ExtraSample DELETE Error]', err);
    return res.status(500).json({
      success: false,
      message: err.message || 'Failed to delete extra sample.',
    });
  }
});

module.exports = router;
