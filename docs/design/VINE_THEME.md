# Vine theme

The site's look since 2026-12 (owner decision): an off-white page, grape vines in faded,
painterly green, and black line drawings of micronutrient molecules at the sides. Built on
shadcn/ui (Tailwind CSS); how to build pages with it is in [COMPONENTS.md](COMPONENTS.md). The approved preview is in `docs/design/preview/` (`home.dc.html`,
`food.dc.html`; the `/_blob/...` image urls there are the files in `food-nutrition-app/public/decor/`).

## Tokens

| Token | Light | Dark |
|---|---|---|
| background | `#FBFAF6` | `#161A17` |
| surface (cards) | `#FFFFFF` | `#1E231F` |
| surface-2 (soft panels) | `#F5F7F1` | `#232923` |
| foreground (text) | `#1F2621` | `#E8ECE5` |
| muted text | `#4B524D` (secondary), `#5A615C` (tertiary) | `#B7BFB4`, `#9AA397` |
| primary (buttons, links) | `#3F5F42`, hover `#2C452F`, text on it `#FFFFFF` | `#A9C6A3`, hover `#C2D9BC`, text on it `#14201A` |
| primary-soft (active nav, chips) | `#EAF0E6` with text `#2C452F` | `#2A3A2B` with text `#CFE3C9` |
| neutral chip | `#F2F1EA` with text `#3B403C` | `#2A2E2A` with text `#D5DAD2` |
| border | `#E3E8DF`; inputs `#CFD8CB` | `#323A33`; inputs `#3D473E` |
| meter | fill `#5E7A5A` on track `#EEF1EA` | fill `#8FB08A` on track `#2B322C` |

Every text color must reach 4.5:1 on its background (3:1 for 24 px+).

## Type

- Headings and the logo: **Fraunces** (600; 400 for subtitles; italic for decor captions).
- Everything else: **Nunito Sans** (400, 600, 700).
- Self-hosted from npm (`@fontsource-variable/...`), never loaded from Google at runtime
  (the CSP allows only this site, and it keeps visitors' data private).
- Numbers in tables and meters use tabular figures.

## Shape

- Cards: radius 20-22 px, 1 px border, shadow `0 1px 2px rgba(31,38,33,.04), 0 8px 24px rgba(63,95,66,.06)`.
- Buttons, nav items, chips: full pill (999 px). Inputs and selects: radius 12 px, min height 44 px.
- Content column max 760 px on reading pages, 1120 px for the header, wider for the planner.

## Decor (`public/decor/`)

- `vine-top.svg`: across the top of every page, behind the header (about 220-240 px tall, object-fit cover).
- `vine-side.svg`: down one edge; molecules down the other. Alternate sides by page type
  (home: vine left, molecules right; food pages: mirrored) so pages don't feel stamped.
- Molecules (`vitamin-*.svg`, `folate.svg`): black outlines, no fill, at about 60% opacity,
  each with a small italic Fraunces caption ("Vitamin D3 · cholecalciferol").
  Prefer molecules relevant to the page (vitamin D on fish, folate on greens) where it's easy.
- Decor is `aria-hidden`, `pointer-events: none`, never under text that has to be read, and
  hidden below 960 px wide (the top vine stays, smaller).
- Dark mode: vines at lower opacity; molecules inverted to light outlines (`filter: invert(1)`) at ~45%.
- Regenerate the art with `scripts/design/molecules.py` (RDKit; exact structures from SMILES)
  and `scripts/design/vines.py`. The vines grow node by node along one stem curve: a leaf on
  alternating sides at every node, and opposite it a grape cluster, a tendril or nothing. Every
  petiole, cluster stalk and tendril starts on a point computed on that curve, clusters hang
  straight down from their stalks, and nothing overlaps; the script asserts all of this before
  it writes the SVGs, so don't hand-edit them.

## Rules kept from before

Phone width works everywhere (16 px gutters, no sideways scroll), dark mode works, every
control is a real button/link/input with a label, touch targets are at least 44 px, no emoji,
no gradient washes. Plain, friendly copy stays as it is.
