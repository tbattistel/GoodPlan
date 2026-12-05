# Requirements

## R1: Switch theme from Settings

**User story:** As a user who works at night, I want to switch the app to a dark theme, so that the screen is easier on my eyes.

### Acceptance criteria

- **R1.1** WHEN the user picks Light, Dark or System in Settings THE SYSTEM SHALL apply that theme within 100 ms without reloading the page.
- **R1.2** WHILE the dark theme is active THE SYSTEM SHALL meet WCAG AA contrast for all text.
- **R1.3** WHEN the theme control has keyboard focus THE SYSTEM SHALL let the user change the choice with the arrow keys.

## R2: Remember the choice

**User story:** As a returning user, I want the app to remember my theme, so that I don't have to set it every time.

### Acceptance criteria

- **R2.1** WHEN the user reopens the app THE SYSTEM SHALL use the theme they last chose.
- **R2.2** WHERE the choice is System THE SYSTEM SHALL follow the operating system's theme, including changes while the app is open.
