import dotenv from 'dotenv';

dotenv.config();

export const env = {
  port: Number(process.env.PORT) || 5050,
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
  clientOrigins: (process.env.CLIENT_ORIGIN || 'http://localhost:5174')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  submitRateLimitMax: Number(process.env.SUBMIT_RATE_LIMIT_MAX) || 20,
  loginRateLimitMax: Number(process.env.LOGIN_RATE_LIMIT_MAX) || 10,
  adminUsername: (process.env.ADMIN_USERNAME || 'organizer').trim().toLowerCase(),
  adminPassword: process.env.ADMIN_PASSWORD || 'secretbox123',
};
