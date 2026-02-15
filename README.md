# Briefeditor

A self-hosted, containerized WYSIWYG-like editor for LaTeX letters. Designed for family members without LaTeX knowledge — just fill in the fields and get a professionally typeset PDF.

![Briefeditor](screenshot.png)

## Features

- Visual letter editor mirroring the structure of a German formal letter (DIN 5008 via KOMA-Script `scrlttr2`)
- Formatting toolbar (bold, italic, underline, small capitals, bullet list) that inserts LaTeX commands
- Live PDF preview and download
- Save and manage multiple letters
- Elegant dark UI with serif typography on white paper

## Tech Stack

- **Backend**: Ruby + Sinatra
- **Frontend**: Vanilla HTML/CSS/JS
- **PDF compilation**: `pdflatex` (TeX Live) inside the container
- **Persistence**: JSON files on disk
- **Container**: Docker (Ruby 3.3 + TeX Live)

## Getting Started

```bash
docker compose up --build
```

Open [http://localhost:4567](http://localhost:4567).

## Project Structure

```
├── app.rb                  # Sinatra application (routes, PDF compilation)
├── Gemfile                 # Ruby dependencies
├── config.ru               # Rack config
├── Dockerfile              # Ruby + TeX Live image
├── docker-compose.yml      # Service definition with volume mounts
├── template.tex            # LaTeX letter template (KOMA-Script scrlttr2)
├── public/
│   ├── style.css           # Dark-themed stylesheet
│   └── editor.js           # Frontend logic + formatting toolbar
├── views/
│   ├── layout.erb          # HTML shell
│   ├── editor.erb          # Letter editor view
│   └── letters.erb         # Saved letters list
└── data/                   # Persisted letters (JSON), mounted volume
```

## How It Works

1. Fill in sender, recipient, subject, salutation, body, and closing
2. Use the toolbar in the header bar to format text (inserts LaTeX snippets)
3. Click **Vorschau** to compile and preview the PDF inline
4. Click **Herunterladen** to download the PDF
5. Click **Speichern** to save the letter for later editing

## Template

The app uses `template.tex` (KOMA-Script `scrlttr2` class) as the compilation base. Field values are injected into the template placeholders before running `pdflatex`. The template can be modified without rebuilding the container (it's mounted as a volume).
