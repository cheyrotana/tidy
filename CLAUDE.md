# Tidy

## Rules

- Don't write code comments unless absolutely necessary: only when removing one would let someone break something (a safety reason, a workaround). No doc comments that restate names, no section banners.
- Buttons are icon only, with a tooltip on hover. Never put text in a button: use `Button` from `components/ui.tsx`, which takes an `icon` and a `label` (the tooltip). Two buttons in the same group never share an icon. The one exception is the full-width Start bar on the welcome screen.
- Keep UI text to a minimum: a title and the data. No sentences explaining what a screen or setting does.
