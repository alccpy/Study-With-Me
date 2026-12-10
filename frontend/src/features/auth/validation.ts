// Client-side checks only, to save a round trip. The backend repeats every rule and remains the authority.
export type FieldError = string | null;

export const validateEmail = (v: string): FieldError => {
  if (!v.trim()) return 'Enter your email address.';
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()) ? null : 'Enter a valid email address.';
};

export const validateUsername = (v: string): FieldError => {
  if (!v.trim()) return 'Choose a username.';
  return /^[A-Za-z0-9_]{3,20}$/.test(v.trim()) ? null : 'Use 3-20 letters, numbers or underscores.';
};

/** For logging in: any non-empty password is sent to the server. */
export const validatePassword = (v: string): FieldError => (v ? null : 'Enter your password.');

/** For choosing a new password: at least 8 characters with a letter and a number (at most 72 bytes, a limit of the hashing method). */
export const validateNewPassword = (v: string): FieldError => {
  if (!v) return 'Choose a password.';
  if ([...v].length < 8) return 'Use at least 8 characters.';
  if (!/\p{L}/u.test(v) || !/\d/.test(v)) return 'Include at least one letter and one number.';
  if (new TextEncoder().encode(v).length > 72) return 'Use at most 72 bytes (about 72 letters).';
  return null;
};
