import { AUTH_COOKIE_NAME } from '../utils/constants.js';
import { env } from '../config/env.js';
import { verifySessionToken } from '../controllers/authController.js';

export function extractToken(req) {
  if (req.cookies && req.cookies[AUTH_COOKIE_NAME]) {
    return req.cookies[AUTH_COOKIE_NAME];
  }
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return null;
}

export async function requireAuth(req, res, next) {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.set('Pragma', 'no-cache');

  const token = extractToken(req);
  if (!token) {
    return res.status(401).json({
      success: false,
      message: 'Authentication required. Please sign in as an organizer.',
    });
  }

  const decoded = verifySessionToken(token);
  if (!decoded) {
    return res.status(401).json({
      success: false,
      message: 'Invalid or expired session. Please sign in again.',
    });
  }

  req.admin = {
    id: 'organizer',
    username: env.adminUsername,
    displayName: 'Event Organizer',
    role: 'admin',
  };
  return next();
}
