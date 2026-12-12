# Plan: HTML Skeleton for "AI Study App"

## 1. Goal

Generate a clean, semantic **HTML5 skeleton** for the AI Study App, based on the provided wireframe image. The skeleton contains only structure (containers and elements) with professional `id` and `class` names, so styling and scripting can be added later.

## 2. Constraints

- Use **HTML5 only** for the structure. Do not write any CSS or JavaScript.
- **No inline styles** (`style=""`) and **no inline event handlers** (`onclick=""`, etc.).
- **No external libraries, frameworks, CDNs, fonts, or icon sets.**
- Link two **empty placeholder files** for later work: `styles.css` and `script.js`.
- Do not add content, sections, or features that are not in the wireframe (no footer, nav menu, extra pages, or sample data).

## 3. Deliverables

Create these three files in the project root:

| File          | Contents                                  |
| ------------- | ----------------------------------------- |
| `index.html`  | The full HTML skeleton described below    |
| `styles.css`  | Empty (a single comment line is allowed)  |
| `script.js`   | Empty (a single comment line is allowed)  |

## 4. Wireframe Breakdown

The page has four stacked containers, top to bottom:

1. **Header**: app title "AI STUDY APP" on the left, a "Sign In / Out" button on the right.
2. **Question section**: label "question section", a text input area with placeholder "enter your question...", and an "ask AI" button.
3. **Response section**: label "response section", an output area showing "AI response appears here", and a "Save" button.
4. **Note history**: heading "Note History", a "Load" button on the right of the heading, and a list area showing "saved question and answers".

## 5. Document Setup

- `<!DOCTYPE html>` and `<html lang="en">`
- In `<head>`:
  - `<meta charset="UTF-8">`
  - `<meta name="viewport" content="width=device-width, initial-scale=1.0">`
  - `<title>AI Study App</title>`
  - `<link rel="stylesheet" href="styles.css">`
  - `<script src="script.js" defer></script>`
- Body structure: `<body>` containing `<header>` and `<main>`. Do not add a footer.

## 6. Required Structure and Names

Naming rules:
- **Simple kebab-case** for all `id` and `class` values (for example `note-history-list`). Do not use BEM (`__` or `--`).
- Every major element gets a unique `id` (for scripting) **and** a matching descriptive `class` (for styling).
- `id` values must be unique across the page.

### 6.1 Header

```
header#app-header.app-header
├── h1#app-title.app-title            → "AI Study App"
└── button#auth-toggle-button.auth-toggle-button   → "Sign In / Out"
```

- The button uses `type="button"`.
- It is a **single toggle button**, as in the wireframe. The label is placeholder text that scripting will swap later.

### 6.2 Main

Wrap the three sections in `main#app-main.app-main`.

### 6.3 Question Section

```
section#question-section.question-section   (aria-labelledby="question-section-title")
├── h2#question-section-title.section-title → "Question Section"
└── form#question-form.question-form
    ├── label#question-input-label.question-input-label   (for="question-input", visually the label text "Your question")
    ├── textarea#question-input.question-input
    │     name="question", rows="3", placeholder="Enter your question..."
    └── button#ask-ai-button.ask-ai-button  → "Ask AI"   (type="submit")
```

### 6.4 Response Section

```
section#response-section.response-section   (aria-labelledby="response-section-title")
├── h2#response-section-title.section-title → "Response Section"
├── div#response-output.response-output     (aria-live="polite")
│   └── p#response-placeholder.response-placeholder → "AI response appears here"
└── button#save-note-button.save-note-button → "Save"   (type="button")
```

### 6.5 Note History

```
section#note-history-section.note-history-section   (aria-labelledby="note-history-title")
├── div#note-history-header.note-history-header
│   ├── h2#note-history-title.section-title → "Note History"
│   └── button#load-notes-button.load-notes-button → "Load"   (type="button")
└── div#note-history-list.note-history-list
    └── p#note-history-placeholder.note-history-placeholder → "Saved questions and answers"
```

Note: the wireframe misspells "answers" as "asnwers". Use the correct spelling, "answers".

## 7. Quality Rules

- **Semantics**: use `header`, `main`, `section`, `form`, `h1`/`h2`, `label`, `textarea`, and `button` elements. Use `div` only for the wrappers listed above.
- **Headings**: exactly one `h1`; each section has one `h2`; no skipped levels.
- **Accessibility**:
  - Each section links to its heading with `aria-labelledby`.
  - The textarea has a matching `<label for="...">`.
  - `#response-output` has `aria-live="polite"` so later AI answers are announced.
  - All non-submit buttons set `type="button"` to avoid accidental form submission.
- **Formatting**: 2-space indentation, lowercase tags and attributes, double-quoted attribute values, and short HTML comments (e.g. `<!-- Question Section -->`) marking each major block.
- **Text**: use the wording given in section 6 and fix the "asnwers" typo.

## 8. Steps for the Agent

1. Read the wireframe image and confirm the four containers in section 4.
2. Create `index.html` with the document setup from section 5.
3. Add the header (6.1), then `main` (6.2), then each section in the order 6.3, 6.4, 6.5.
4. Create empty `styles.css` and `script.js`.
5. Validate against the checklist below and fix any issue before finishing.

## 9. Acceptance Checklist

- [ ] Valid HTML5 with doctype, `lang`, charset, viewport, and title
- [ ] All wireframe elements are present: title, auth button, question input, Ask AI button, response area, Save button, note history heading, Load button, saved-notes area
- [ ] Elements appear in wireframe order, top to bottom
- [ ] Every `id` is unique, and every `id`/`class` is kebab-case
- [ ] No `style` attributes, inline handlers, CSS, or JS written in the HTML
- [ ] No external libraries, CDNs, or frameworks
- [ ] `styles.css` and `script.js` exist, are empty, and are linked correctly
- [ ] One `h1`, `h2` per section, labels and `aria-*` attributes set as specified
- [ ] No elements added beyond the wireframe