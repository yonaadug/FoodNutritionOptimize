# Building pages in the Vine theme

How to build a page on the redesign's foundation: the theme, the components, the decor, the
page widths, the patterns, and who may edit what. The look itself is in
[VINE_THEME.md](VINE_THEME.md); the approved previews are in `preview/`.

**See it live.** `app/design/page.tsx` shows every component in the theme. It's a 404
unless the server runs with `DESIGN_PREVIEW=1`:

```sh
cd food-nutrition-app
npm run build && DESIGN_PREVIEW=1 PORT=3830 node scripts/standalone.mjs
# open http://127.0.0.1:3830/design, toggle the theme in the header
```

## Where things are

| What | Where |
|---|---|
| Tokens, Tailwind setup, base styles, shell styles | `food-nutrition-app/app/globals.css` |
| PostCSS (Tailwind v4, no `tailwind.config`) | `food-nutrition-app/postcss.config.mjs` |
| shadcn/ui config | `food-nutrition-app/components.json` (style new-york, aliases `@/components/ui`, `@/lib/utils`) |
| `cn()` | `food-nutrition-app/lib/utils.ts` |
| Components | `food-nutrition-app/components/ui/*` (shadcn ones and the theme's own in lowercase files; `IntentLink`, `Icon`, `NumberInput`, `Toaster`, `InlineScript` from before) |
| Decor | `food-nutrition-app/components/decor/*`, art in `public/decor/` |
| Shell | `components/shell/SiteHeader.tsx`, `SiteFooter.tsx`, `PageContainer.tsx`, `PageSkeletons.tsx`, `NavigationEffects.tsx`, `RouteTransition.tsx`, `ThemeSync.tsx`; `components/ThemeToggle.tsx`; `components/account/AccountMenu.tsx`, `SignedInMenu.tsx` |
| Fonts | imported in `app/layout.tsx` from `@fontsource-variable/fraunces` (opsz, normal and italic) and `@fontsource-variable/nunito-sans` (wght) |
| Tests for all this | `lib/design.test.ts` (tokens have dark values, layer order, no old classes, no Google fonts, decor list, `cn`) |

## The theme

### Colours: always tokens, never hex

Use the Tailwind names below. They switch for dark mode on their own, so a page never
needs a `dark:` colour variant (`dark:` exists for the rare non-colour case).

| Use | Class (`bg-*`, `text-*`, `border-*`, `ring-*`, `fill-*` ...) |
|---|---|
| Page background | `background` (on `<body>` already) |
| Body text | `foreground` |
| Secondary text | `muted-foreground` (#4B524D / #B7BFB4) |
| Tertiary text: captions, "per 3 oz", footnotes | `subtle-foreground` (#5A615C / #9AA397) |
| Fraunces 400 subtitles ("5 foods match") | `heading-soft` |
| Eyebrow above a hero | `eyebrow` |
| Cards, inputs, menus | `card` / `card-foreground`, `popover` |
| Soft panels | `surface-2` (also `muted`) |
| Buttons, links, focus | `primary`, `primary-foreground`, `primary-hover`, `ring` |
| Active nav, soft chips, selected rows | `primary-soft` + `primary-soft-foreground` (also `accent` / `accent-foreground`) |
| Neutral chip | `chip` + `chip-foreground` (also `secondary` / `secondary-foreground`) |
| Borders; input borders | `border`; `input` |
| Meters | `meter` on `meter-track` |
| Status | `success` / `success-soft`, `warning` / `warning-soft`, `danger` / `danger-soft`; `destructive` (+ `-foreground`) for the red button |
| Macro colours | `protein`, `carbs`, `fat` |
| Behind a dialog | `overlay` |

Every text token reaches 4.5:1 on the surfaces it's meant for. A new pairing that isn't in
the table (say `text-primary` on `bg-surface-2`) is fine; anything with opacity on text
(`text-foreground/60`) is not: use the next token down instead.

### Dark mode

`<html data-theme="dark">`, set by the inline script in `app/layout.tsx` before the first
paint (the saved choice, else the OS preference) and flipped by `ThemeToggle`. Tailwind's
`dark:` variant is wired to that attribute. Don't read `prefers-color-scheme` in pages.

### Type

- Headings (`h1`-`h4`) are Fraunces 600 by default (base styles); everything else is
  Nunito Sans. `font-heading` puts Fraunces on anything else (a big number, a card title);
  `font-sans` takes it off (an `h3` that's a small label).
- Sizes from the previews: home hero `h1` 64px (`text-5xl md:text-[4rem] leading-[1.05]
  tracking-[-0.02em]`), food `h1` 52px with a Fraunces 400 subtitle at 24px, card titles
  22-24px, section subtitles Fraunces 400 22px in `text-heading-soft`, body 16px/1.55,
  secondary 15px, captions 13-14px. Eyebrows: `text-[13px] font-bold uppercase
  tracking-[0.12em] text-eyebrow`.
- Numbers in tables and meters: `tabular-nums`.
- Weights: Nunito 400 / 600 / 700 (`font-normal`, `font-semibold`, `font-bold`), Fraunces 600
  and 400. Nothing heavier.

### Shape and depth

| | Class |
|---|---|
| Buttons, chips, nav, badges | `rounded-full` |
| Inputs, selects | `rounded-md` (12px), 44px tall |
| Cards | `rounded-xl` (20px); big feature cards `rounded-2xl` (22px) |
| Small inner pieces | `rounded-lg` (16px), `rounded-sm` (8px) |
| Card shadow | `shadow-card`; menus and dialogs `shadow-lg` |

No gradient washes, no emoji.

### Touch targets and focus

- **Every control is at least 44x44px** to tap. When the look should stay smaller (a 36px
  `sm` button, a 20px breadcrumb link, a 28px lock button), keep the look and add an
  invisible hit area: `relative after:absolute after:-inset-y-3` (or `before:` when
  `after:` is taken). The shared components already do this (`Button` `sm`/`icon-sm`,
  `Tabs`, `ToggleGroup`, `Switch`, `Chip`, `Breadcrumb`); leave 4px between neighbours so
  hit areas don't overlap. Links inside a sentence are exempt. For a checkbox or radio,
  make the whole label row the target (`min-h-11 py-2.5`).
- **Focus** is a solid 2px ring in `ring` (the primary green) with a 2px gap:
  `focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2
  focus-visible:ring-offset-background`. That's at least 3:1 against every surface in both
  themes; never use a translucent ring (`ring-ring/40` measured 2.1:1). Bordered controls
  turn their border `ring` and add `ring-1` (2.5px in all). Inside a scroller
  (`overflow: auto`, which clips an outside ring), use `focus-visible:ring-inset`.

### Layers: why a utility always wins

`globals.css` declares `@layer theme, base, components, utilities`: the shell's few
classes sit in `components`, so any Tailwind utility beats them, whatever the specificity.
CSS modules are unlayered, so they'd beat everything, utilities included; there are none
left outside `components/decor`, and new code doesn't add any.

The hand-written classes from before the redesign are gone (December 2026: every page is
on Tailwind). Don't bring back global classes for a page; compose utilities, or ask for a
component.

Base styles that differ from plain Tailwind (rely on them): bare `<ul>`/`<ol>` (no
`class`) keep their bullets; links without a `class` are green and underlined; inline
`<svg>` stays inline (Tailwind would make it a block); `h1`-`h4` have sizes and Fraunces.

## Page widths: PageContainer

```tsx
import PageContainer from '@/components/shell/PageContainer';

<PageContainer width="reading" className="flex flex-col gap-14 pt-16 pb-16 md:pt-24">...</PageContainer>
```

| `width` | Max | For |
|---|---|---|
| `reading` (default) | 760px | home, a food, a nutrient, category lists, legal, methodology, account, sign-in, pricing |
| `default` | 1120px | the header's width; grids that need room (all categories, all nutrients) |
| `wide` | 1280px | the day planner and the week planner |

It renders `<main>` (pass `as="div"` or `"section"` for an inner column) with 16px gutters
on phones and 24px from 768px. The same widths are utilities: `page-reading`,
`page-default`, `page-wide`. Vertical rhythm is the page's: about `pt-14 md:pt-24` for a
hero page, `pt-10 md:pt-14` for the rest, `pb-16`; sections `gap-7` to `gap-14`. The
footer adds its own top margin.

Each page renders exactly one `<main>` and one `<h1>`: after a page change, focus moves to
the `<h1>` (NavigationEffects).

## Components

Import from `@/components/ui/<name>`. They're shadcn/ui's (Radix underneath), restyled.
Each file's top comment says when to use it.

| Component | Notes |
|---|---|
| `Breadcrumb` | The trail above a title; see "Patterns". |
| `Button`, `buttonVariants` | Variants `default` (solid green), `outline` (green outline on card, as "Sign in" / "9 types"), `soft`, `secondary` (neutral), `ghost`, `link`, `destructive`. Sizes `default` (44px), `lg` (56px, hero search), `sm` (looks 36px, a 44px target), `icon` (44), `icon-sm` (looks 36px, a 44px target), `icon-lg` (56). An icon-only button needs `aria-label`. |
| Links as buttons | `<Button asChild variant="outline"><IntentLink href="/plan">Plan a day</IntentLink></Button>`, or `className={buttonVariants({ variant: 'outline' })}` on an `IntentLink`. Never import `next/link` (lib/link-intent.test.ts fails the build). |
| `Card` + `CardHeader`/`CardTitle`/`CardDescription`/`CardContent`/`CardFooter`/`CardAction` | `variant="soft"` for the quiet surface-2 panel. Parts pad 24px sides; or `className="p-6"` and no parts. `asChild` puts the card's look on its one child (`<Card asChild><section aria-labelledby=...>`), instead of `cardVariants()` on a raw element. `CardTitle` is a `div`: put an `h2` inside it (or use `<h2 className="text-2xl">`) when it's a heading. |
| `Badge` | A label chip that does nothing: `default` (soft green, "USDA Foundation"), `secondary` (neutral, a category), `outline`, `solid`, `success`, `warning`, `destructive`. |
| `Chip` | A chip you press: filters, suggestions, recent searches, links to categories (`asChild` + `IntentLink`). Toggle chips set `aria-pressed`. 40px with a 48px hit area. |
| `Input`, `Textarea`, `Label` | Always label (`<Label htmlFor>`), or `aria-label` / `sr-only` label when the label is visible some other way. The big search box: `<Input className="h-14 rounded-full px-5 text-lg" />` next to `<Button size="lg">`. |
| `NumberInput` | A labelled number field that keeps half-typed text ("1.") and reports `undefined` when empty: `label`, `hideLabel`, `unit`, `min`, `step`, `placeholder`. It's the theme's `Input`; `className` goes on the input (usually a width, `w-[92px]`). |
| `NativeSelect` + `NativeSelectOption` | The browser's `<select>`, themed. Works server-side and without JS: prefer it for plain option lists (type, serving). |
| `Select` (Radix) | When options need custom rendering. Client-only behaviour. |
| `Checkbox`, `RadioGroup` + `RadioGroupItem`, `Switch` | 20px controls with a larger invisible hit area; pair each with a `Label`. |
| `ToggleGroup` + `ToggleGroupItem` | Default look is a segmented control (a soft track, the chosen option raised); `variant="outline"` for separate outlined pills. Replaces the old `.segmented`. |
| `Tabs` | Pill tabs; `TabsList variant="line"` for underline tabs. |
| `Table` + parts | Data tables; header is 13px bold tertiary, rows have 1px borders. Wrapped in a horizontal scroller already. |
| `Meter`, `MeterRow` | Bars for % DV / goal progress. `MeterRow name amount percent value` is the food page's nutrient row. Tones `default`, `met`, `low`, `high`, `uncertain` (warning stripes: might be over, not known), `neutral` (a quieter bar). `marker={pct}` draws a tick (a goal's minimum on a range). By default the bar is `aria-hidden` and the numbers must be in text; pass `label` (with `now`, `min`, `max`, `valueText`) to make it a `role="meter"` instead. |
| `Spinner` | `<Spinner />` beside "Planning…" (hidden from screen readers; the words say it); `label="Loading…"` when it stands alone. 16px, current colour; `className="size-6 text-primary"`. |
| `Progress` | Radix progress bar (has a role and value); give it `aria-label`. |
| `Alert` + `AlertTitle`/`AlertDescription` | Callouts: `default` (neutral), `info` (soft green), `success`, `warning`, `destructive`. No role by default: add `role="alert"` for an error that appears after an action, `role="status"` for a quiet update. |
| `Accordion` | Disclosures ("Details and sources"). |
| `Dialog`, `Sheet` | Modals; `Sheet side="bottom"` is a phone-friendly panel. Always give a `DialogTitle` / `SheetTitle`. |
| `DropdownMenu`, `Popover`, `Tooltip` | Pass `modal={false}` to a `DropdownMenu` that shouldn't lock the page's scroll. Each `Tooltip` brings its own provider. A tooltip is never the only place information lives (touch can't hover). |
| `Separator`, `Skeleton`, `ScrollArea` | As shadcn. |
| `EmptyState` | Empty lists: icon, title, description, action; `headingLevel` keeps the outline right. |
| `UpgradeCard` | The Plus offer where a Plus feature would be; presentational, with an `action` slot for the Plus buttons (`ManageSubscriptionButton`, a Get Plus button). `variant="compact"` is the small dashed panel that sits inside another card (no eyebrow; its title is a bold line, not a heading, unless `headingLevel`; `icon` before it). |
| `Icon` | The site's own small icon set. `lucide-react` icons are also available. Icons next to text are `aria-hidden` (both are by default). |

Need a variant that isn't here? Don't fork the component in your page: compose it
(`className`, wrappers) and ask for the variant (see "Rules").

## Decor

```tsx
import { PageDecor, FOOD_MOLECULES, moleculesFor } from '@/components/decor';

<PageContainer>
    <PageDecor vine="right" molecules={moleculesFor(['vitamin_d_ug', 'folate_ug'], 4, FOOD_MOLECULES)} />
    ...
```

- The **top vine** is on every page already (the layout renders `TopVine`, behind the
  header). Don't add it. It's drawn at a fixed scale (copies side by side on wide
  screens), and over the content column it fades out by 126px down the page, so nothing
  in the first content line (a breadcrumb at 133px) sits on it; beside the column it hangs
  lower. Start a page's first line at least `pt-14` below the header on desktop
  (`pt-10` on phones) to stay clear of it.
- **`PageDecor`** adds the side vine and the molecule column. Once per page, as a direct
  child of the page's root, and **nothing between it and `#main` may be positioned**
  (no `relative` on your `<main>`): it's placed against the content area, `#main`, which
  runs from under the header to above the footer. It stops there: the vine fades out
  above the footer, and a molecule that wouldn't fit whole is left out, so a short page
  (sign-in, a 404) shows fewer.
- Props: `vine` `'left'` (home, the default) or `'right'` (food pages; mirrors the page, and
  anchors the top vine right too); `molecules`, top to bottom (default the home page's four);
  `content` `'reading'` (760px column, the default), `'default'` (1120px) or `'wide'`
  (1280px, the planners); `top` in px below the top of `#main` (default 184, which puts
  the vine 260px from the top of the page, as in the previews).
- The molecules, their captions and the nutrients they stand for are one list in
  `components/decor/molecules.ts`: `vitamin-d3`, `vitamin-c`, `folate`, `vitamin-b6`,
  `vitamin-b2`, `vitamin-a`, `vitamin-b3`. `HOME_MOLECULES` and `FOOD_MOLECULES` are the
  previews' columns; `moleculesFor(nutrientKeys, count, fallback)` puts the relevant ones
  first (vitamin D on fish, folate on greens), using nutrition.db column names.
- It shows only where the margin can hold it without touching text: from 1100px wide
  beside a 760px column, 1480px beside a 1120px one, 1840px beside the planners' 1280px
  (VINE_THEME.md's floor is 960px). Pass the `content` that matches your column; don't
  wrap it in your own breakpoint.
- It's `aria-hidden`, ignores the pointer, lazy-loads, drops out in print, and is lighter
  in dark mode with the drawings inverted. Opacity comes from `--decor-*` tokens.

## Patterns

**Hero (home, previews).** Centred column, `gap-[18px]`: eyebrow, `h1`, a 18px
`text-muted-foreground` lede (`max-w-[35rem]`), then the search form
(`<form role="search">`, pill `Input` + `Button size="lg"`).

**Card.** `<Card>` for the main data (white, shadow); `<Card variant="soft">` for
supporting panels ("Where this data comes from"). A card that's a link:
`<IntentLink className="rounded-xl border bg-surface-2 p-[22px] no-underline hover:border-primary/40">`
(the home page's three links), with a Fraunces 20px title and a 15px muted line.

**Result row (search result card).** A `Card` with `px-6 py-[22px]` and a flex row: name
(Fraunces 22px 600) and detail (`text-subtle-foreground`), a row of `Badge`s, a line of key
nutrients with bold amounts; on the right the calories (Fraunces 30px) over
"per 3 oz" (13px subtle) and an `outline` button.

**Chip rows.** `flex flex-wrap gap-2`; `Badge` for labels, `Chip` for actions.

**Meter list.** In a card: `<div className="flex flex-col gap-3.5">` of `MeterRow`s, then a
13px `text-subtle-foreground` footnote for † marks.

**Data table.** `Table`; right-align numbers with `text-right tabular-nums`; group rows
as a `TableRow` with a bold `TableHead colSpan`; keep the 100 g column hideable on phones
(`hidden sm:table-cell`).

**Form field.** `<div className="flex flex-col gap-1.5"><Label htmlFor="x">Serving</Label><NativeSelect id="x" /></div>`;
a row of fields is `flex flex-wrap items-end gap-3.5`. Errors: `aria-invalid` on the
control and a `text-sm text-danger` message tied with `aria-describedby`.

**Empty state.** `<EmptyState>` inside the card or list it replaces.

**Upgrade card.** `<UpgradeCard>` where the feature would be; keep `PlusGate`'s logic. A
`PlusGate` without `compact` stands in for a whole page (`/plan/week`): locked, it renders
the page's `<main>` (reading column, side decor) with the card's title as the `<h1>`.
Inside a panel use `compact`, or `UpgradeCard variant="compact"` for a custom gate.

**Breadcrumb.** `<Breadcrumb items={[{ label: 'Foods', href: '/' }, { label: name }]} />`
from `components/ui/breadcrumb.tsx`, on every page that has one: "/" between entries,
links as 44px targets, the last entry is the page (`aria-current="page"`). Root label
"Foods" for the food, category, nutrient and methodology pages; "Home" for the policies.

**Loading.** In-page: `Skeleton` shaped like the content. Page changes: the shell's
skeletons (below).

## The shell (already done; don't redo it in pages)

- **Header** (`SiteHeader`): logo mark, `NAV_ITEMS` from `lib/nav.ts` as pills (active:
  `primary-soft`), Sign in / account menu, theme switch. Sticky; clear over the vine at the
  top, page-coloured once scrolled. Phones: the nav is a second full-width row of pills.
  Its height is `--header-height` (77px; 117px on phones, where the nav is a second row),
  used for `scroll-padding-top`; sticky things in pages go at
  `top-[calc(var(--header-height)+12px)]`. If the header changes height, change the
  variable with it.
- **Footer** (`SiteFooter`): data credit, disclaimer, legal links. Pages add nothing below
  their `<main>`.
- **Page changes**: `RouteTransition` cross-fades pages; `NavigationEffects` shows a
  skeleton from `PageSkeletons.tsx` when a page is slow (kinds `home`, `food`,
  `food-list`, `link-index`, `account`, `sign-in`; chosen in `lib/navigation-ux.ts`). Pages
  built ahead of time (the planners, `/recipes`, methodology, the policies) have none: they
  arrive in one quick trip. If a page's layout changes, ask for its skeleton to be
  updated; say which kind and what changed.
- **Theme on error documents**: some 404s (a `notFound()` in a dynamic page, like
  `/food/999999999`) arrive as Next's bare error document, drawn entirely in the browser,
  where the layout's inline theme script never runs. `ThemeSync` puts `data-theme` back.
- **Toasts**: `notify()` (`hooks/useToasts.ts`) and the shell's `Toaster`. A toast belongs
  to the page it was shown on: changing page dismisses it (so "Added Cod · Open plan"
  doesn't follow you to /plan).
- **Focus rings**: the base style draws a 2px green outline on `:focus-visible`; the
  components draw the solid ring above ("Touch targets and focus"). Don't remove either
  (`outline-none` only with a visible replacement).
- **Bars fixed to the bottom of the screen**: give one the class `bottom-bar` (always shown;
  the planner's `action-bar` counts too) or `bottom-bar-narrow` (shown only below 960px,
  like the recipe editor's calorie bar), and the footer makes room for it. Still leave
  room at the end of your own content (`pb-28` or so) so the bar never covers it.
- **Class names the shell styles, keep them where they are**: `.site-header`,
  `.site-footer` (the week planner's print styles hide them), `.action-bar`,
  `.bottom-bar`, `.bottom-bar-narrow`, `.search-results[aria-busy]`, `.step-panel`,
  `.planner-welcome-slot` / `.planner-pending` with `:root[data-planner]`. They live in the
  shell block of `globals.css`.

## Rules for page work

Four agents restyle pages in parallel. Each owns the paths below and edits nothing else.

| Agent | Owns |
|---|---|
| **Foods**: home, search, food, category, nutrient pages | `app/page.tsx`, `app/food/**` (including `app/food/[id]/not-found.tsx`), `app/nutrients/**`, `components/explore/**`, `components/food/**`, `components/foods/FoodRow.tsx`, `components/foods/FoodGroupRow.tsx`, `components/foods/TypePicker.tsx`, `components/ComparisonView.tsx`, `components/NutritionLabel.tsx`, `components/contaminants/**`, `hooks/useFoodSearch.ts`, `hooks/useTopFoods.ts` |
| **Planner**: the day planner and the week planner | `app/plan/**`, `components/plan/**`, `components/week/**`, `components/goals/**`, `components/planner/**`, `components/foods/FoodFinder.tsx`, `components/foods/YourFoods.tsx`, `components/NutrientBreakdown.tsx`, `components/shell/Shell.tsx` (the planner's welcome, stepper and action bar, despite its folder), `hooks/usePlan.ts`, `hooks/usePlannerState.ts`, `hooks/useStep.ts` |
| **Recipes** | `app/recipes/**`, `components/recipes/**`, `components/billing/PhotoPlusGate.tsx` |
| **Account and the rest**: account, Plus, sign-in, legal, methodology, error pages | `app/account/**`, `app/pricing/**`, `app/plus/**`, `app/privacy/**`, `app/terms/**`, `app/health-data-privacy/**`, `app/methodology/**`, `app/error.tsx`, `app/not-found.tsx`, `components/account/**` except `AccountMenu.tsx` and `SignedInMenu.tsx`, `components/billing/**` except `PhotoPlusGate.tsx`, `components/legal/**` |

A component another agent's page also renders (`TypePicker` in the planner, `ComparisonView`
in the planner, `NutritionLabel` in recipes, `PlusGate` in the planners, `FoodLink`
everywhere) belongs to its owner above: the others use it as it is and ask its owner.
Keep such a component's props and behaviour the same; change only how it looks.

**Nobody but the foundation edits** (ask instead):

- `app/globals.css` (tokens, base and shell classes), `postcss.config.mjs`,
  `components.json`, `lib/utils.ts`, `package.json` / `package-lock.json` (no new
  dependencies, and no `npx shadcn add`: ask for the component)
- `components/ui/**` (all of it, including `IntentLink`, `Icon`, `NumberInput`, `Toaster`)
- `components/decor/**`, `public/decor/**`
- `app/layout.tsx`, `components/shell/SiteHeader.tsx`, `SiteFooter.tsx`, `PageContainer.tsx`,
  `PageSkeletons.tsx`, `NavigationEffects.tsx`, `RouteTransition.tsx`, `ThemeSync.tsx`,
  `components/ThemeToggle.tsx`, `components/account/AccountMenu.tsx`,
  `components/account/SignedInMenu.tsx`, `lib/nav.ts`
- `app/design/page.tsx`, `lib/design.test.ts`, `lib/security/**`, this file and
  `VINE_THEME.md`

**How to ask.** List what you need in your final report: the file, what's missing, and how
you worked around it meanwhile (a `className` on the shared component, a wrapper in your
own file). Never copy a shared component into your folder to change it.

**Before you hand over.**

1. Build with Tailwind and `components/ui`; no new `*.module.css` and no global classes.
2. Keep every test passing. Tests that read source (`lib/legal.test.ts`,
   `lib/methodology.test.ts`, `lib/billing/gate-wiring.test.ts`, `lib/link-intent.test.ts`,
   `lib/security/raw-html.test.ts`) check wiring, not classes; if one asserts markup that
   legitimately changed, update the assertion, keep its intent, and say so in the report.
3. Check: `npm run check`; `node scripts/smoke.mjs http://127.0.0.1:<port>` against
   `PORT=<port> node scripts/standalone.mjs` after a build; your pages at 390px and
   1280px (and 1920px if they have side decor), light and dark: no console errors, no CSP
   violations, no sideways scroll, everything reachable by keyboard.

## The old classes

Gone. The `@layer legacy` block, its CSS variable aliases (`--bg-card`, `--text-secondary`,
`--space-*`, ...) and the `container` / `ring` compatibility were deleted in December
2026, once every page had moved to Tailwind; `lib/design.test.ts` keeps them out.
`node scripts/legacy-classes.mjs` still exists for the next migration: it reads class
lists only (`className="..."`, the strings in a `className={...}` expression or a
`cn()` / `clsx()` / `cva()` call), so `variant="secondary"` or `scope="row"` don't count.
