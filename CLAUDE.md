# CLAUDE.md — Project Context

## Overview

Briefeditor is a self-hosted LaTeX letter editor. Users fill in form fields in a browser UI, and the app injects those values into `template.tex` to compile a PDF via `pdflatex`.

## Architecture

- **Backend**: Ruby + Sinatra (`app.rb`), runs on port 4567
- **Frontend**: Vanilla HTML/CSS/JS, no framework. Views use ERB templates.
- **PDF**: `pdflatex` runs twice per compilation (for references). Temp directories are used and cleaned up automatically.
- **Persistence**: Letters stored as JSON files in `data/` directory. Each letter gets a UUID filename.
- **Container**: `ruby:3.3-slim` base with TeX Live packages. `docker-compose.yml` mounts `./data` and `./template.tex`.

## Key Design Decisions

### Template Injection
The template uses explicit `%%PLACEHOLDER%%` markers (e.g. `%%FROMNAME%%`, `%%BODY%%`, `%%CLOSING%%`). The `build_tex` method does a simple `gsub` for each placeholder. This is independent of LaTeX syntax — the template can be freely restructured as long as the `%%...%%` markers are present.

### No LaTeX Escaping on User Input
User input for the letter body is passed through to LaTeX as-is. This is intentional — the formatting toolbar inserts raw LaTeX commands (`\textbf{}`, `\textit{}`, etc.) that must survive to compilation. Users are family members, not adversarial.

### Multiline Fields
Address fields (sender, recipient) convert newlines to `\\\\` (LaTeX line breaks) via `prepare_multiline`. The body textarea preserves newlines as-is for LaTeX paragraph handling.

### Author Profiles
Author profiles (sender presets) are stored in `data/authors.json` as an array. Each author has an `id` plus the sender fields (`fromname`, `fromaddress`, `fromphone`, `fromemail`). The editor has a dropdown to select an author and pre-fill the sender block. Authors can be saved/updated/deleted from the editor UI. CRUD routes: `GET/POST /authors`, `PUT/DELETE /authors/:id`.

## UI Design

- **Aesthetic**: Premium, minimal. Deep dark green background (`#1A1F1A`), white paper card, serif body text (EB Garamond), sans-serif labels/UI (Inter).
- **Header**: Near-black with `backdrop-filter: blur(24px)` so the white paper blurs underneath. Contains brand, formatting toolbar, and nav link.
- **Formatting toolbar**: Lives in the header bar, always visible. Tracks the last focused input/textarea and inserts LaTeX snippets into it.
- **Inputs**: Transparent with bottom-border only — mimics writing lines on paper.
- **Letter paper**: Pure white, no border-radius, generous padding, subtle shadow. Meant to look like actual stationery.

## Routes

| Method | Route | Purpose |
|--------|-------|---------|
| GET | `/` | Redirect to `/letters` |
| GET | `/letters` | List saved letters |
| GET | `/letters/new` | New empty editor |
| GET | `/letters/:id` | Load saved letter into editor |
| POST | `/letters` | Save new letter |
| PUT | `/letters/:id` | Update existing letter |
| DELETE | `/letters/:id` | Delete a letter |
| POST | `/letters/:id/compile` | Compile saved letter to PDF |
| POST | `/compile` | Compile unsaved letter (preview) |
| GET | `/authors` | List all author profiles (JSON) |
| POST | `/authors` | Create new author profile |
| PUT | `/authors/:id` | Update author profile |
| DELETE | `/authors/:id` | Delete author profile |

## Letter Fields

`fromname`, `fromaddress`, `fromphone`, `fromemail`, `recipient`, `subject`, `opening`, `body`, `closing`, `enclosures`, `signature`

## File Conventions

- CSS uses custom properties defined in `:root`
- JS is vanilla, no build step. Uses `document.execCommand` for undo-friendly text insertion (deprecated but functional).
- ERB templates are minimal — layout.erb wraps all pages.
- German language throughout the UI (labels, buttons, messages).

## Running

```bash
docker compose up --build
# App available at http://localhost:4567
```

## Git Conventions

- Commit title (first line) must be **50 characters or fewer**
- Use imperative mood ("Add feature" not "Added feature")
- Details go in the commit body, separated by a blank line

## Common Modifications

- **Change colors**: Edit CSS custom properties in `:root` in `public/style.css`
- **Change template**: Edit `template.tex` directly (mounted volume, no rebuild needed)
- **Add fields**: Add to `LETTER_FIELDS` array in `app.rb`, add form element in `editor.erb`, add injection in `build_tex` method
