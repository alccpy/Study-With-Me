import { describe, expect, it } from 'vitest';
import { validateEmail, validatePassword, validateUsername } from './validation';

describe('auth validation', () => {
  it('requires a well-formed email', () => {
    expect(validateEmail('')).not.toBeNull();
    expect(validateEmail('nope')).not.toBeNull();
    expect(validateEmail(' a@b.co ')).toBeNull();
  });
  it('limits username to 40 characters', () => {
    expect(validateUsername('')).not.toBeNull();
    expect(validateUsername('a'.repeat(41))).not.toBeNull();
    expect(validateUsername('a'.repeat(40))).toBeNull();
  });
  it('requires a password', () => {
    expect(validatePassword('')).not.toBeNull();
    expect(validatePassword('x')).toBeNull();
  });
});
