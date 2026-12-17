const {
  getManualShiftEmailStatus,
  sendManualShiftEmail,
} = require('../services/manualShiftEmailService');

const isAuthorizedAdmin = (user) =>
  Boolean(user && (user.role === 'super_admin' || user.role === 'company_admin'));

const getStatus = async (req, res) => {
  if (!isAuthorizedAdmin(req.user)) {
    return res.status(403).json({ success: false, message: 'Admin authorization required.' });
  }
  try {
    let plant = String(req.query.plant || '').trim().toUpperCase().replace(/^PLANT_/, '');
    if (plant === 'OFFSET') plant = 'OFFSITE';
    if (!['ACL', 'SA', 'OFFSITE', 'CO2'].includes(plant)) {
      return res.status(400).json({ success: false, message: 'Valid plant code is required.' });
    }
    const status = await getManualShiftEmailStatus(plant);
    return res.status(200).json({ success: true, ...status });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

const sendEmail = async (req, res) => {
  if (!isAuthorizedAdmin(req.user)) {
    return res.status(403).json({ success: false, message: 'Admin authorization required.' });
  }
  try {
    const plantCode = req.body.plant;
    const result = await sendManualShiftEmail({
      plantCode,
      adminId: req.user._id || req.user.id,
    });
    return res.status(result.statusCode).json({
      success: result.success,
      message: result.message,
      audit: result.audit || null,
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

module.exports = {
  getStatus,
  sendEmail,
};
