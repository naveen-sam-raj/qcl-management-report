/**
 * Email Service Module
 * Microsoft Graph API integration using Azure Entra ID Client Credentials.
 */

const { ClientSecretCredential } = require('@azure/identity');
const { Client } = require('@microsoft/microsoft-graph-client');
const {
  TokenCredentialAuthenticationProvider,
} = require('@microsoft/microsoft-graph-client/authProviders/azureTokenCredentials');

const GRAPH_SCOPE = 'https://graph.microsoft.com/.default';

/**
 * Validates required Microsoft 365 environment variables.
 * Never logs secret values.
 */
const getGraphConfig = () => {
  const tenantId = (process.env.MICROSOFT_TENANT_ID || '').trim();
  const clientId = (process.env.MICROSOFT_CLIENT_ID || '').trim();
  const clientSecret = (process.env.MICROSOFT_CLIENT_SECRET || '').trim();
  const senderEmail = (process.env.MICROSOFT_SENDER_EMAIL || '').trim();

  const missing = [];
  if (!tenantId) missing.push('MICROSOFT_TENANT_ID');
  if (!clientId) missing.push('MICROSOFT_CLIENT_ID');
  if (!clientSecret) missing.push('MICROSOFT_CLIENT_SECRET');
  if (!senderEmail) missing.push('MICROSOFT_SENDER_EMAIL');

  return {
    isConfigured: missing.length === 0,
    missing,
    tenantId,
    clientId,
    clientSecret,
    senderEmail,
  };
};

/**
 * Creates an authenticated Microsoft Graph client using ClientSecretCredential.
 */
const createGraphClient = ({ tenantId, clientId, clientSecret }) => {
  const credential = new ClientSecretCredential(tenantId, clientId, clientSecret);
  const authProvider = new TokenCredentialAuthenticationProvider(credential, {
    scopes: [GRAPH_SCOPE],
  });

  return Client.initWithMiddleware({ authProvider });
};

/**
 * Builds the HTML body for the user welcome email.
 * Never includes plain-text passwords.
 */
const buildWelcomeEmailHtml = ({ name, username, role, companyName, loginUrl }) => {
  const safeName = name || 'User';
  const safeUsername = username || '';
  const safeRole = role === 'company_admin' ? 'Company Administrator' : 'User';
  const safeCompany = companyName || 'SPIC – TFL QCL';
  const loginSection = loginUrl
    ? `<p>You can access the portal at: <a href="${loginUrl}">${loginUrl}</a></p>`
    : '';

  return `
    <div style="font-family: Arial, sans-serif; color: #1f2937; line-height: 1.6; max-width: 600px;">
      <h2 style="color: #0f4c81; margin-bottom: 12px;">Welcome to SPIC – TFL QCL Report Management System</h2>
      <p>Hello <strong>${safeName}</strong>,</p>
      <p>Your account has been created for <strong>${safeCompany}</strong>.</p>
      <table style="border-collapse: collapse; margin: 16px 0; width: 100%;">
        <tr>
          <td style="padding: 8px; border: 1px solid #e5e7eb; font-weight: bold; width: 140px;">Username</td>
          <td style="padding: 8px; border: 1px solid #e5e7eb;">${safeUsername}</td>
        </tr>
        <tr>
          <td style="padding: 8px; border: 1px solid #e5e7eb; font-weight: bold;">Role</td>
          <td style="padding: 8px; border: 1px solid #e5e7eb;">${safeRole}</td>
        </tr>
        <tr>
          <td style="padding: 8px; border: 1px solid #e5e7eb; font-weight: bold;">Company</td>
          <td style="padding: 8px; border: 1px solid #e5e7eb;">${safeCompany}</td>
        </tr>
      </table>
      ${loginSection}
      <p>For security reasons, your password is not included in this email. Please obtain your initial login credentials from your system administrator and change your password after your first sign-in.</p>
      <p style="margin-top: 24px; font-size: 12px; color: #6b7280;">This is an automated message from the SPIC – TFL QCL Report Management System.</p>
    </div>
  `.trim();
};

/**
 * Returns null to safely indicate no active SMTP mail transporter.
 * Kept for backwards compatibility with existing imports.
 */
const createNodemailerTransporter = () => {
  return null;
};

/**
 * Disabled report email delivery function.
 * Kept for backwards compatibility with existing imports.
 */
const sendPureSaltAnalysisReport = async () => {
  return {
    success: true,
    emailSent: false,
    emailStatus: 'disabled',
    message: 'Email notification functionality has been removed.',
  };
};

/**
 * Sends a welcome email to a newly created user via Microsoft Graph API.
 * Non-blocking: returns a structured result object and never throws on delivery failure.
 */
