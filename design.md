# DESIGN.md — Yoga Daily Premiere Mobile App

**Version:** 1.0 (Proposed implementation specification)  
**Status:** UI/UX design complete. Owner approval pending.  
**Scope:** Student-facing mobile app, light theme, Android and iOS  
**Reference:** Supplied mobile app style-guide image

---

## 1. Purpose and design direction

Build a calm, modern, premium wellness experience that makes the daily yoga session easy to find and start. Use generous whitespace, clear typography, a restrained teal-and-mint palette, and warm peach accents. The interface should feel welcoming rather than clinical, crowded, or decorative.

This document defines the visual system and interaction presentation. Product logic, authentication, payments, attendance rules, and video behaviour must follow the approved SRS, not be inferred from the illustrative mockup.

### 1.1 Source of truth

- **User-specified:** Primary `#007B70`, secondary `#D8F3EE`, tertiary `#00A88F` and `#F49A65`; Playfair Display for headings; sans-serif for subheadings and descriptions.
- **Derived from the reference image:** Six neutral colours, general dashboard composition, rounded surfaces and outline icons.
- **Proposed for development:** Inter as the specific sans-serif family, font sizes, spacing, component dimensions, semantic state colours, breakpoints, motion and accessibility rules below. These are implementation defaults, not separately approved product requirements.
- The mockup is a visual reference, not a pixel-perfect screen or evidence of approved navigation, features, or copy. Exact hexadecimal tokens take precedence over sampled colours in the generated image.

---

## 2. Colour system

### 2.1 Brand colours

| Token | Hex | Name | Usage |
|---|---|---|---|
| `brand.primary` | `#007B70` | Deep teal | Primary CTA, active navigation, key brand elements, selected controls |
| `brand.secondary` | `#D8F3EE` | Soft mint | Highlight panels, selected backgrounds, feature tile backgrounds |
| `brand.tertiaryTeal` | `#00A88F` | Fresh teal | Progress fills, decorative accents, large graphical elements |
| `brand.tertiaryPeach` | `#F49A65` | Warm peach | Streak icons, achievements, small highlights and badges |

Primary buttons use deep teal, not fresh teal or peach. Keep peach as a small accent rather than a dominant surface. Use flat, exact token colours for interface controls. Photography may contain natural tones and subtle gradients; do not introduce arbitrary interface gradients.

### 2.2 Neutral colours

| Token | Hex | Usage |
|---|---|---|
| `neutral.900` | `#1F2937` | Primary text, dark icons, high-contrast content |
| `neutral.700` | `#4B5563` | Secondary text, subheadings, supporting copy |
| `neutral.500` | `#6B7280` | Descriptions, metadata, placeholder text on white |
| `neutral.200` | `#E5E7EB` | Decorative dividers, subtle borders |
| `neutral.50` | `#F8FAFC` | Subtle surfaces, secondary cards, grouped sections |
| `neutral.0` | `#FFFFFF` | Main app background, white cards, inverse text |

### 2.3 Semantic UI mapping

| Role | Colour |
|---|---|
| Main background | `#FFFFFF` |
| Alternate surface | `#F8FAFC` |
| Highlight surface | `#D8F3EE` |
| Main text | `#1F2937` |
| Display heading | `#007B70` on white; `#1F2937` on mint |
| Secondary text | `#4B5563` |
| Muted text | `#6B7280` on white; `#4B5563` on mint |
| Primary action background / text | `#007B70` / `#FFFFFF` |
| Pressed primary action | `#005E56` |
| Focus ring | `#007B70` |
| Active navigation | `#007B70` |
| Inactive navigation | `#4B5563` |
| Disabled background / text | `#E5E7EB` / `#4B5563` |
| Decorative divider | `#E5E7EB` |
| Interactive field border | `#6B7280` |
| Success foreground / background | `#007B70` / `#D8F3EE` (dark neutral text on mint) |
| Error foreground / background | `#B91C1C` / `#FEF2F2` |
| Warning foreground / background | `#92400E` / `#FFF7ED` |
| Informational foreground / background | `#1F2937` / `#D8F3EE` |

Pressed teal and error/warning colours are proposed functional additions only. They do not expand the marketing palette. Use text and icons alongside colours to communicate states.

### 2.4 Colour balance

Use approximately:

| Colour group | Distribution |
|---|---:|
| White and off-white | 65% |
| Soft mint | 20% |
| Deep teal | 10% |
| Fresh teal and peach combined | 5% |

