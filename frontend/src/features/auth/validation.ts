// Client-side checks only. The backend remains the authority (see App Flow, section 2).
// The password policy is not yet defined in the documentation, so only "required" is checked here.
export type FieldError = string | null;

export const validateEmail = (v: string): FieldError => {
  if (!v.trim()) return 'Enter your email address.';
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()) ? null : 'Enter a valid email address.';
};

export const validateUsername = (v: string): FieldError => {
  if (!v.trim()) return 'Choose a username.';
  return v.trim().length <= 40 ? null : 'Usernames can be at most 40 characters.';
};

export const validatePassword = (v: string): FieldError => (v ? null : 'Enter your password.');
