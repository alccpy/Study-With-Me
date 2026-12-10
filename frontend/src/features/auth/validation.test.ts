import { describe, expect, it } from 'vitest';
import { validateEmail, validateNewPassword, validatePassword, validateUsername } from './validation';

describe('auth validation', () => {
  it('requires a well-formed email', () => {
    expect(validateEmail('')).not.toBeNull();
    expect(validateEmail('nope')).not.toBeNull();
    expect(validateEmail(' a@b.co ')).toBeNull();
  });
  it('limits username to 3-20 letters, numbers and underscores', () => {
    expect(validateUsername('')).not.toBeNull();
    expect(validateUsername('ab')).not.toBeNull();
    expect(validateUsername('a'.repeat(21))).not.toBeNull();
    expect(validateUsername('bad name')).not.toBeNull();
    expect(validateUsername('good_name1')).toBeNull();
    expect(validateUsername('a'.repeat(20))).toBeNull();
  });
  it('login only requires a password to be entered', () => {
    expect(validatePassword('')).not.toBeNull();
    expect(validatePassword('x')).toBeNull();
  });
  it('a new password needs 8+ characters with a letter and a number', () => {
    expect(validateNewPassword('')).not.toBeNull();
    expect(validateNewPassword('abc123')).not.toBeNull();
    expect(validateNewPassword('abcdefgh')).not.toBeNull();
    expect(validateNewPassword('12345678')).not.toBeNull();
    expect(validateNewPassword('abcdefg1')).toBeNull();
    expect(validateNewPassword('a1'.repeat(40))).not.toBeNull();
  });
});
