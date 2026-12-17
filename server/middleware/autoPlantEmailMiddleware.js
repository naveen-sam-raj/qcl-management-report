/**
 * Auto Plant Email Middleware
 * Automatic email on Analysis Save is disabled.
 * Shift entry emails are sent only via the Admin Manual Email Control.
 */

const autoPlantEmailMiddleware = (req, res, next) => {
  return next();
};

module.exports = autoPlantEmailMiddleware;
