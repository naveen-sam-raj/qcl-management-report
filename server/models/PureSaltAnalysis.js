const mongoose = require('mongoose');

const pureSaltAnalysisSchema = new mongoose.Schema(
  {
    date: {
      type: String,
      required: [true, 'Analysis date is required'],
      index: true,
      trim: true,
    },
    plant: {
      type: String,
      default: 'ACL',
      trim: true,
    },
    analysisType: {
      type: String,
      default: 'Pure Salt Analysis',
      trim: true,
    },
    shift: {
      type: String,
      default: 'All Shifts (I, II, III)',
      trim: true,
    },
    rows: {
      rawSalt: {
        nacl: { type: Number, default: null },
        ca: { type: Number, default: null },
        mg: { type: Number, default: null },
        so4: { type: Number, default: null },
        ir: { type: Number, default: null },
        h2o: { type: Number, default: null },
        notes: { type: String, default: '' },
      },
      shift1: {
        nacl: { type: Number, default: null },
        ca: { type: Number, default: null },
        mg: { type: Number, default: null },
        so4: { type: Number, default: null },
        ir: { type: Number, default: null },
        h2o: { type: Number, default: null },
        notes: { type: String, default: '' },
      },
      shift2: {
        nacl: { type: Number, default: null },
        ca: { type: Number, default: null },
        mg: { type: Number, default: null },
        so4: { type: Number, default: null },
        ir: { type: Number, default: null },
        h2o: { type: Number, default: null },
        notes: { type: String, default: '' },
      },
      shift3: {
        nacl: { type: Number, default: null },
        ca: { type: Number, default: null },
        mg: { type: Number, default: null },
        so4: { type: Number, default: null },
        ir: { type: Number, default: null },
        h2o: { type: Number, default: null },
        notes: { type: String, default: '' },
      },
      composition: {
        nacl: { type: Number, default: null },
        ca: { type: Number, default: null },
        mg: { type: Number, default: null },
        so4: { type: Number, default: null },
        ir: { type: Number, default: null },
        h2o: { type: Number, default: null },
        notes: { type: String, default: '' },
      },
    },
    lockedShifts: {
      rawSalt: { type: Boolean, default: false },
      shift1: { type: Boolean, default: false },
      shift2: { type: Boolean, default: false },
      shift3: { type: Boolean, default: false },
      composition: { type: Boolean, default: false },
      shift1Saved: { type: Boolean, default: false },
      shift2Saved: { type: Boolean, default: false },
      shift3Saved: { type: Boolean, default: false },
      shift3Edits: { type: Number, default: 0 },
    },
    editedFields: {
      type: Map,
      of: Boolean,
      default: {},
    },
    submittedBy: {
      type: String,
      default: 'Plant Operator',
      trim: true,
    },
    submittedById: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      default: null,
    },
    savedAt: {
      type: Date,
      default: Date.now,
    },
    emailRecipient: {
      type: String,
      trim: true,
      default: '',
    },
    emailStatus: {
      type: String,
      enum: ['Pending', 'Sent', 'Failed', 'Skipped', 'pending', 'sent', 'failed', 'skipped', 'disabled'],
      default: 'pending',
    },
    reportFileName: {
      type: String,
      trim: true,
      default: '',
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model('PureSaltAnalysis', pureSaltAnalysisSchema);