This is a visual heuristic, not an enforced pixel ratio. Avoid multiple competing coloured cards. Do not use pure black as the default text colour.

---

## 3. Typography

### 3.1 Font families

| Role | Family | Fallback |
|---|---|---|
| Main headings and hero titles | Playfair Display | Native serif / Georgia where available |
| Subheadings, labels, navigation and buttons | Inter (proposed) | Native system sans-serif |
| Descriptions, body text and form inputs | Inter (proposed) | Native system sans-serif |

Bundle licensed font assets locally and load the required weights. Do not depend on network requests for essential typography. Use genuine weight variants rather than artificially bolding regular fonts.

### 3.2 Type scale

Sizes and line heights are logical units (sp on Android; scalable points on iOS). Support system text scaling.

| Style | Font | Size | Line height | Weight |
|---|---|---:|---:|---:|
| Display / hero | Playfair Display | 32 | 40 | 700 |
| Screen title | Playfair Display | 28 | 36 | 600 |
| Major heading | Playfair Display | 24 | 32 | 600 |
| Section subheading | Inter | 20 | 28 | 600 |
| Card title | Inter | 16 | 24 | 600 |
| Body / description | Inter | 16 | 24 | 400 |
| Secondary body | Inter | 14 | 20 | 400 |
| Button label | Inter | 16 | 24 | 600 |
| Input label | Inter | 14 | 20 | 500 |
| Navigation label | Inter | 12 | 16 | 500 |
| Caption / metadata | Inter | 12 | 18 | 400 |
| Progress metric | Inter | 24 | 32 | 700 |

Use sentence case. Reserve Playfair Display for editorial headings and major titles; use sans-serif for compact section headings such as “Your progress”. Avoid all-caps body copy, excessive italics and long paragraphs. Do not render essential text inside raster imagery.

---

## 4. Spacing, layout and shape

### 4.1 Spacing scale

Use a 4-unit grid.

Implementation values: `4, 8, 12, 16, 20, 24, 32, 40, 48`.

Values are logical layout units (dp/pt), not physical pixels.

| Element | Default |
|---|---:|
| Screen horizontal padding | 20 (16 on narrow phones) |
| Gap between major sections | 24 |
| Standard card padding | 16 |
| Gap between cards | 12 |
| Icon-to-label gap | 8 |
| Label-to-field gap | 8 |
| Gap between form fields | 16 |
| Minimum interactive target | 48 × 48 |

### 4.2 Shape and elevation

| Element | Radius |
|---|---:|
| Input | 12 |
| Standard button | 12 |
| Feature tile | 16 |
| Content card | 16 |
| Hero card / large panel | 20 |
| Bottom sheet top corners | 24 |
| Pill CTA or badge | Fully rounded |

Use white or pale mint cards with no shadow by default.

Where separation requires elevation, use a subtle neutral shadow.

Illustrative web equivalent:

`0 4px 12px rgba(31,41,55,0.06)`

Sheets and overlays may use stronger elevation and a dimmed scrim. Avoid thick outlines, glossy effects and heavy drop shadows.

### 4.3 Responsive layout

- Design mobile-first, starting at a 390-unit-wide reference viewport. Support at least 320–430 units without horizontal overflow.
- Respect status bar, bottom system inset, notches, keyboard and safe areas. Never hard-code device frame artwork or the mockup's 9:41 time into the app.
- Main navigation screens use portrait layouts. Video orientation and playback presentation follow the SRS.
- Feature shortcuts can use four columns when readable; switch to two columns on narrow screens or at larger font sizes. Do not truncate important text to maintain four columns.
- Allow vertical scrolling with sufficient bottom padding above the navigation bar.
- On wider devices, constrain reading content to a comfortable width (proposed maximum 600 logical units), except video playback which follows its own layout.

---

## 5. Icons and imagery

Use one consistent outlined icon family (for example, Lucide if supported by the selected stack).

| Icon type | Size |
|---|---:|
| Standard icons | 24 |
| Navigation icons | 24 |
| Feature icons | 28–32 |
| Inline indicators | 16–20 |
| Stroke width | Approximately 2 |

Use rounded joins. Filled icons may indicate selected navigation items. Never rely on icons alone for unfamiliar actions.

Use calm, natural, appropriately licensed yoga photography showing anatomically credible poses. Prefer soft natural light, minimal backgrounds and teal/mint-compatible tones.

