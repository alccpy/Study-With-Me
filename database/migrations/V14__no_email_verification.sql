-- Email verification was removed: every existing account may log in.
UPDATE users SET email_verified = true WHERE NOT email_verified;