const sendUserWelcomeEmail = async ({ to, name, username, role, companyName } = {}) => {
  if (!to || typeof to !== 'string' || !to.trim()) {
    console.warn('[Email Service] Skipping welcome email: recipient address is missing.');
    return { success: false, emailSent: false, emailStatus: 'skipped', message: 'Recipient email missing.' };
  }

  const config = getGraphConfig();
  if (!config.isConfigured) {
    console.warn(`[Email Service] Microsoft Graph not configured. Missing: ${config.missing.join(', ')}`);
    return {
      success: false,
      emailSent: false,
      emailStatus: 'not_configured',
      message: `Missing configuration: ${config.missing.join(', ')}`,
    };
  }

  try {
    const client = createGraphClient(config);
    const loginUrl = (process.env.CLIENT_URL || '').trim();

    const mailPayload = {
      message: {
        subject: 'Welcome to SPIC – TFL QCL Report Management System',
        body: {
          contentType: 'HTML',
          content: buildWelcomeEmailHtml({
            name,
            username,
            role,
            companyName,
            loginUrl,
          }),
        },
        toRecipients: [
          {
            emailAddress: {
              address: to.trim(),
            },
          },
        ],
      },
      saveToSentItems: true,
    };

    await client
      .api(`/users/${encodeURIComponent(config.senderEmail)}/sendMail`)
      .post(mailPayload);

    console.log(`[Email Service] Welcome email sent to ${to.trim()}`);
    return {
      success: true,
      emailSent: true,
      emailStatus: 'sent',
    };
  } catch (error) {
    const safeMessage = error?.message || 'Unknown Microsoft Graph error';
    console.error(`[Email Service] Failed to send welcome email to ${to.trim()}: ${safeMessage}`);
    return {
      success: false,
      emailSent: false,
      emailStatus: 'failed',
      message: safeMessage,
    };
  }
};

/**
 * Sends a Plant-wise Cumulative Shift Analysis Report email via Microsoft Graph API.
 * Supports one or more recipient addresses. Non-blocking: never throws on failure.
 */
const sendPlantCumulativeReportEmail = async ({ to, subject, html } = {}) => {
  const rawList = Array.isArray(to) ? to : [to];
  const validRecipients = [
    ...new Set(
      rawList
        .filter((addr) => typeof addr === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(addr.trim()))
        .map((addr) => addr.trim().toLowerCase())
    ),
  ];

  if (validRecipients.length === 0) {
    console.warn('[Email Service] Skipping plant report email: no valid recipients.');
    return { success: false, emailSent: false, emailStatus: 'skipped', message: 'No valid recipients.' };
  }

  const config = getGraphConfig();
  if (!config.isConfigured) {
    console.warn(`[Email Service] Microsoft Graph not configured. Missing: ${config.missing.join(', ')}`);
    return {
      success: false,
      emailSent: false,
      emailStatus: 'not_configured',
      message: `Missing configuration: ${config.missing.join(', ')}`,
    };
  }

  try {
    const client = createGraphClient(config);
    const mailPayload = {
      message: {
        subject: subject || 'QCL Analysis Report',
        body: {
          contentType: 'HTML',
          content: html || '',
        },
        toRecipients: validRecipients.map((address) => ({
          emailAddress: { address },
        })),
      },
      saveToSentItems: true,
    };

    await client
      .api(`/users/${encodeURIComponent(config.senderEmail)}/sendMail`)
      .post(mailPayload);

    console.log(`[Email Service] Plant report email sent to ${validRecipients.length} recipient(s): ${validRecipients.join(', ')}`);
    return {
      success: true,
      emailSent: true,
      emailStatus: 'sent',
      recipients: validRecipients,
    };
  } catch (error) {
    const safeMessage = error?.message || 'Unknown Microsoft Graph error';
    console.error(`[Email Service] Failed to send plant report email: ${safeMessage}`);
    return {
      success: false,
      emailSent: false,
      emailStatus: 'failed',
      message: safeMessage,
    };
  }
};

const { evaluateTolerance } = require('./shiftExcelReport');

const escapeHtml = (str) =>
  String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

/**
 * Sends a single-shift Analysis notification email with an .xlsx attachment via Microsoft Graph.
 * - Sender in `To`, plant active users in `Bcc`.
 * - Respects `EMAIL_DRY_RUN=true` (logs subject, attachment name, byte size, recipient COUNT only).
 * - Non-blocking: never throws on missing config or delivery failure.
 */
