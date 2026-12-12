import jwt from 'jsonwebtoken';

const DEV_SECRET = 'dev-only-secret-change-me';
const SECRET = process.env.JWT_SECRET || DEV_SECRET;

if (process.env.NODE_ENV === 'production' && SECRET === DEV_SECRET) {
  throw new Error('JWT_SECRET doit être défini en production (voir docs/DEPLOYMENT.md)');
}

export const COOKIE_NAME = 'gr_token';
export const COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
  maxAge: 24 * 60 * 60 * 1000,
  path: '/',
};

export function signToken(user) {
  return jwt.sign({ sub: user.id, role: user.role }, SECRET, { expiresIn: '1d' });
}

export function verifyToken(token) {
  try {
    return jwt.verify(token, SECRET);
  } catch {
    return null;
  }
}
