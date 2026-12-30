import crypto from 'crypto';
import { env } from '../config/env.js';
import { AUTH_COOKIE_NAME } from '../utils/constants.js';

const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours

function getSigningKey() {
  return crypto.createHash('sha256').update(`secret-box:${env.adminUsername}:${env.adminPassword}`).digest();
}

export function createSessionToken(username) {
  const payload = Buffer.from(
    JSON.stringify({
      sub: 'organizer',
      username,
      role: 'admin',
      exp: Date.now() + SESSION_TTL_MS,
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', getSigningKey()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;

  const expectedSig = crypto.createHmac('sha256', getSigningKey()).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!decoded || decoded.role !== 'admin' || typeof decoded.exp !== 'number' || decoded.exp < Date.now()) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

function getCookieOptions() {
  return {
    httpOnly: true,
    secure: env.isProd,
    sameSite: env.isProd ? 'none' : 'lax',
    maxAge: SESSION_TTL_MS,
    path: '/',
  };
}

export async function loginAdmin(req, res) {
  const username = String(req.body.username || '').trim().toLowerCase();
  const password = String(req.body.password || '');

  if (username !== env.adminUsername || password !== env.adminPassword) {
    return res.status(401).json({
      success: false,
      message: 'Invalid username or password.',
    });
  }

  const token = createSessionToken(username);
  res.cookie(AUTH_COOKIE_NAME, token, getCookieOptions());

  return res.json({
    success: true,
    message: 'Signed in successfully.',
    admin: {
      id: 'organizer',
      username: env.adminUsername,
      displayName: 'Event Organizer',
      role: 'admin',
    },
  });
}

export function logoutAdmin(_req, res) {
  res.clearCookie(AUTH_COOKIE_NAME, {
    httpOnly: true,
    secure: env.isProd,
    sameSite: env.isProd ? 'none' : 'lax',
    path: '/',
  });
  return res.json({
    success: true,
    message: 'Signed out successfully.',
  });
}

export function getCurrentAdmin(req, res) {
  return res.json({
    success: true,
    admin: req.admin,
  });
}
