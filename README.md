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

## Run locally
Any static server from the repo root or this folder:
```bash
python3 -m http.server 8000
# → http://localhost:8000/menuhack-ai/index.html
```

## Structure
```
menuhack-ai/
├── index.html … vn.html   # one page per language
├── style.css              # all styles
├── app.js                 # application logic (ES module)
├── i18n.js                # dictionaries + t()/applyStaticI18n()
├── sw.js                  # service worker (PWA offline cache)
├── manifest.webmanifest   # PWA manifest (+ menuhack-ai.webmanifest duplicate)
└── icon.svg / og-image.png
```

## License
MIT