Hero images must have a quiet area for text or place text on a separate solid panel. Preserve the original image aspect ratio unless a deliberate crop is designed. Never stretch assets. Use a solid mint placeholder while images load.

Decorative images should not be announced by screen readers; meaningful images need accessible descriptions.

---

## 6. Reusable components

### 6.1 Buttons

| Variant | Appearance | Dimensions |
|---|---|---|
| Primary | Deep teal fill, white label | Minimum height 48; horizontal padding 20 |
| Hero CTA | Deep teal pill, white label, optional play icon | Minimum height 48 |
| Secondary | White fill, deep teal border and text | Minimum height 48 |
| Tertiary / text | Deep teal text on white, no fill | Minimum touch target 48 × 48 |
| Destructive | Error foreground/border or solid dark error fill with white text | Minimum height 48 |

States: default, pressed, focused, loading and disabled.

Primary pressed fill is `#005E56`. Loading keeps the button width and prevents duplicate submission; add a spinner and accessible loading status.

Focus indicators must be visible. Disabled buttons must be visibly different and not actionable; where helpful, explain the reason nearby.

Use only one dominant primary CTA per decision area.

### 6.2 Cards and feature shortcuts

Standard card: radius 16, padding 16, white or off-white surface, optional decorative border.

Feature tile: mint background, centred teal icon and dark-neutral text, with a clear selected/pressed state if interactive.

Show entire card as the touch target when it represents a single action.

Progress cards use a mint surface with dark text, fresh teal or peach icon accents, and spacing rather than thick dividers.

### 6.3 Form controls

Use persistent labels above inputs, 16-unit input text, 48-unit minimum field height and 12-unit horizontal padding.

- Default identifiable border: `#6B7280` when the border is required to distinguish the control.
- Focus: 2-unit teal border without layout shift.
- Error: dark red border, explanatory message and accessibility announcement.

Placeholder text is not a substitute for labels. Use appropriate keyboard types, autofill and accessible show/hide controls where applicable.

### 6.4 Status badges and feedback

Use compact pill badges with 8–12-unit horizontal padding.

Peach badges use dark neutral text. Mint badges use dark text. Errors and warnings use the semantic status palette, a clear label and optional icon.

Do not rely on red/green differences alone. Inline error messages should remain visible until resolved; critical failures should not rely on temporary toast messages alone.

### 6.5 Loading, empty and error states

- **Loading:** Neutral skeletons matching final layout, no excessive shimmer; respect reduced-motion settings.
- **Empty:** Small illustration or icon, short explanatory text and relevant CTA only if available.
- **Error:** Plain-language message with a retry action where appropriate. Preserve existing content when safe.
- **Offline:** Indicate connection status without implying a session or transaction has succeeded.
- **Success:** Short acknowledgement using text plus a teal check icon.

### 6.6 Navigation and header

**Header**

White background, screen title or app name, and only relevant actions.

Proposed base height 56 plus safe-area inset; allow growth for large text.

Use back navigation on child screens. The home header may use Playfair Display and a notification icon.

Add a hamburger only if approved navigation actually requires it; avoid duplicating bottom navigation.

**Bottom navigation**

White surface, thin decorative top divider, 24-unit icons, 12-unit labels, deep teal active state and neutral inactive state.

Base height 64–72 plus bottom safe area.

Each tab needs a visible label and selected accessibility state. Optional active underline as in the reference, but avoid relying on colour alone.

Render only approved top-level destinations.

### 6.7 Dialogs and sheets

White surface, clear title, concise description, generous spacing and obvious primary/secondary actions.

Use bottom sheets for short mobile contextual choices where appropriate.

Support platform dismissal/back behaviour, accessible focus management and explicit confirmation for destructive actions.

---

## 7. Home dashboard — reference layout

Implement the following as the proposed visual hierarchy, top to bottom. Actual routes, copy and metrics must be reconciled with the SRS.

| Section | Design |
|---|---|
| Header | App name in Playfair Display, notification action if supported |
| Daily yoga hero | Large Playfair title, short sans-serif description, wellness imagery, deep teal “Watch today” CTA |
| Feature shortcuts | Four mint tiles in the reference: Streaks, Progress, Free videos, Chat |
| Your progress | Sans-serif section title; optional chevron only when the section is actionable |
| Progress summary | Mint card with a streak metric and total watch time, dark neutral labels, peach flame and teal timer icons |
| Bottom navigation | Reference shows Home, Videos, Progress, Profile |

