const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const { sendUserWelcomeEmail } = require('./services/emailService');

const requiredVars = [
  'MICROSOFT_TENANT_ID',
  'MICROSOFT_CLIENT_ID',
  'MICROSOFT_CLIENT_SECRET',
  'MICROSOFT_SENDER_EMAIL',
];

console.log('--- Environment Check (values hidden) ---');
let allPresent = true;
for (const key of requiredVars) {
  const isSet = Boolean((process.env[key] || '').trim());
  console.log(`${key}: ${isSet ? 'SET' : 'MISSING'}`);
  if (!isSet) allPresent = false;
}
console.log(`CLIENT_URL: ${Boolean((process.env.CLIENT_URL || '').trim()) ? 'SET' : 'NOT SET (optional)'}`);

const recipient = (process.argv[2] || '').trim();
if (!recipient) {
  console.error('\nError: Please pass the authorized test recipient email as an argument.');
  console.error('Example: node test_email_graph.tmp.js test@example.com');
  process.exit(1);
}

if (!allPresent) {
  console.error('\nError: One or more required Microsoft 365 environment variables are missing.');
  process.exit(1);
}

(async () => {
  console.log(`\nSending test welcome email to: ${recipient}`);
  const result = await sendUserWelcomeEmail({
    to: recipient,
    name: 'QCL Graph Test',
    username: 'qcl_test_user',
    role: 'user',
    companyName: 'SPIC – TFL QCL',
  });
  console.log('Result:', JSON.stringify(result, null, 2));
  process.exit(result.emailSent ? 0 : 1);
})();
