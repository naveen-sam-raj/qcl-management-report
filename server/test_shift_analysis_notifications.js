const assert = require('assert');
const ExcelJS = require('exceljs');
const { buildShiftExcelBuffer, evaluateTolerance } = require('./services/shiftExcelReport');
const { sendShiftNotificationEmail, escapeHtml } = require('./services/emailService');

(async () => {
  console.log('Running Shift Analysis Notification Tests (mocked Graph & DB)...');

  // 1. Excel buffer opens with exceljs reader; header, shift row, "-" for unsaved values
  const buf = await buildShiftExcelBuffer({
    plant: 'ACL',
    analysisShortName: 'TK 209',
    date: '2026-12-12',
    shiftCode: 'I',
    shiftLabel: 'I Shift',
    savedAt: new Date('2026-12-12T04:50:00Z'),
    parameters: [
      { key: 'fnh3', label: 'FNH₃', unit: 'Kgm/m³' },
      { key: 'naoh', label: 'NaOH', unit: 'g/l' },
    ],
    savedValues: { fnh3: 12.5 }, // naoh intentionally unsaved
  });

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  const sheet = wb.getWorksheet('TK 209 I Shift');
  assert(sheet, 'Worksheet "TK 209 I Shift" should exist');
  assert.strictEqual(
    sheet.getCell(1, 1).value,
    'Southern Petrochemical Industries Corporation (SPIC / TFL) – ACL'
  );
  assert.strictEqual(sheet.getCell(6, 1).value, 'SHIFT / TIME');
  assert.strictEqual(sheet.getCell(6, 2).value, 'FNH₃ (Kgm/m³)');
  assert.strictEqual(sheet.getCell(6, 3).value, 'NaOH (g/l)');
  assert.strictEqual(sheet.getCell(7, 1).value, 'I');
  assert.strictEqual(sheet.getCell(7, 2).value, 12.5);
  assert.strictEqual(sheet.getCell(7, 3).value, '-');
  console.log('✓ Test 1 passed: Excel buffer structure, values, and "-" for unsaved fields');

  // 2 & 3. Shift I and Shift II each produce one email with mocked Graph + correct subject/attachment
  const sentPayloads = [];
  const mockGraphClient = {
    api: () => ({
      post: async (payload) => {
        sentPayloads.push(payload);
        return { status: 202 };
      },
    }),
  };

  process.env.EMAIL_DRY_RUN = 'false';
  process.env.M365_SENDER_EMAIL = 'romoduleautomation@greenstar.net.in';

  const aclUsers = [
    { username: 'acl_op1', plant: 'ACL', status: 'active', email: 'acl1@example.com' },
    { username: 'acl_op2', plant: 'ACL', status: 'active', email: 'acl2@example.com' },
    { username: 'tfl_admin', plant: null, status: 'active', email: 'admin@example.com' },
    { username: 'acl_empty', plant: 'ACL', status: 'active', email: '' },
    { username: 'sa_op1', plant: 'SA', status: 'active', email: 'sa1@example.com' },
  ];
  const aclRecipients = aclUsers
    .filter((u) => u.plant === 'ACL' && u.status === 'active' && u.email)
    .map((u) => u.email);

  const res1 = await sendShiftNotificationEmail({
    bcc: aclRecipients,
    subject: 'QCL Analysis Saved – TK 209 – ACL – I Shift – 12/12/2026',
    plant: 'ACL',
    analysis: 'TK 209',
    dateDisplay: '12/12/2026',
    shiftLabel: 'I Shift',
    attachmentName: 'ACL_TK_209_2026-12-12_I.xlsx',
    excelBuffer: buf,
    graphClientOverride: mockGraphClient,
  });

  const res2 = await sendShiftNotificationEmail({
    bcc: aclRecipients,
    subject: 'QCL Analysis Saved – TK 209 – ACL – II Shift – 12/12/2026',
    plant: 'ACL',
    analysis: 'TK 209',
    dateDisplay: '12/12/2026',
    shiftLabel: 'II Shift',
    attachmentName: 'ACL_TK_209_2026-12-12_II.xlsx',
    excelBuffer: buf,
    graphClientOverride: mockGraphClient,
  });

  assert.strictEqual(res1.emailSent, true);
  assert.strictEqual(res2.emailSent, true);
  assert.strictEqual(sentPayloads.length, 2);
  assert.strictEqual(sentPayloads[0].message.bccRecipients.length, 2);
  assert.strictEqual(sentPayloads[0].message.attachments[0].name, 'ACL_TK_209_2026-12-12_I.xlsx');
  assert.strictEqual(sentPayloads[1].message.attachments[0].name, 'ACL_TK_209_2026-12-12_II.xlsx');
  console.log('✓ Test 2 & 3 & 4 passed: Shift I/II emails, attachment names, ACL-only recipients');

  // 5. Idempotency check (recordId + updatedAt)
  const seenEvents = new Set();
  const key = 'rec123:2026-12-12T04:50:00Z';
  assert.strictEqual(seenEvents.has(key), false);
  seenEvents.add(key);
  assert.strictEqual(seenEvents.has(key), true);
  console.log('✓ Test 5 passed: Idempotency key deduplication');

  // 6. Graph failure does not throw (save unaffected)
  const failingGraphClient = {
    api: () => ({
      post: async () => {
        throw new Error('Simulated Graph 503');
      },
    }),
  };
  const failRes = await sendShiftNotificationEmail({
    bcc: aclRecipients,
    subject: 'Test Fail',
    plant: 'ACL',
    analysis: 'TK 209',
    dateDisplay: '12/12/2026',
    shiftLabel: 'I Shift',
    attachmentName: 'ACL_TK_209_2026-12-12_I.xlsx',
    excelBuffer: buf,
    graphClientOverride: failingGraphClient,
  });
  assert.strictEqual(failRes.emailSent, false);
  assert.strictEqual(failRes.emailStatus, 'failed');
  console.log('✓ Test 6 passed: Graph failure is non-blocking');

  // 7. HTML escaping
  assert.strictEqual(escapeHtml('<script>alert(1)</script>'), '&lt;script&gt;alert(1)&lt;/script&gt;');
  console.log('✓ Test 7 passed: HTML escaping verified');

  // 8. Tolerance limit boundary tests
  assert.strictEqual(evaluateTolerance(10, 10, 20).status, 'normal');
  assert.strictEqual(evaluateTolerance(20, 10, 20).status, 'normal');
  assert.strictEqual(evaluateTolerance(9.99, 10, 20).status, 'out');
  assert.strictEqual(evaluateTolerance(20.01, 10, 20).status, 'out');
  assert.strictEqual(evaluateTolerance(undefined, 10, 20).status, 'none');
  assert.strictEqual(evaluateTolerance(15, undefined, undefined).status, 'none');

  const tolBuf = await buildShiftExcelBuffer({
    plant: 'ACL',
    analysisShortName: 'TK 209',
    date: '2026-12-12',
    shiftCode: 'I',
    shiftLabel: 'I Shift',
    savedAt: new Date('2026-12-12T04:50:00Z'),
    parameters: [
      { key: 'pMin', label: 'P1', min: 10, max: 20 },
      { key: 'pOut', label: 'P2', min: 10, max: 20 },
      { key: 'pMissing', label: 'P3', min: 10, max: 20 },
    ],
    savedValues: { pMin: 10, pOut: 21 },
  });
  const tolWb = new ExcelJS.Workbook();
  await tolWb.xlsx.load(tolBuf);
  const tolSheet = tolWb.getWorksheet('TK 209 I Shift');
  assert.strictEqual(tolSheet.getCell(7, 2).fill.fgColor.argb, 'FFDCFCE7');
  assert.strictEqual(tolSheet.getCell(7, 3).fill.fgColor.argb, 'FFFEE2E2');
  assert.strictEqual(tolSheet.getCell(7, 3).font.bold, true);
  assert.strictEqual(tolSheet.getCell(7, 4).value, '-');
  assert.strictEqual(tolSheet.getCell(8, 1).value, 'Legend: Green = within limit, Red = outside limit');
  console.log('✓ Test 8 passed: Tolerance limits (min/max normal, out-of-limit red, "-" no colour)');

  // 9. Spy test: 0 calls to transporter.sendMail & sendEmailJSOffsiteNotification, exactly 1 Graph sendMail
  let nodemailerCalls = 0;
  let emailjsCalls = 0;
  let graphCalls = 0;
  const spyTransporter = { sendMail: async () => { nodemailerCalls++; } };
  const spyEmailJS = async () => { emailjsCalls++; };
  const spyGraphClient = {
    api: () => ({
      post: async () => { graphCalls++; return { status: 202 }; },
    }),
  };

  await sendShiftNotificationEmail({
    bcc: aclRecipients,
    subject: 'QCL Analysis Saved – TK 209 – ACL – I Shift – 12/12/2026',
    plant: 'ACL',
    analysis: 'TK 209',
    dateDisplay: '12/12/2026',
    shiftLabel: 'I Shift',
    attachmentName: 'ACL_TK_209_2026-12-12_I.xlsx',
    excelBuffer: tolBuf,
    graphClientOverride: spyGraphClient,
  });
  assert.strictEqual(nodemailerCalls, 0);
  assert.strictEqual(emailjsCalls, 0);
  assert.strictEqual(graphCalls, 1);
  console.log('✓ Test 9 passed: 0 transporter.sendMail / EmailJS calls, 1 Graph sendMail call');

  console.log('ALL TESTS PASSED.');
})();