Use a scrollable content region above a persistent bottom bar.

Suggested hero height 240–300 units, content-driven rather than fixed; title and CTA must remain readable when enlarged.

The hero must not obscure text with the yoga subject. A wider edge-to-edge hero can follow the reference provided it respects safe areas and text padding.

Do not hard-code example values such as “15 days” or “12h 40m”. Bind UI to actual data and use appropriate loading and empty states.

Do not label prerecorded content as a live stream unless the product supports that claim.

Shortcuts may deep-link into approved existing destinations; they must not create duplicate modules merely because they appear in the mockup.

Avoid a CTA that implies playback is available when the SRS says it is not.

---

## 8. Applying the design to other screens

Use these patterns for screens that exist in the approved app scope. This section is visual guidance, not a new feature list.

| Screen | Visual treatment |
|---|---|
| Authentication / registration | White background, Playfair title, labelled inputs, single primary teal CTA, inline validation |
| Video library | Image thumbnails, sans-serif card titles and metadata, mint or neutral supporting labels; consistent aspect ratios |
| Video playback | Unobstructed content, dark video surround where necessary, accessible controls; exact controls and orientation per SRS |
| Progress / attendance | Mint summary cards, prominent numeric metrics, accessible calendar states using symbols and text as well as colours |
| Subscription / renewal | Clear price hierarchy, neutral plan cards, teal selected state and CTA; status and pricing copy per SRS |
| Chat / support | Neutral conversation background, mint outgoing bubbles with dark text, white incoming bubbles, readable timestamps |
| Profile / settings | White list surfaces, neutral dividers, teal actionable controls, distinct destructive actions |
| Notifications | Clear read/unread distinction using weight or indicator plus colour; concise titles and timestamps |

---

## 9. Accessibility and interaction

Aim for WCAG AA contrast as a design benchmark:

- 4.5:1 for normal text.
- 3:1 for qualifying large text and essential graphical/control boundaries where applicable.

Verify all combinations in the actual implementation, including overlays and states.

| Foreground / background | Approx. contrast | Use |
|---|---:|---|
| White / primary teal | 5.16:1 | Primary button labels |
| Primary teal / white | 5.16:1 | Links and active navigation |
| Primary teal / mint | 4.42:1 | Large text or icons, not normal text |
| Dark neutral / mint | 12.56:1 | Normal text on mint |
| Secondary neutral / mint | 6.47:1 | Supporting text on mint |
| Muted neutral / white | 4.83:1 | Normal descriptions |
| Muted neutral / off-white | 4.62:1 | Normal descriptions |
| Muted neutral / mint | 4.14:1 | Avoid for normal text |
| White / fresh teal | ~3.00:1 | Not normal text; use dark text instead |
| Dark neutral / fresh teal | 4.89:1 | Accent labels |
| White / peach | 2.17:1 | Avoid |
| Dark neutral / peach | 6.75:1 | Peach badge labels |

Light grey dividers are decorative only; they must not be the sole cue identifying interactive controls.

Fresh teal on white is borderline for essential icons; prefer deep teal.

Keep actionable text readable regardless of photographs or gradients.

Provide meaningful screen-reader labels, roles, logical reading order and selected/disabled states.

Support dynamic type, reduced motion, keyboard/switch access where applicable, and 48-unit minimum touch targets.

Do not disable font scaling or use colour as the sole indicator for attendance, errors or selection.

---

## 10. Motion and interaction feedback

Use short, purposeful transitions.

| Interaction | Duration |
|---|---:|
| Press feedback | 120–160 ms |
| Content state transitions | 180–240 ms |
| Bottom sheets | 240–300 ms |

These are proposed defaults.

Use gentle ease-out motion. Respect platform reduced-motion settings; avoid continuous decorative motion, flashing or unnecessary animation.

Haptics may be subtle and must respect device settings.

---

## 11. Implementation tokens

Framework-neutral example. Store these in one shared theme source; map to the selected Android/iOS or cross-platform framework rather than scattering raw values across screens.

