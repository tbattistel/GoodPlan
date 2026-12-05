# Design

## Architecture

```mermaid
flowchart LR
  Toggle[Settings toggle] --> Store[Theme store]
  OS[prefers-color-scheme] --> Store
  Store --> Root[data-theme on html]
  Root --> Tokens[CSS variables]
```

## Data flow

The toggle writes the choice to the theme store. The store saves it to user settings, resolves the effective theme (System follows `prefers-color-scheme`) and sets `data-theme` on the root element. Components read colours only from CSS variables.

## Components

- `themeStore`: `choice` (light | dark | system), `effective` (light | dark), `setChoice()`.
- `ThemeToggle`: a three-option radio group on the Settings page.
- `tokens.css`: one set of variables per theme.

## Error handling

If saved settings can't be read, the store falls back to System and logs a warning.
