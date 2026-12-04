export const passwordMinLength = 6;
export const passwordMaxLength = 30;
export const passwordLengthLabel = `${passwordMinLength}–${passwordMaxLength} ký tự`;

/** @param {string} password */
export function hasNewPasswordLength(password) {
  return password.length >= passwordMinLength && password.length <= passwordMaxLength;
}
