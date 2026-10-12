# Accessibility Checklist

Detailed accessibility requirements and testing tools for production-quality UI. Derived from `frontend-ui-engineering`.

## WCAG Principles

Make content **Perceivable**, **Operable**, **Understandable**, and **Robust**. Accessibility is both a legal requirement in many jurisdictions (e.g. WCAG/ADA/EAA) and an engineering quality standard.

## Semantic Structure

- [ ] Use the correct native element for the job (`<button>` for buttons, `<nav>` for navigation, `<dialog>` for dialogs, `<ul>`/`<li>` for lists) instead of a `<div>` with a click handler
- [ ] A single `<h1>` per page; heading levels nest without skipping
- [ ] `aria-busy` and `role="status"` states on loading/async content
- [ ] Use `role="list"`, `role="dialog"`, etc. only where the native element doesn't already provide the role

## Keyboard Accessibility

- [ ] All interactive elements are keyboard accessible — Tab through the page end-to-end
- [ ] Focus is visible (focus ring present on every focusable element)
- [ ] Focus moves sensibly when content changes — move focus into a newly opened dialog, trap it while open, and return it on close
- [ ] No keyboard traps (you can Tab out of every state)

## Labels & Names

- [ ] Every interactive element has a programmatic name
- [ ] Form inputs have a visible `<label htmlFor>` (not placeholder-only)
- [ ] Icon-only buttons have an accessible name (`aria-label` or visually-hidden text)
- [ ] Use `aria-label` when there is no visible label

## Color & Contrast

- [ ] Text contrast meets WCAG AA (≥ 4.5:1 normal text, ≥ 3:1 large text)
- [ ] **Color is never the sole indicator of state** — red/green must be paired with text, icons, or patterns

## Screen Readers

- [ ] A screen reader can convey the page's content and structure (install a screen reader or use an emulator to verify)
- [ ] Images have meaningful alt text (or `alt=""` when decorative)
- [ ] Dynamic updates are announced (`aria-live`, `role="status"`)

## Responsive & State

- [ ] Works at breakpoints 320px, 768px, 1024px, 1440px
- [ ] Loading, error, and empty states are all handled (no blank screens)
- [ ] No accessibility warnings in dev tools or axe-core

## Testing Tools

- **axe-core / Accessibility tree in DevTools** — automated checks for contrast, ARIA, landmark, and label issues
- **Screen reader** (e.g. VoiceOver, NVDA, or an emulator) — verify structure and announcements
- **Keyboard-only walkthrough** — Tab through every element to confirm order and focus visibility
- **DevTools Accessibility tab** / Lighthouse accessibility audit — periodic full-page scan

## Red Flags

- Color as the sole indicator of state
- No keyboard navigation tested
- Missing error, loading, or empty states
- Components with no programmatic name
- Text that fails contrast ratio
