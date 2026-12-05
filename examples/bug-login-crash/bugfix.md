# Bug analysis

## Current Behavior (Defect)

- **C1** WHEN a user submits the login form with an email containing "+" THEN the system throws "Invalid regular expression" and shows a blank page.

## Expected Behavior (Correct)

- **E1** WHEN a user submits the login form with an email containing "+" THEN the system SHALL sign them in like any other valid email.
- **E2** WHEN a user submits an email that is not valid THEN the system SHALL show the inline "Enter a valid email" error.

## Unchanged Behavior (Regression Prevention)

- **U1** WHEN a user signs in with a plain email and the correct password THEN the system SHALL CONTINUE TO sign them in.
- **U2** WHEN a user enters a wrong password THEN the system SHALL CONTINUE TO show "Email or password is incorrect".

## Reproduction

1. Open `/login`.
2. Enter `ana+work@example.com` and any password.
3. Click **Sign in**: the page goes blank and the console shows `SyntaxError: Invalid regular expression`.

Seen on Chrome 131 and Firefox 133, branch `main` at `4f2c1e9`.
