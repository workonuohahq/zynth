# ZYNTH engineering standards

## Responsive design is mandatory
Every new or modified page, component, card, form, table, drawer, dropdown, and expandable section must adapt to the available viewport. Treat responsive behavior as part of completion, not a later enhancement.

- Design mobile-first; verify layouts at approximately 320, 360, 375, 390, 430, 768, 1024, and 1440 CSS pixels.
- Use fluid typography and spacing (for example `clamp()`) instead of fixed desktop-sized text and padding.
- Use `minmax(0, 1fr)`, `min-width: 0`, and safe wrapping for grid/flex children; prevent horizontal page overflow.
- At narrow widths, reflow multi-column cards and forms; convert dense tables to readable stacked/card layouts while preserving every action and data field.
- Keep labels, helper text, numbers, long names, emails, IDs, and currency values readable and wrap safely. Never solve overflow by hiding important content or actions.
- Expandable `details/summary` sections and dropdown controls must remain easy to tap, fit the viewport, and keep their chevrons/actions visible.
- Make buttons and inputs usable on touch devices; avoid tiny hit targets and controls that require hover.
- Respect reduced-motion preferences. Avoid fixed heights that clip content and avoid layout depending on a particular phone model.
- Scope component-specific rules to stable component classes. Reuse the shared responsive rules in `app/globals.css`; do not add one-off breakpoints that conflict with them.
- When changing a shared component, check all roles/pages that reuse it (Member, Investor, ZPA, Lead ZPA, and Admin).
- Before merging, run the project's security/type/build checks and inspect for overflow-prone fixed widths, fixed font sizes, clipped content, and hidden actions at small widths.

A feature is not complete until its content and actions remain usable on both small phones and large screens.
