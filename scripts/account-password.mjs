import { randomBytes, scryptSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { hasNewPasswordLength, passwordLengthLabel } from '../shared/passwordPolicy.mjs';

const [inputEmail = '', profileId = 'admin_root'] = process.argv.slice(2);
const email = inputEmail.trim().toLowerCase();
if (email.length > 254 || !/^[a-z0-9._+%-]+@[a-z0-9.-]+\.[a-z0-9-]+$/.test(email) || !/^[a-zA-Z0-9_-]{1,50}$/.test(profileId)) {
  throw new Error('Email hoặc mã hồ sơ không hợp lệ.');
}
const password = readFileSync(0, 'utf8').replace(/\r?\n$/, '');
if (!hasNewPasswordLength(password)) throw new Error(`Mật khẩu cần ${passwordLengthLabel}.`);
const salt = randomBytes(16).toString('hex');
const hash = scryptSync(password, salt, 64).toString('hex');

console.log(`BEGIN;
SELECT pg_catalog.pg_advisory_xact_lock(725931004);
WITH saved AS (
  INSERT INTO rental_private.web_credentials (profile_id, email, salt, password_hash)
  SELECT p.id, '${email}', '${salt}', '${hash}' FROM public.profiles p
  WHERE p.id = '${profileId}' AND p.status = 'active'
    AND NOT EXISTS (SELECT 1 FROM public.profiles other WHERE lower(other.email) = '${email}' AND other.id <> p.id)
    AND NOT EXISTS (
      SELECT 1 FROM auth.users u WHERE lower(u.email) = '${email}' AND u.id::text <> p.id
        AND NOT EXISTS (SELECT 1 FROM rental_private.accounts a WHERE a.auth_id = u.id AND a.profile_id = p.id)
    )
  ON CONFLICT (profile_id) DO UPDATE SET email = excluded.email, salt = excluded.salt, password_hash = excluded.password_hash
  RETURNING profile_id
)
DELETE FROM rental_private.web_sessions WHERE profile_id IN (SELECT profile_id FROM saved);
SELECT profile_id, email FROM rental_private.web_credentials WHERE profile_id = '${profileId}' AND email = '${email}';
COMMIT;`);
