# MY CHAPTERS — NEO-BRUTALIST DESIGN SYSTEM

## 1. Philosophy & Visual Language

My Chapters employs a **Neo-Brutalist** product design language:
- **High-contrast, functional, confident, and tactile.**
- **Strict 2px and 3px solid Deep Navy (`#252943`) outlines on every component.**
- **Hard offset shadows with ZERO blur** (`3px 3px 0 #252943`, `4px 4px 0 #252943`, `6px 6px 0 #252943`).
- **Tactile micro-interactions**: Hover lifts (`translate(-2px, -2px)`), Active presses down (`translate(2px, 2px)` with zero shadow).
- **Zero gradients, zero blur, zero soft glow shadows, and zero backdrop-filters.**
- **Retro-modern UI elements**: Window-card headers with 3 square dots, folder-tab cards, drop-zone empty states with dashed borders, and scrolling ticker strips.

---

## 2. Colours and the Two Themes

Every colour is a **token with a role**, defined once per theme in `client/src/styles/tokens.css`. SCSS uses it
through the variables in `styles/abstracts/_variables.scss` (`$color-ink`, `$color-surface`, ...), JSX through
`var(--color-...)`. Never write a hex or rgba value in a component. Dark is designed on its own; it is not the light
theme inverted.

| Role | Light | Dark | Used for |
| :--- | :--- | :--- | :--- |
| **Page** | `#F5F7FB` | `#101218` | The page behind everything, with the dot grid |
| **Surface** | `#FFFFFF` | `#222738` | Cards, inputs, dialogs, menus |
| **Canvas** | `#F5F7FB` | `#191D29` | Panels inside a card, headers, field icons |
| **Fill** | `#DEE0ED` | `#343B50` | Empty tracks, disabled fills |
| **Ink** | `#252943` | `#F5F7FB` | Text and icons (with muted, subtle and disabled steps) |
| **Outline** | `#252943` | `#6B7694` | Borders of every component |
| **Shadow** | `#252943` | `#41495D` | Hard offset shadows |
| **Primary** | `#3A4EFB` | `#7C8CFF` | Main actions, links, progress |
| **Secondary** | `#33A4FA` | `#55B8FF` | Planned, pending and info states |
| **Success** | `#168B68` | `#38B987` | Done, purchased, avoided |
| **Danger** | `#DC2626` | `#FF6262` | Errors, deleting, over budget |
| **Hero** | `#3A4EFB` | `#3344C4` | Large blue cards, always with white text |
| **Accent Lime** | `#E3FF3B` | `#E3FF3B` | Selected, today, highlights. Always navy text |

Text on a coloured area:
- Lime and Secondary Blue: add `@include on-accent` (or the class `on-accent` in JSX). It turns all text inside navy.
- Primary, Success and Danger: `$color-on-fill` (white in Light, near black in Dark).
- Large blue areas: `@include hero-fill`.

The theme is the `data-theme` attribute of `<html>`:
- `client/public/theme-init.js` sets it before the first paint. It is a file because the production CSP blocks inline scripts.
- `client/src/lib/theme.js` changes it (`useTheme`, `setTheme`) and remembers it in this browser under `mc-theme`.
- The switch is in Profile, under Appearance.

The drawn MemoSpace galleries (Curved, Orbit, 3D World, Memory Book) are artwork and look the same in both themes. They
use the fixed `$palette-*` values, and so do the icons on top of them.

---

## 3. Borders, Shadows & Radii

The values below are those of Light. In code use `$border-navy`, `$shadow-md` and so on, which follow the theme.

### Borders
- **Standard**: `2px solid #252943` on all cards, inputs, buttons, and chips.
- **Thick**: `3px solid #252943` on hero cards, modals, top navigation, and bottom navigation.
- **Dashed**: `2px dashed #252943` on empty drop-zone cards and ghost buttons.

