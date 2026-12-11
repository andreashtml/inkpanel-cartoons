# InkPanel — Illustrated Cartoons & Chapters Website

A fast, zero-build static web app for reading, uploading, and publishing illustrated PDF cartoons and multi-chapter graphic novels. Built for instant free hosting on **Netlify** via **GitHub**.

## Features

- **Read-Only Public Gallery**: Visitors only see your published cartoons, chapters, and fullscreen reader — zero upload buttons or clutter.
- **Pre-loaded Cartoon**: Includes *How an Apprentice Outsmarts Cloud Traps* (Chapter 1 — 6 HD widescreen spreads + downloadable original PDF).
- **Protected Creator Mode (`#admin` or `Ctrl + Shift + U`)**:
  - Verified directly against GitHub using a Fine-Grained Personal Access Token (`Contents: Read & Write` scoped only to `andreashtml/inkpanel-cartoons`) — no passwords are ever stored in the website code.
  - Drag and drop any `.pdf` (or set of PNG/JPG/WebP pages) to start a **New Cartoon Series** or **Add a Chapter** to any existing series.
  - Click **Publish Drafts to GitHub** to automatically optimize PDF pages into crisp web JPEGs and commit them + `data/catalog.json` in one atomic commit — triggering an automatic Netlify redeploy!
- **Immersive Fullscreen Reader**:
  - **Page Flip (Spread)** and **Vertical Scroll** modes.
  - Zoom (`Fit`, `75%`–`250%`), dark/paper backdrop toggle, visual thumbnail strip, fullscreen mode (`F`), keyboard arrows (`←`/`→`), touch swipe, and automatic reading progress memory.

## Deploy to Netlify

1. Go to [Netlify](https://app.netlify.com/) and click **Add new site → Import an existing project**.
2. Choose **GitHub** and select this repository.
3. Leave the build command blank and publish directory as `.` (already configured in `netlify.toml`).
4. Click **Deploy site** — your cartoon website goes live in seconds!

## Project Structure

```
├── index.html          # Main app shell
├── styles.css          # Tactile editorial comic & reader styles
├── netlify.toml        # Netlify deployment & cache headers
├── data/
│   └── catalog.json    # Published cartoons & chapters catalog
├── comics/             # Optimized cartoon covers & chapter pages
└── js/
    ├── db.js           # IndexedDB local storage for uploads
    ├── pdf-engine.js   # PDF.js renderer & cover/JPEG optimizer
    ├── github-publish.js # Atomic GitHub publisher for Netlify auto-deploy
    └── app.js          # UI, reader, and upload studio controller
```
