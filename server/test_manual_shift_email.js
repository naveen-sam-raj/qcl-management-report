const assert = require('assert');
const { resolveCompletedShiftIST } = require('./services/manualShiftEmailService');

console.log('Running Manual Shift Email Unit Tests...');

// 06:00 IST -> 3rd Shift of previous operating date
const at0600 = new Date('2026-12-16T06:00:00+05:30');
const res0600 = resolveCompletedShiftIST(at0600);
assert.strictEqual(res0600.shift, '3rd Shift');
assert.strictEqual(res0600.operatingDate, '2026-12-15');
console.log('✓ 06:00 IST -> 3rd Shift of previous operating date (2026-12-15)');

// 14:00 IST -> 1st Shift of current operating date
const at1400 = new Date('2026-12-16T14:00:00+05:30');
const res1400 = resolveCompletedShiftIST(at1400);
assert.strictEqual(res1400.shift, '1st Shift');
assert.strictEqual(res1400.operatingDate, '2026-12-16');
console.log('✓ 14:00 IST -> 1st Shift of current operating date (2026-12-16)');

// 22:00 IST -> 2nd Shift of current operating date
const at2200 = new Date('2026-12-16T22:00:00+05:30');
const res2200 = resolveCompletedShiftIST(at2200);
assert.strictEqual(res2200.shift, '2nd Shift');
assert.strictEqual(res2200.operatingDate, '2026-12-16');
console.log('✓ 22:00 IST -> 2nd Shift of current operating date (2026-12-16)');

// Lock ownership / lockToken validation simulation
const lockRecord = { _id: 'lock1', status: 'pending', lockToken: 'token-new' };
const updateWithToken = (filter, update) => {
  if (
    lockRecord._id === filter._id &&
    lockRecord.status === filter.status &&
    lockRecord.lockToken === filter.lockToken
  ) {
    Object.assign(lockRecord, update);
    return lockRecord;
  }
  return null;
};
const oldReqResult = updateWithToken(
  { _id: 'lock1', status: 'pending', lockToken: 'token-old' },
  { status: 'failed' }
);
assert.strictEqual(oldReqResult, null);
assert.strictEqual(lockRecord.status, 'pending');
console.log('✓ Lock ownership: old request cannot overwrite newer lock');

console.log('ALL MANUAL SHIFT EMAIL TESTS PASSED.');