### Hard Shadows (Zero Blur)
- **Small (Chips, small buttons, stat cards)**: `3px 3px 0 #252943`
- **Medium (Standard cards, inputs on focus)**: `4px 4px 0 #252943`
- **Large (Hero cards, modals, dropdowns)**: `6px 6px 0 #252943`
- **Mobile overrides**: Maximum `3px` normal, `4px` hero/modal.

### Corner Radii
- **Inputs & Chips**: `6px` (`$radius-input`, `$radius-chip`)
- **Buttons, Cards & Modals**: `10px` (`$radius-button`, `$radius-card`, `$radius-modal`)
- **Pill / Circular (`9999px`)**: Strictly reserved for user avatars and small status dots.

---

## 4. Typography

- **Headings**: `Plus Jakarta Sans` (fallback `Outfit`), Weight `800` (Extrabold) and `700` (Bold) with tight letter-spacing (`-0.03em`).
- **Body & Inputs**: `Inter` (fallback `Outfit`), Weight `500` / `600`, line-height `1.5`.
- **Labels & Badges**: Weight `800`, Uppercase, tracking `0.05em`, size `11px` - `12px`.
- **Mobile Inputs**: Strictly `16px` font-size to prevent iOS Safari auto-zoom.

---

## 5. Signature Components

### WindowCard
Retro desktop window style card with a top header bar:
- Left: 3 small square Navy dots (`8px x 8px`).
- Center/Left: Uppercase bold title.
- Header background variants: Canvas (`#F5F7FB`), Lime (`#E3FF3B`), Blue (`#3A4EFB`), White (`#FFFFFF`).

### FolderCard
Folder-tabbed card with a distinct tab sitting above the top border in Lime, Secondary Blue, or Navy.

### Ticker
High-contrast marquee ticker strip:
- Background: Lime (`#E3FF3B`).
- Borders: `2px solid #252943` top and bottom.
- Bullets: Small square Navy blocks (`■`).
- Content: Uppercase bold motivational and status items.

### EmptyState Drop Zone
- Border: `2px dashed #252943`.
- Background: `#F5F7FB`.
- Icon: Enclosed inside a bordered Lime square tile (`box-shadow: 2px 2px 0 #252943`).

---

### Form controls
No browser-drawn controls. Use these from `components/common`:
- `DateField`, `TimeField` (`DatePicker.jsx`): the one calendar of the app, with `min`, `max` and keyboard support.
- `Select` and `SelectBox` (`Select.jsx`): dropdowns. `onChange` gets `{ target: { name, value } }`, like a native select.
- Checkboxes, radios, ranges, number fields and textareas are styled globally in `styles/components/_input.scss`.
- A plain `title` attribute is shown as an app tooltip (`Tooltip.jsx`).

### Dialogs
Every dialog, sheet and confirmation is built on the mixins `dialog-frame`, `dialog-header`, `dialog-title` and `dialog-close`.

---

## 6. Do's and Don'ts

### DO:
1. Use 2px solid Deep Navy borders on every interactive and container element.
2. Ensure active states and highlights use Lime (`#E3FF3B`) with Deep Navy text.
3. Keep tap targets >= 44px on mobile viewports (360px - 430px).
4. Provide hard offset shadows (`translate(-2px, -2px)` on hover, `translate(2px, 2px)` on active).
5. Wrap long text and ensure responsive layout never overflows viewport width.

### DO NOT:
1. **NO GRADIENTS**: Never use CSS linear gradients for backgrounds or text.
2. **NO BLUR**: Never use `backdrop-filter: blur(...)` or `filter: blur(...)`.
3. **NO SOFT SHADOWS**: Never use diffuse box-shadows like `rgba(0,0,0,0.1) 0 4px 16px`.
4. **NO OFF-PALETTE COLORS**: Do not introduce purple, coral, pink, yellow, or teal, and check every new component in both themes.
5. **NO 1px BORDERS**: Borders must be 2px (or 3px for hero/modals).
