# Fix design

## Root cause

`validateEmail()` builds a `RegExp` from the raw input to check the domain, so a `+` in the local part becomes an invalid quantifier and the constructor throws.

## Broken path

```mermaid
flowchart LR
  Form[Login form submit] --> V["validateEmail(input)"]
  V --> R["new RegExp(input)"]
  R -->|"'+' in input"| X[SyntaxError → blank page]
```

## Fix

Call the shared `isEmail()` helper instead of building a regex from the input, and catch unexpected validator errors so the form shows an inline error rather than a blank page.
