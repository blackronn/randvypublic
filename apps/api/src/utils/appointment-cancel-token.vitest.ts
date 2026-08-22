import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import jwt from 'jsonwebtoken';
import {
  createAppointmentCancelToken,
  verifyAppointmentCancelToken,
} from './appointment-cancel-token.js';

const SECRET = 'test-secret-at-least-16-chars-long';
const APPOINTMENT_ID = '6f1c2c4e-0b6d-4a4e-9d2c-0b5b3a3f1a11';

describe('appointment cancel token', () => {
  const originalSecret = process.env.JWT_SECRET;
  beforeEach(() => { process.env.JWT_SECRET = SECRET; });
  afterEach(() => { process.env.JWT_SECRET = originalSecret; });

  it('round-trips the appointment id and is URL-safe', () => {
    const start = new Date(Date.now() + 3 * 60 * 60 * 1000);
    const token = createAppointmentCancelToken(APPOINTMENT_ID, start);
    expect(token).toMatch(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
    expect(verifyAppointmentCancelToken(token)).toEqual({ appointmentId: APPOINTMENT_ID });
  });

  it('expires 24h after start, but never earlier than 90 days from issue (reschedule-safe)', () => {
    const DAY = 24 * 60 * 60;
    // Uzak randevu: exp = baslangic + 24 saat.
    const farStart = new Date(Date.now() + 200 * DAY * 1000);
    const farDecoded = jwt.decode(createAppointmentCancelToken(APPOINTMENT_ID, farStart)) as { exp: number };
    expect(farDecoded.exp).toBe(Math.floor((farStart.getTime() + DAY * 1000) / 1000));

    // Yakin randevu: ileri tarihe erteleme baglantiyi oldurmesin -> en az 90 gun.
    const nearStart = new Date(Date.now() + 3 * 60 * 60 * 1000);
    const nearDecoded = jwt.decode(createAppointmentCancelToken(APPOINTMENT_ID, nearStart)) as { exp: number };
    expect(nearDecoded.exp).toBeGreaterThanOrEqual(Math.floor(Date.now() / 1000) + 90 * DAY - 5);

    // Gecmis randevu token'i hala dogrulanir; "gecmis" karari DB'den (evaluateCancelLink).
    const pastStart = new Date(Date.now() - 25 * 60 * 60 * 1000);
    expect(verifyAppointmentCancelToken(createAppointmentCancelToken(APPOINTMENT_ID, pastStart))).not.toBeNull();

    // exp'i gecmis token reddedilir.
    const expired = jwt.sign(
      { purpose: 'appointment-cancel', exp: Math.floor(Date.now() / 1000) - 60 },
      SECRET,
      { algorithm: 'HS256', subject: APPOINTMENT_ID, audience: 'randvy-appointment-cancel', issuer: 'randvy-api' },
    );
    expect(verifyAppointmentCancelToken(expired)).toBeNull();
  });

  it('rejects a refresh/access token signed with the same secret (purpose mismatch)', () => {
    const fake = jwt.sign(
      { userId: 'u1', type: 'refresh' },
      SECRET,
      { algorithm: 'HS256', subject: APPOINTMENT_ID, expiresIn: '1h' },
    );
    expect(verifyAppointmentCancelToken(fake)).toBeNull();

    // Dogru aud/iss ama yanlis purpose da gecmemeli.
    const wrongPurpose = jwt.sign(
      { purpose: 'guest-phone-verification' },
      SECRET,
      {
        algorithm: 'HS256',
        subject: APPOINTMENT_ID,
        audience: 'randvy-appointment-cancel',
        issuer: 'randvy-api',
        expiresIn: '1h',
      },
    );
    expect(verifyAppointmentCancelToken(wrongPurpose)).toBeNull();
  });

  it('rejects alg=none and wrong-secret signatures', () => {
    const payload = Buffer.from(JSON.stringify({
      purpose: 'appointment-cancel',
      sub: APPOINTMENT_ID,
      aud: 'randvy-appointment-cancel',
      iss: 'randvy-api',
      exp: Math.floor(Date.now() / 1000) + 3600,
    })).toString('base64url');
    const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    expect(verifyAppointmentCancelToken(`${header}.${payload}.`)).toBeNull();

    const otherSecret = jwt.sign(
      { purpose: 'appointment-cancel' },
      'another-secret-that-is-long-enough',
      { algorithm: 'HS256', subject: APPOINTMENT_ID, audience: 'randvy-appointment-cancel', issuer: 'randvy-api', expiresIn: '1h' },
    );
    expect(verifyAppointmentCancelToken(otherSecret)).toBeNull();
    expect(verifyAppointmentCancelToken('')).toBeNull();
    expect(verifyAppointmentCancelToken('garbage')).toBeNull();
  });
});