const sendShiftNotificationEmail = async ({
  bcc = [],
  subject,
  plant,
  analysis,
  dateDisplay,
  shiftLabel,
  attachmentName,
  excelBuffer,
  parameters = [],
  savedValues = {},
  graphClientOverride = null,
} = {}) => {
  const validBcc = [
    ...new Set(
      (Array.isArray(bcc) ? bcc : [bcc])
        .filter((addr) => typeof addr === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(addr.trim()))
        .map((addr) => addr.trim().toLowerCase())
    ),
  ];

  if (validBcc.length === 0) {
    console.warn('[Shift Mail] Skipping: no valid plant recipients.');
    return { success: false, emailSent: false, emailStatus: 'skipped', recipientCount: 0 };
  }

  const byteSize = excelBuffer ? Buffer.byteLength(excelBuffer) : 0;

  if (String(process.env.EMAIL_DRY_RUN || '').toLowerCase() === 'true') {
    console.log(
      `[Shift Mail][DRY_RUN] Subject="${subject}" | Attachment="${attachmentName}" | Bytes=${byteSize} | Recipients=${validBcc.length}`
    );
    return {
      success: true,
      emailSent: false,
      emailStatus: 'dry_run',
      recipientCount: validBcc.length,
      attachmentName,
      byteSize,
    };
  }

  const senderEmail = (process.env.M365_SENDER_EMAIL || process.env.MICROSOFT_SENDER_EMAIL || '').trim();
  const config = getGraphConfig();
  if (!graphClientOverride && (!config.isConfigured || !senderEmail)) {
    console.warn('[Shift Mail] Microsoft Graph not configured. Save succeeded without email.');
    return { success: false, emailSent: false, emailStatus: 'not_configured', recipientCount: validBcc.length };
  }

  const safePlant = escapeHtml(plant);
  const safeDate = escapeHtml(dateDisplay);
  const safeShift = escapeHtml(shiftLabel);
  const safeAnalysis = escapeHtml(analysis);

  const paramTableHtml =
    parameters.length > 0
      ? `<table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:12px;margin:12px 0;">
          <thead>
            <tr style="background:#0F1B33;color:#FFFFFF;">
              <th style="border:1px solid #CBD5E1;padding:6px 10px;">SHIFT</th>
              ${parameters
                .map(
                  (p) =>
                    `<th style="border:1px solid #CBD5E1;padding:6px 10px;">${escapeHtml(
                      p.unit ? `${p.label} (${p.unit})` : p.label
                    )}</th>`
                )
                .join('')}
            </tr>
          </thead>
          <tbody>
            <tr>
              <td style="border:1px solid #CBD5E1;padding:6px 10px;font-weight:bold;">${safeShift}</td>
              ${parameters
                .map((p) => {
                  const raw = savedValues ? savedValues[p.key] : undefined;
                  const { status, display } = evaluateTolerance(raw, p.min, p.max);
                  let style = 'border:1px solid #CBD5E1;padding:6px 10px;text-align:center;';
                  if (status === 'normal') {
                    style += 'color:#15803D;background:#DCFCE7;';
                  } else if (status === 'out') {
                    style += 'color:#B91C1C;background:#FEE2E2;font-weight:bold;';
                  }
                  return `<td style="${style}">${escapeHtml(display)}</td>`;
                })
                .join('')}
            </tr>
          </tbody>
        </table>
        <p style="font-size:11px;color:#475569;margin-top:4px;"><em>Green = within limit, Red = outside limit</em></p>`
      : '';

  const htmlBody = `
    <div style="font-family:Arial,Helvetica,sans-serif;color:#1e293b;line-height:1.6;">
      <p>Dear Team,</p>
      <p>The <strong>${safePlant}</strong> entry (<strong>${safeAnalysis}</strong>) has been submitted successfully.</p>
      <p>
        <strong>Plant:</strong> ${safePlant}<br/>
        <strong>Date:</strong> ${safeDate}<br/>
        <strong>Shift:</strong> ${safeShift}
      </p>
      ${paramTableHtml}
      <p>Please find the Excel report attached with the submitted plant entry details.</p>
      <p>Regards,<br/>QCL Management System</p>
    </div>
  `.trim();

  try {
    const client = graphClientOverride || createGraphClient(config);
    const mailPayload = {
      message: {
        subject,
        body: {
          contentType: 'HTML',
          content: htmlBody,
        },
        toRecipients: [{ emailAddress: { address: senderEmail || 'romoduleautomation@greenstar.net.in' } }],
        bccRecipients: validBcc.map((address) => ({ emailAddress: { address } })),
        attachments: excelBuffer
          ? [
              {
                '@odata.type': '#microsoft.graph.fileAttachment',
                name: attachmentName,
                contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                contentBytes: Buffer.from(excelBuffer).toString('base64'),
              },
            ]
          : [],
      },
      saveToSentItems: true,
    };

    await client
      .api(`/users/${encodeURIComponent(senderEmail || config.senderEmail)}/sendMail`)
      .post(mailPayload);

    console.log(`[Shift Mail] Sent "${subject}" to ${validBcc.length} plant recipient(s).`);
    return {
      success: true,
      emailSent: true,
      emailStatus: 'sent',
      recipientCount: validBcc.length,
      attachmentName,
    };
  } catch (error) {
    const safeMessage = error?.message || 'Unknown Microsoft Graph error';
    console.error(`[Shift Mail] Delivery failed (save unaffected): ${safeMessage}`);
    return {
      success: false,
      emailSent: false,
      emailStatus: 'failed',
      message: safeMessage,
    };
  }
};

module.exports = {
  createNodemailerTransporter,
  sendPureSaltAnalysisReport,
  sendPureSaltReportEmail: sendPureSaltAnalysisReport,
  sendUserWelcomeEmail,
  sendPlantCumulativeReportEmail,
  sendShiftNotificationEmail,
  escapeHtml,
};
