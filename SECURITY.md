# Security Policy

## Supported versions

Only the latest release on `main` receives security fixes.

## Report a vulnerability

Please do not open a public issue for security problems. Use GitHub's private vulnerability reporting on the repository's **Security** tab, or contact the maintainer through the contact details on their GitHub profile.

Include:

- A short description of the issue and its impact
- Steps or a minimal spec to reproduce it
- Affected files or commands
- Any suggested fix

You can expect an acknowledgement within a few days and a coordinated disclosure once a fix is available.

## Scope notes

Vidsmith runs locally. It shells out to FFmpeg, Playwright, and optional TTS backends, and can start a local review server. API keys for providers are stored in your browser's local storage or environment variables and are never sent anywhere except the provider you configure. Reports about command injection through specs, path traversal in the review server, or unsafe handling of repository URLs are in scope.
