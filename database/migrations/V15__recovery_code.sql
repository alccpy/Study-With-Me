-- Recovery code: a hashed one-time code that lets a person with no email reset their password (see AuthService).
ALTER TABLE users ADD COLUMN recovery_code_hash varchar(100);
