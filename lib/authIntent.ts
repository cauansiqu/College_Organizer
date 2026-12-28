// Lets Settings' "Create an account" (demo visitors) open the auth screen in
// sign-up mode. Signing out makes Stack.Protected mount the auth screen fresh,
// and a route param can get lost in that guard swap, so a module-level flag
// is the reliable hand-off: set it before signOut(), read it once on mount.

let signupRequested = false;

export function requestSignup(): void {
  signupRequested = true;
}

// Returns whether sign-up was requested, and clears the flag so it only
// applies to the next auth screen mount.
export function consumeSignupRequest(): boolean {
  const requested = signupRequested;
  signupRequested = false;
  return requested;
}

// Same hand-off for account deletion: lets the auth screen say "Your account
// was deleted." after the sign-out swaps screens.
let accountDeleted = false;

export function announceAccountDeleted(): void {
  accountDeleted = true;
}

export function consumeAccountDeleted(): boolean {
  const deleted = accountDeleted;
  accountDeleted = false;
  return deleted;
}
