const mongoose = require('mongoose');

const shiftEmailAuditSchema = new mongoose.Schema(
  {
    plant: {
      type: String,
      required: true,
      enum: ['ACL', 'SA', 'OFFSITE', 'CO2'],
      uppercase: true,
      trim: true,
    },
    shift: {
      type: String,
      required: true,
      enum: ['1st Shift', '2nd Shift', '3rd Shift'],
      trim: true,
    },
    operatingDate: {
      type: String,
      required: true,
      trim: true,
    },
    recipients: {
      type: [String],
      default: [],
    },
    status: {
      type: String,
      enum: ['pending', 'sent', 'failed'],
      default: 'pending',
    },
    sentAt: {
      type: Date,
      default: null,
    },
    adminId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    errorDetails: {
      type: String,
      default: '',
    },
    lockToken: {
      type: String,
      default: '',
    },
  },
  { timestamps: true }
);

shiftEmailAuditSchema.index({ plant: 1, operatingDate: 1, shift: 1 }, { unique: true });

module.exports = mongoose.model('ShiftEmailAudit', shiftEmailAuditSchema);
