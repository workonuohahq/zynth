# ZYNTH App Lock

The App Lock is an optional, device-local privacy screen for the installed ZYNTH workspace.

## Available methods
- Six-digit PIN.
- 3×3 pattern using at least four distinct points.
- Optional platform authenticator through WebAuthn with user verification required. The operating system/browser may request Face ID, fingerprint, or the device screen-lock credential depending on the device.

## Data and storage
- No biometric images, face templates, fingerprint data, PIN or pattern are sent to ZYNTH.
- PIN/pattern verifiers are derived with PBKDF2-HMAC-SHA-256 (310,000 iterations) and a random per-device salt, then stored in browser local storage.
- The WebAuthn credential private key remains in the platform authenticator; the browser stores only its credential identifier for the local prompt.
- No Supabase tables or server APIs are required.

## Lock behaviour
- Locks when the app is backgrounded.
- Locks after five minutes without interaction.
- Can be locked immediately from App Lock settings.
- PIN/pattern remain available as fallback when device authentication is unavailable.

## Security boundary
This is a client-side privacy convenience, not an account-authentication factor or a server-side security boundary. It does not replace Supabase authentication, PWA device credentials, API authorization, withdrawal PIN controls, or re-authentication for sensitive actions. A person with browser developer tools, local storage access, or control of the running client can bypass client-side UI checks. High-risk operations must continue to enforce authorization and recent authentication on the server.

## Recovery
Use the sign-out action on the lock screen and sign in again. The user can then remove or reconfigure the local lock on that device.