```json
{
  "theme": "light",
  "color": {
    "brand": {
      "primary": "#007B70",
      "secondary": "#D8F3EE",
      "tertiaryTeal": "#00A88F",
      "tertiaryPeach": "#F49A65"
    },
    "neutral": {
      "0": "#FFFFFF",
      "50": "#F8FAFC",
      "200": "#E5E7EB",
      "500": "#6B7280",
      "700": "#4B5563",
      "900": "#1F2937"
    },
    "semantic": {
      "background": "#FFFFFF",
      "surface": "#F8FAFC",
      "surfaceHighlight": "#D8F3EE",
      "textPrimary": "#1F2937",
      "textSecondary": "#4B5563",
      "textMuted": "#6B7280",
      "textOnMint": "#1F2937",
      "textOnAccent": "#1F2937",
      "textInverse": "#FFFFFF",
      "actionPrimary": "#007B70",
      "actionPressed": "#005E56",
      "focus": "#007B70",
      "navActive": "#007B70",
      "navInactive": "#4B5563",
      "divider": "#E5E7EB",
      "controlBorder": "#6B7280",
      "disabledBackground": "#E5E7EB",
      "disabledText": "#4B5563",
      "success": "#007B70",
      "successSurface": "#D8F3EE",
      "error": "#B91C1C",
      "errorSurface": "#FEF2F2",
      "warning": "#92400E",
      "warningSurface": "#FFF7ED"
    }
  },
  "font": {
    "heading": "Playfair Display",
    "body": "Inter",
    "weights": {
      "regular": 400,
      "medium": 500,
      "semibold": 600,
      "bold": 700
    }
  },
  "spacing": {
    "xs": 4,
    "sm": 8,
    "md": 12,
    "lg": 16,
    "xl": 20,
    "2xl": 24,
    "3xl": 32,
    "4xl": 40,
    "5xl": 48
  },
  "radius": {
    "input": 12,
    "button": 12,
    "card": 16,
    "hero": 20,
    "sheet": 24,
    "pill": 999
  },
  "size": {
    "touchMin": 48,
    "screenPadding": 20,
    "screenPaddingCompact": 16,
    "cardPadding": 16,
    "icon": 24,
    "header": 56,
    "bottomNavMin": 64
  },
  "motionMs": {
    "press": 140,
    "transition": 220,
    "sheet": 280
  }
}
```

Treat semantic colours as aliases of base tokens in production when the theme framework supports references.

Implement the typography scale from Section 3 in the same theme.

Ensure font weights, radii and state behaviour are shared by all reusable components.

**Suggested shared component names:**

- `AppHeader`
- `AppText`
- `PrimaryButton`
- `SecondaryButton`
- `AppTextField`
- `FeatureTile`
- `SessionHero`
- `ProgressCard`
- `StatusBadge`
- `AppBottomNavigation`
- `EmptyState`
- `ErrorState`
- `LoadingSkeleton`

Adapt naming to repository conventions; do not create separate style implementations for every screen.

---

## 12. Development acceptance checklist

- [ ] Exact four user-specified brand colours used in shared tokens.
- [ ] Neutral colours match the style-guide reference; functional colours isolated to semantic states.
- [ ] Playfair Display used for main headings; selected sans-serif used consistently elsewhere.
- [ ] All colours, type styles, spacing and radii come from the shared theme.
- [ ] Dashboard hierarchy matches the reference without introducing unapproved features.
- [ ] Primary CTA is obvious; inactive, loading, pressed, focused and disabled states work.
- [ ] All regular text and essential controls satisfy applicable contrast targets.
- [ ] Peach and fresh teal do not use white normal-sized text.
- [ ] Responsive layouts work at narrow widths and enlarged system text without clipping or overlap.
- [ ] Safe areas, keyboard and bottom navigation do not obscure content.
- [ ] Screen-reader labels, selection and status announcements are correct.
- [ ] All example values and session availability are connected to real application state.
- [ ] Photography, icon style and component appearance are consistent across screens.
- [ ] Android and iOS visual QA is completed for representative screens and key states.
- [ ] Actual navigation and product behaviour match the approved SRS.

---

## 13. Decisions to confirm

1. Approve Inter as the concrete sans-serif font or replace it with another named family.
2. Approve the reference-derived neutral palette and the additional functional error/warning/pressed-state colours.
3. Approve the proposed light theme, layout dimensions and component defaults; dark mode is not specified.
4. Confirm the final navigation and dashboard shortcuts against the SRS before implementation. The generated phone mockup is illustrative, including its menu, metrics, and copy.

This design specification does not define the backend, data model, technical framework or business logic. If an approved SRS or later approved design decision conflicts with a proposal in this document, follow that approved requirement and update the design tokens accordingly.
