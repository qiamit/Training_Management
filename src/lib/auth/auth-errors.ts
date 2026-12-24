/** Firebase's sign-in errors in plain words; anything else as it came. */
export function authErrorMessage(message: string): string {
  if (/invalid-credential|user-not-found|wrong-password/.test(message)) {
    return "Email or password is incorrect.";
  }
  if (/invalid-verification-code|code-expired/.test(message)) {
    return "That code is not right or has expired. Enter the newest code from your authenticator app.";
  }
  if (message.includes("email-already-in-use")) {
    return "An account with this email already exists. Sign in instead.";
  }
  if (message.includes("password-does-not-meet-requirements")) {
    return "Password must be at least 8 characters.";
  }
  if (message.includes("too-many-requests")) {
    return "Too many attempts. Please wait a few minutes and try again.";
  }
  if (message.includes("network-request-failed")) {
    return "No internet connection. Please check and try again.";
  }
  return message;
}
