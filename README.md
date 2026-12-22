# MenuHack AI

Snap a restaurant dish photo to reverse-engineer it into a home copycat recipe — ingredients, sauce, spice and technique with pantry swaps — or snap a menu to decode unfamiliar dishes, heat levels and allergens before you order.

**Live:** https://jctansg.github.io/menuhack-ai/

## Features
- Two modes: **A dish** (photo → breakdown → copycat recipe) and **A menu** (photo → decoded dishes with heat levels and diet/allergen flags → diet check)
- Dish mode: restaurant-true / weeknight / lighter / vegetarian goal chips, servings stepper, pantry-gap swaps
- Menu mode: 11 diet flags (V, VE, GF, DF, N, SH, E, SO, H, K, ?) rendered as badges, plus a free-text needs field and a follow-up diet check
- Ask tab: follow-up questions about the dish or menu, with suggested question chips
- Streaming markdown rendering with a lightweight in-house parser
- Photo input via camera (`capture`) or file picker; images are downscaled to JPEG in-browser before upload
- BYOK settings panel: endpoint URL, API key, model picker, temperature, vision toggle, connection test
- Dark/light theme, installable PWA; twelve UI languages

## Languages
English, 中文, हिन्दी, Español, Français, Bahasa Indonesia, Português, Русский, العربية, 日本語, 한국어, Tiếng Việt — pick a language in the topbar.

## How it works
- Runs entirely in the browser; no backend of its own
- Bring your own key: point it at any OpenAI-compatible `/chat/completions` endpoint (OpenAI, OpenRouter, Groq, LM Studio, Ollama, vLLM…) — the API key stays in localStorage (`menuhack-ai.v1`, the same key the original single-file app used) and requests go straight from your browser to your endpoint
- The photo is sent as an `image_url` part only when the vision toggle is on and a vision-capable model is configured


## Requirements
- Node.js `>=22.23.4`
- npm

## Commands
Run these from the project root:

```sh
npm install
npm run dev       # local dev server at localhost:4321/menuhack-ai/
npm run build     # production build into dist/
npm run preview   # preview dist/ locally
npm run astro ... # run Astro CLI commands
```

The deployable site is the `dist/` directory. It is deployed at `https://jctansg.github.io/menuhack-ai/`, so `astro.config.mjs` sets `site` and `base`.

## Languages
English lives at `/`; the other 11 languages get their own routes (`/zh/`, `/hi/`, `/es/`, `/fr/`, `/id/`, `/pt/`, `/ru/`, `/ar/`, `/ja/`, `/ko/`, `/vi/`). `vn` is the internal code; it maps to the ISO `vi` prefix. Pick a language in the topbar to switch.

## AI configuration (BYOK)
- OpenAI-compatible chat-completions endpoint; enter base URL, API key and model in AI settings
- Key stays in this browser's localStorage (`menuhack-ai`); requests go only to your endpoint
- The full story lives locally — each new page is generated from your recent choices, keeping established details consistent

## Project structure
```text
src/
├── pageComponents/   MenuHack AI page body
├── layouts/          Base HTML document and head metadata
├── lib/              i18n dictionaries, locale helpers, SEO, sitemap
├── pages/            Routes (/ and /[locale]/), 404 and sitemap.xml endpoint
├── scripts/          Vanilla client entrypoint (app.js)
└── styles/           Global CSS
public/
├── icon.svg
├── og-image.png
├── manifest.webmanifest
└── sw.js             Service worker (PWA offline cache)
```

## Updating content
- Site identity and canonical URL: `SITE` in `src/content.js`
- Languages and URL prefixes: `src/lib/locales.js`
- Translations: `STR` in `src/lib/i18n.js`
- Page copy and markup: `src/pageComponents/Menuhack.astro`
- AI prompt and app logic: `src/scripts/app.js`

## Deployment
1. Run `npm run build`.
2. Upload the contents of `dist/` to the static host.
3. Confirm `SITE.url` in `src/content.js` and `base` in `astro.config.mjs` match the final public URL.

## License
MIT
