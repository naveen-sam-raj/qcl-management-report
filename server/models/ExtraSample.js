const mongoose = require('mongoose');

const extraSampleParameterSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    value: {
      type: String,
      default: '',
      trim: true,
    },
    unit: {
      type: String,
      default: '',
      trim: true,
    },
  },
  { _id: false }
);

const extraSampleSchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: false,
    },
    plantId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    analysisType: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    date: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    sampleLabel: {
      type: String,
      required: true,
      trim: true,
    },
    time: {
      type: String,
      default: '',
      trim: true,
    },
    parameters: {
      type: [extraSampleParameterSchema],
      default: [],
    },
    notes: {
      type: String,
      default: '',
      trim: true,
    },
    enteredBy: {
      type: String,
      default: '',
      trim: true,
    },
  },
  {
    timestamps: true,
  }
);

extraSampleSchema.index({ plantId: 1, analysisType: 1, date: 1, createdAt: 1 });

module.exports = mongoose.model('ExtraSample', extraSampleSchema);
