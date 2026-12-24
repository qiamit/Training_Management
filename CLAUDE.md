# Project rules

## Help and guidance text

Explanatory text (what a section does, how to use it, notes, tips) is never
shown as a visible paragraph under a heading. Put it behind a "?" next to the
heading, label or button it explains, using `InfoHint` from
`src/components/info-hint.tsx`:

```tsx
<div className="flex items-center gap-2">
  <h2>Live Upcoming & Active Trainings</h2>
  <InfoHint label="About live trainings">Synced directly with QICTPL's live training schedule.</InfoHint>
</div>
```

The text appears as a small tooltip on hover or keyboard focus (and on tap on
mobile). Never a modal or popup window. Keep visible text to headings, labels,
values, data and short action buttons.

Not help text, so keep visible: error, success and warning messages; empty
states ("No trainings yet"); legal or payment details the user must read
(bank details, amounts, GST lines); and the main lead sentence of a public
website page hero.

## Capitalization

Headings, page titles, tab names, button labels, card titles and table column
headers use Title Case: "Upcoming Trainings & Core Curriculum", "Live
Calendar", "Core Curriculum". Small words (a, an, the, and, or, of, for, to,
in, on, at, by, with, via, vs) stay lowercase unless first. Standards and
acronyms keep their form (ISO/IEC 17025, NABL, GST, UTR, QICTPL). Body
sentences and tooltip text stay in normal sentence case.
