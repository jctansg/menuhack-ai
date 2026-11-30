/*
 * MenuHack AI (menuhack-ai) — application logic
 *
 * ES module. Imports { t, applyStaticI18n } from ./i18n.js and translates
 * the static markup on boot. All user-facing strings go through t(); AI
 * prompt scaffolding stays in English, but every system prompt is steered
 * to the UI language via AI_REPLY_LANG.
 *
 * BYOK: OpenAI-compatible endpoint configured in AI settings; API key and
 * config persist in localStorage ('menuhack-ai' — same key as the
 * original single-file app, so existing setups carry over).
 * Deps: Google Fonts only (system font stack actually — no external deps).
 * Everything else is same-origin.
 */
import { t, applyStaticI18n } from './i18n.js';
// Resolve the page's <html lang> to a language name for the reply directive.
const AI_LANG_NAME={en:'English',zh:'Chinese',hi:'Hindi',es:'Spanish',fr:'French',id:'Indonesian',pt:'Portuguese',ru:'Russian',ar:'Arabic',ja:'Japanese',ko:'Korean',vn:'Vietnamese'}[(document.documentElement.lang||'en').slice(0,2).toLowerCase()]||'English';
// Hidden system-prompt line that forces replies into the UI language.
const AI_REPLY_LANG='LANGUAGE: Always write your entire reply in '+AI_LANG_NAME+'.';

applyStaticI18n();

(function(){
'use strict';

/* ------------------------------------------------------------------ *
 * State
 * ------------------------------------------------------------------ */
const LS_KEY = 'menuhack-ai';

// GOALS/DIETS ids are stable; only their labels are user-facing (i18n).
// GOAL_PROMPT stays English — it is prompt scaffolding for the model.
const GOALS = [
  { id:'faithful' },
  { id:'weeknight' },
  { id:'lighter' },
  { id:'veg' }
];
const GOAL_PROMPT = {
  faithful: 'faithful to the restaurant version — taste and texture first, even if it takes a bit longer',
  weeknight: 'a weeknight version — 35 minutes total, one pan where possible, no specialty shopping',
  lighter: 'a lighter version — less oil, butter and sugar, and say what changes in taste',
  veg: 'a vegetarian version — give a real protein swap, not just the meat removed'
};
const goalLabel = (id) => t('goal.' + (id || 'faithful'));

const DIETS = [
  { id:'vegetarian' },
  { id:'vegan' },
  { id:'glutenfree' },
  { id:'dairyfree' },
  { id:'nut' },
  { id:'shellfish' },
  { id:'egg' },
  { id:'soy' },
  { id:'halal' },
  { id:'kosher' },
  { id:'pork' },
  { id:'alcohol' }
];
const dietLabel = (id) => t('diet.' + (id || ''));

// Per-mode UI strings resolved through i18n at render time.
const MODES = {
  dish: {
    run: 'mode.dish.run',
    title: 'mode.dish.title',
    intro: 'mode.dish.intro',
    shotTitle: 'mode.dish.shotTitle',
    shotHint: 'mode.dish.shotHint',
    tabA: 'mode.dish.tabA', tabB: 'mode.dish.tabB',
    legendA: 'mode.dish.legendA',
    legendB: 'mode.dish.legendB',
    askLabel: 'mode.dish.askLabel',
    chips: ['mode.dish.chip1','mode.dish.chip2','mode.dish.chip3','mode.dish.chip4'],
    step2: ['mode.dish.step2t','mode.dish.step2d'],
    step3: ['mode.dish.step3t','mode.dish.step3d']
  },
  menu: {
    run: 'mode.menu.run',
    title: 'mode.menu.title',
    intro: 'mode.menu.intro',
    shotTitle: 'mode.menu.shotTitle',
    shotHint: 'mode.menu.shotHint',
    tabA: 'mode.menu.tabA', tabB: 'mode.menu.tabB',
    legendA: 'mode.menu.legendA',
    legendB: 'mode.menu.legendB',
    askLabel: 'mode.menu.askLabel',
    chips: ['mode.menu.chip1','mode.menu.chip2','mode.menu.chip3','mode.menu.chip4'],
    step2: ['mode.menu.step2t','mode.menu.step2d'],
    step3: ['mode.menu.step3t','mode.menu.step3d']
  }
};
const modeStr = (mode, key) => t(MODES[mode][key]);

const DIET_FLAGS = [
  { code:'V' },
  { code:'VE' },
  { code:'GF' },
  { code:'DF' },
  { code:'N' },
  { code:'SH' },
  { code:'E' },
  { code:'SO' },
  { code:'H' },
  { code:'K' },
  { code:'?' }
];
const flagLabel = (code) => t('dietflag.' + (code === '?' ? 'q' : code));

const DEFAULT_CFG = { baseUrl:'', apiKey:'', model:'', temperature:0.5, vision:true };

const S = {
  cfg: Object.assign({}, DEFAULT_CFG),
  theme: 'light',
  mode: 'dish',
  photo: '',
  place: '',
  goal: 'faithful',
  servings: 2,
  pantry: '',
  diets: [],
  dietNote: '',
  title: '',
  a: '',
  b: '',
  ask: [],
  tab: 'a',
  busy: '',
  error: '',
  errorAt: ''
};

const $ = (sel, root) => (root || document).querySelector(sel);
const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

function esc(s){
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => (
    { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]
  ));
}

/* ------------------------------------------------------------------ *
 * Persistence
 * ------------------------------------------------------------------ */
function save(){
  try {
    localStorage.setItem(LS_KEY, JSON.stringify({
      cfg: S.cfg, theme: S.theme, mode: S.mode, photo: S.photo, place: S.place,
      goal: S.goal, servings: S.servings, pantry: S.pantry,
      diets: S.diets, dietNote: S.dietNote,
      title: S.title, a: S.a, b: S.b, ask: S.ask
    }));
  } catch(err) { /* quota — keep working in memory */ }
}

function load(){
  let raw = null;
  try { raw = localStorage.getItem(LS_KEY); } catch(err) { return; }
  if(!raw) return;
  let d;
  try { d = JSON.parse(raw); } catch(err) { return; }
  if(!d || typeof d !== 'object') return;
  S.cfg = Object.assign({}, DEFAULT_CFG, d.cfg || {});
  S.theme = d.theme === 'dark' ? 'dark' : 'light';
  S.mode = d.mode === 'menu' ? 'menu' : 'dish';
  S.photo = typeof d.photo === 'string' ? d.photo : '';
  S.place = typeof d.place === 'string' ? d.place : '';
  S.goal = GOALS.some(g => g.id === d.goal) ? d.goal : 'faithful';
  S.servings = clampServings(Number(d.servings) || 2);
  S.pantry = typeof d.pantry === 'string' ? d.pantry : '';
  S.diets = Array.isArray(d.diets) ? d.diets.filter(id => DIETS.some(x => x.id === id)) : [];
  S.dietNote = typeof d.dietNote === 'string' ? d.dietNote : '';
  S.title = typeof d.title === 'string' ? d.title : '';
  S.a = typeof d.a === 'string' ? d.a : '';
  S.b = typeof d.b === 'string' ? d.b : '';
  S.ask = Array.isArray(d.ask) ? d.ask.filter(m => m && (m.role === 'user' || m.role === 'bot')).map(m => ({ role:m.role, text:String(m.text || '') })) : [];
}

// Servings feed recipe scaling — clamp to a sane range.
function clampServings(n){ return Math.max(1, Math.min(12, Math.round(n))); }

/* ------------------------------------------------------------------ *
 * Endpoint + chat
 * ------------------------------------------------------------------ */
// Accepts a bare host, host + /vN, or a full /chat/completions URL and
// normalizes to the OpenAI chat-completions endpoint.
function resolveEndpoint(raw){
  let u = String(raw || '').trim().replace(/\s+/g, '');
  if(!u) return '';
  u = u.replace(/\/+$/, '');
  if(/\/chat\/completions$/i.test(u)) return u;
  if(/\/v\d+[a-z0-9]*$/i.test(u)) return u + '/chat/completions';
  return u + '/v1/chat/completions';
}
function authHeaders(cfg){
  const h = { 'Content-Type':'application/json' };
  if(cfg.apiKey && cfg.apiKey.trim()) h.Authorization = 'Bearer ' + cfg.apiKey.trim();
  return h;
}
// TypeError from fetch almost always means DNS/CORS/offline — surface a
// friendlier message than the raw "Failed to fetch".
function describeFetchError(err){
  if(err && err.name === 'AbortError') return t('err.cancelled');
  if(err && err.status) return err.message;
  if(err instanceof TypeError) return t('err.unreachable');
  return (err && err.message) || t('err.generic');
}
function aiReady(){ return !!(S.cfg.baseUrl && S.cfg.model); }

async function chat(messages, opts){
  opts = opts || {};
  const cfg = opts.cfg || S.cfg;
  const url = resolveEndpoint(cfg.baseUrl);
  if(!url) throw new Error(t('err.noEndpointUrl'));

  const body = {
    model: cfg.model,
    messages: messages,
    temperature: Number(cfg.temperature),
    max_tokens: opts.maxTokens || 1100,
    stream: opts.stream !== false
  };

  let res;
  try {
    res = await fetch(url, {
      method:'POST',
      headers: authHeaders(cfg),
      body: JSON.stringify(body),
      signal: opts.signal
    });
  } catch(err) {
    throw new Error(describeFetchError(err));
  }

  if(!res.ok){
    let detail = '';
    try {
      const txt = await res.text();
      try {
        const j = JSON.parse(txt);
        detail = (j && j.error && (j.error.message || j.error)) || j.message || '';
      } catch(e) { detail = txt; }
    } catch(e) { /* no body */ }
    const err = new Error(t('err.requestFailed', { status: res.status }) + (detail ? ': ' + String(detail).slice(0, 260) : ''));
    err.status = res.status;
    throw err;
  }

  // Some gateways ignore stream:true and answer plain JSON; detect by
  // content-type so both response shapes are handled by one caller.
  const ctype = res.headers.get('content-type') || '';
  const wantsStream = body.stream && ctype.indexOf('event-stream') >= 0 && res.body;

  if(!wantsStream){
    let data;
    try { data = await res.json(); }
    catch(e) { throw new Error(t('err.notJson')); }
    const msg = data && data.choices && data.choices[0] && data.choices[0].message;
    let content = msg ? msg.content : '';
    if(Array.isArray(content)) content = content.map(c => (c && (c.text || c.content)) || '').join('');
    content = String(content || '');
    if(!content.trim()) throw new Error(t('err.emptyReply'));
    if(opts.onDelta) opts.onDelta(content);
    return content;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let out = '';

  while(true){
    const step = await reader.read();
    if(step.done) break;
    buffer += decoder.decode(step.value, { stream:true });
    let nl;
    while((nl = buffer.indexOf('\n')) >= 0){
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if(!line || line.charAt(0) === ':') continue; // ':' lines are SSE keep-alives
      const payload = line.indexOf('data:') === 0 ? line.slice(5).trim() : line;
      if(!payload || payload === '[DONE]') continue;
      let j;
      try { j = JSON.parse(payload); } catch(e) { continue; } // skip malformed frames
      const choice = j && j.choices && j.choices[0];
      if(!choice) continue;
      let delta = '';
      // Accept delta.content (string or parts array) and non-streamed
      // choice.message.content — proxies vary on which they emit.
      if(choice.delta && typeof choice.delta.content === 'string') delta = choice.delta.content;
      else if(choice.delta && Array.isArray(choice.delta.content)) delta = choice.delta.content.map(c => (c && c.text) || '').join('');
      else if(choice.message && typeof choice.message.content === 'string') delta = choice.message.content;
      if(delta){
        out += delta;
        if(opts.onDelta) opts.onDelta(out);
      }
    }
  }
  if(!out.trim()) throw new Error(t('err.emptyReply'));
  return out;
}

/* ------------------------------------------------------------------ *
 * Prompts — scaffolding stays English; AI_REPLY_LANG steers the reply
 * ------------------------------------------------------------------ */
const DISH_SYSTEM = [
  'You are MenuHack, a chef and food scientist who reverse-engineers restaurant dishes from a single photo.',
  'The user wants to cook this dish at home, so describe what can actually be inferred and how to rebuild it.',
  '',
  'Reply in plain markdown in exactly this shape (no code blocks, no tables):',
  '',
  '# <Dish name, e.g. "Gochujang-glazed chicken bowl">',
  '',
  '**What it is:** one or two sentences: cuisine, restaurant style, and how it is served.',
  '',
  '## On the plate',
  '- 4–8 bullets naming each visible component: the protein or vegetable, the base (rice, noodles, bread), garnishes, and where each sits.',
  '',
  '## Sauce & fat',
  '- 2–5 bullets: the sauces you can see (colour, gloss, thickness), the likely base (tomato, soy, butter, cream, oil, yoghurt), and how it was finished.',
  '',
  '## Seasoning & spice',
  '- 3–6 bullets: spices and aromatics the colour and texture hint at, plus what is probably there but invisible. Mark guesses with "(likely)".',
  '',
  '## How it was cooked',
  '- 3–6 bullets: technique per component (sear, deep-fry, wok, braise, grill, steam, raw), doneness cues, and the order it was likely cooked in.',
  '',
  '## Restaurant touches to copy',
  '- 2–4 bullets: what makes it look and taste restaurant-made — char, glossy reduction, acid at the end, chilled plate, pickles, oil drizzle.',
  '',
  '## Confidence',
  'One line: what you are confident about, and the one or two things a photo cannot tell you (hidden layers, exact spice level, what is in the stock).',
  '',
  'Rules:',
  '- Only claim what the photo supports. Say "likely", "looks like" or "can not tell" instead of inventing.',
  '- No quantities and no full recipe yet — that comes next.',
  '- If the photo is unclear, say which part and what to photograph instead under "## Photo notes" at the end.',
  '- Under 340 words.',
  AI_REPLY_LANG
].join('\n');

const RECIPE_SYSTEM = [
  'You are MenuHack, a home-cooking teacher who turns a restaurant dish into a realistic home version.',
  'You are given the analyst breakdown of the dish, the style the user wants, their servings, and anything missing from their pantry.',
  '',
  'Reply in plain markdown in exactly this shape (no code blocks, no tables):',
  '',
  '# Copycat <dish> — <the style, in a few words>',
  '',
  'One short paragraph: what makes this version work, and what will differ from the restaurant.',
  '',
  '**Serves** N · **Hands-on** X min · **Total** Y min · **Difficulty** easy / medium / ambitious',
  '',
  '## Ingredients',
  'Group with bold labels (e.g. "**For the sauce**") and "- " bullets. Metric first with US in brackets: "450 g (1 lb) chicken thighs". Include salt, oil and water where they matter.',
  '',
  '## Swaps for what you are missing',
  '- One bullet per pantry gap the user listed: "No fish sauce → 2 tsp soy + 1 tsp lime". If they listed none, give three optional swaps that suit this dish.',
  '',
  '## Steps',
  '1. Numbered, one action each, with the cue that says it is done ("until the edges are deep gold, 3–4 min"). 6–10 steps. Include the restaurant trick that matters most: high heat, resting, finishing butter, acid at the end.',
  '',
  '## Make it restaurant-tight',
  '- 3–4 bullets: plating, texture, salt and acid balance, and what to do if it tastes flat or greasy.',
  '',
  '## If it goes wrong',
  '- 2–3 bullets: the realistic failure and its fix (sauce splits, chicken dry, noodles clump).',
  '',
  'Rules:',
  '- Build on the breakdown and adapt it to a home kitchen. Say when an ingredient is essential and when it is optional.',
  '- Keep the requested style: restaurant-true means taste over speed; weeknight means 35 minutes and one pan where possible; lighter means less oil and sugar with a note on the trade-off; vegetarian needs a real protein swap.',
  '- Quantities for the stated servings. Be specific and realistic. Never invent brands or unavailable specialty products.',
  '- Under 650 words.',
  AI_REPLY_LANG
].join('\n');

const MENU_SYSTEM = [
  'You are MenuHack, a menu decoder for travellers and anyone facing an unfamiliar restaurant menu.',
  'You get a photo of a physical menu, sometimes in another language, plus the table needs the user selected.',
  'Your job is to explain the menu so they can order with confidence before the waiter arrives.',
  '',
  'Reply in plain markdown in exactly this shape (no code blocks, no tables):',
  '',
  '# <What kind of place this is, e.g. "Sichuan noodle house">',
  '',
  '**The menu:** one or two sentences on the cuisine, style, and how dishes usually arrive.',
  '',
  '## Dishes',
  '### <Menu section, e.g. Starters>',
  '- **<Dish name (original words in brackets if not English)>** — what it actually is, in one plain sentence. *Key parts:* the two or three ingredients that define it. **Heat:** mild / medium / hot / very hot. **Flags:** any of V, VE, GF, DF, N, SH, E, SO, H, K you can defend, plus ? when unsure.',
  '',
  '## Regional words to know',
  '- term — what it means (only terms that actually appear on this menu)',
  '',
  '## How to order',
  '- 3–5 bullets a first-timer would miss: portion sizes, what arrives automatically, how spicy "spicy" really is, what to order together, tipping or sharing customs.',
  '',
  '## Good first orders',
  '- 2–4 dishes with one clause each on why they are a safe, representative choice.',
  '',
  'Rules:',
  '- Translate names into English and keep the original words in brackets. If the English name is the same as the original (a romanised dish name), write it once — never repeat it in brackets.',
  '- Flags are the codes only (V, VE, GF, DF, N, SH, E, SO, H, K, ?), separated by commas — no words after them. They are displayed as badges.',
  '- Heat is chili heat as the kitchen would serve it, not the user\'s taste. Say "can be adjusted" only if the menu says so.',
  '- Flags are best guesses from the dish name and standard recipes for that cuisine. Never promise a dish is allergen-free: say "contains" or "likely contains" and "confirm with the kitchen".',
  '- Ignore prices. If part of the photo is unreadable, name that part under "## Photo notes" at the end and ask for a sharper shot of that section.',
  '- Under 520 words unless the menu is long.',
  AI_REPLY_LANG
].join('\n');

const DIET_SYSTEM = [
  'You are MenuHack checking one decoded menu against one table\'s dietary needs.',
  'You get the decoded menu and the needs the user selected. Be precise and cautious: this decides what they order.',
  '',
  'Reply in plain markdown in exactly this shape (no code blocks, no tables):',
  '',
  '# Can I eat here?',
  '',
  '**Your needs:** the flags you were given, in plain words.',
  '**The short answer:** one or two sentences — how easy this menu is for them, and the single biggest risk.',
  '',
  '## Likely fine',
  '- **Dish** — why it fits, naming the ingredient that makes it work.',
  '',
  '## Ask the kitchen first',
  '- **Dish** — the specific risk, then the exact question to ask: *"Does the X have Y in it?"*',
  '',
  '## Avoid or swap',
  '- **Dish** — the ingredient that rules it out, plus a nearby dish or modification that usually works instead.',
  '',
  'Rules:',
  '- Use only dishes from the decoded menu.',
  '- Treat hidden stock, fish sauce, butter, ghee, flour thickeners, soy sauce, fryer oil and shared grills as real risks. Never call a dish safe when a common recipe in that cuisine would contain the allergen.',
  '- Say "likely" when the menu does not state it, and add "confirm with the kitchen" wherever the answer matters.',
  '- If nothing fits, say so plainly and give the questions that would open up an option.',
  '- Under 360 words.',
  AI_REPLY_LANG
].join('\n');

const ASK_SYSTEM = [
  'You are MenuHack, answering a question about a dish or menu you already analysed for this user.',
  'You have the earlier analysis, the recipe or diet check, and the user\'s needs. Answer the exact question.',
  '',
  'Rules:',
  '- Lead with the direct answer in one line, then the reason.',
  '- Give concrete changes: quantities, swaps, step numbers, timing. Name dishes and ingredients exactly as before.',
  '- Never guarantee an allergen-free dish; say what to confirm with staff.',
  '- If the question is about something not covered, say so and use what you know from the analysis.',
  '- Under 160 words. Plain markdown, no headings, no tables.',
  AI_REPLY_LANG
].join('\n');

/* ------------------------------------------------------------------ *
 * Message builders — English scaffolding (prompt-side), localized needs
 * ------------------------------------------------------------------ */
function photoPart(){
  return { type:'image_url', image_url:{ url:S.photo } };
}
function withPhoto(text){
  if(!S.photo) return { role:'user', content:text };
  // Vision disabled: send text only but tell the model the photo exists so
  // it asks for what it needs instead of pretending to see it.
  if(S.cfg.vision === false) return { role:'user', content:text + '\n\n(Image sending is off in settings, so work from the text only and say what you would need to see.)' };
  return { role:'user', content:[{ type:'text', text:text }, photoPart()] };
}
function primaryUserText(){
  const place = S.place.trim() || 'not given';
  if(S.mode === 'dish'){
    const gap = S.pantry.trim();
    return [
      'PLACE / CUISINE: ' + place,
      'STYLE WANTED: ' + GOAL_PROMPT[S.goal],
      'SERVINGS: ' + S.servings,
      'PANTRY GAPS: ' + (gap || 'none given'),
      '',
      'Analyse the dish in the photo and reverse-engineer it.'
    ].join('\n');
  }
  return [
    'PLACE / REGION: ' + place,
    'TABLE NEEDS: ' + needsText(),
    '',
    'Decode this menu: every dish in plain English, heat levels, and diet/allergen flags.'
  ].join('\n');
}
function needsText(){
  const picked = S.diets.map(id => dietLabel(id)).filter(Boolean);
  if(S.dietNote.trim()) picked.push(S.dietNote.trim());
  return picked.length ? picked.join(', ') : 'no specific restrictions — still flag the common allergens';
}
function contextText(){
  const parts = [];
  if(S.mode === 'dish'){
    parts.push('DISH ANALYSIS:\n' + S.a.trim());
    if(S.b.trim()) parts.push('RECIPE ALREADY WRITTEN:\n' + S.b.trim());
    parts.push('STYLE: ' + GOAL_PROMPT[S.goal] + '\nSERVINGS: ' + S.servings + '\nPANTRY GAPS: ' + (S.pantry.trim() || 'none'));
  } else {
    parts.push('DECODED MENU:\n' + S.a.trim());
    if(S.b.trim()) parts.push('DIET CHECK ALREADY WRITTEN:\n' + S.b.trim());
    parts.push('TABLE NEEDS: ' + needsText());
  }
  if(S.place.trim()) parts.push('PLACE: ' + S.place.trim());
  return parts.join('\n\n');
}
function primaryMessages(){
  return [
    { role:'system', content: S.mode === 'dish' ? DISH_SYSTEM : MENU_SYSTEM },
    withPhoto(primaryUserText())
  ];
}
function secondaryMessages(){
  if(S.mode === 'dish'){
    return [
      { role:'system', content: RECIPE_SYSTEM },
      { role:'user', content:'DISH BREAKDOWN:\n' + S.a.trim() + '\n\n' + 'STYLE: ' + GOAL_PROMPT[S.goal] + '\nSERVINGS: ' + S.servings + '\nPANTRY GAPS: ' + (S.pantry.trim() || 'none') + (S.place.trim() ? '\nPLACE: ' + S.place.trim() : '') + '\n\nWrite the home copycat recipe.' }
    ];
  }
  return [
    { role:'system', content: DIET_SYSTEM },
    { role:'user', content:'TABLE NEEDS: ' + needsText() + '\n\nDECODED MENU:\n' + S.a.trim() + '\n\nCheck this menu against those needs.' }
  ];
}
function askMessages(){
  const msgs = [
    { role:'system', content: ASK_SYSTEM },
    { role:'user', content: contextText() }
  ];
  for(const m of S.ask){
    if(!m.text.trim()) continue;
    msgs.push({ role: m.role === 'bot' ? 'assistant' : 'user', content: m.text });
  }
  return msgs;
}

/* ------------------------------------------------------------------ *
 * Markdown-lite
 * ------------------------------------------------------------------ */
function flagBadge(code, withLabel){
  const unsure = code.charAt(code.length - 1) === '?';
  const base = unsure ? code.slice(0, -1) : code;
  const label = base === '?' ? flagLabel('?') : flagLabel(base);
  const title = label + (unsure ? t('flag.confirm') : '');
  return '<span class="fBadge' + (unsure ? ' unsure' : '') + '" title="' + esc(title) + '">' + esc(code) +
    (withLabel ? '<em>' + esc(label) + '</em>' : '') + '</span>';
}

function flagBadges(){
  return '<span class="dietBadges">' + DIET_FLAGS.map(f => flagBadge(f.code, true)).join('') + '</span>';
}

// Post-process rendered HTML: models emit flags as bare letters ("V, GF,
// ?") — swap them for badge spans. Runs after esc() so it's display-only.
function flagify(html){
  return html.replace(/(<strong>Flags?:?<\/strong>|Flags?:)\s*([^<]+)/gi, (whole, lead, vals) => {
    const stop = vals.search(/[.!](?=\s|$)/);
    const head = stop >= 0 ? vals.slice(0, stop) : vals;
    const tail = stop >= 0 ? vals.slice(stop) : '';
    const marked = head
      .replace(/(^|[^A-Za-z])(VE|GF|DF|SH|SO|V|N|E|H|K)(\?)?(?![A-Za-z])/g,
        (m, pre, code, q) => pre + flagBadge(code + (q || '')))
      .replace(/(^|[\s,/·])\?(?=$|[\s,./;)·])/g, (m, pre) => pre + flagBadge('?'));
    return lead + ' ' + marked + tail;
  });
}

// Models emit "Dish Name (Dish Name)" when told to keep original words —
// collapse the parenthetical when it normalizes to the same name.
function dedupeName(s){
  const norm = t => t.toLowerCase().replace(/[^a-z0-9]/g, '');
  return String(s).replace(/([A-Za-z\u00C0-\u024F'’.\-][A-Za-z\u00C0-\u024F'’.\- ]{1,59}?)\s*\(([^()]{1,60})\)/g, (m, name, inside) => {
    const a = norm(name);
    return a && a === norm(inside) ? name.trim() : m;
  });
}

function inlineMd(s){
  return flagify(esc(dedupeName(s))
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[\s(])\*([^*\n]+)\*/g, '$1<em>$2</em>'));
}

function mdToHtml(text){
  const src = String(text || '').replace(/\r/g, '').trim();
  if(!src) return '';

  const out = [];
  let para = [];
  let list = null;

  const flushPara = () => {
    if(!para.length) return;
    out.push('<p>' + para.map(inlineMd).join('<br>') + '</p>');
    para = [];
  };
  const flushList = () => {
    if(!list) return;
    out.push('<' + list.type + '>' + list.items.map(i => '<li>' + inlineMd(i) + '</li>').join('') + '</' + list.type + '>');
    list = null;
  };

  for(const raw of src.split('\n')){
    const line = raw.trim();
    if(!line){ flushPara(); flushList(); continue; }

    const h = line.match(/^(#{1,4})\s+(.+)$/);
    if(h){
      flushPara(); flushList();
      const lvl = Math.min(4, h[1].length + 1);
      out.push('<h' + lvl + '>' + inlineMd(h[2]) + '</h' + lvl + '>');
      continue;
    }

    const bullet = line.match(/^[-*•]\s+(.+)$/);
    if(bullet){
      flushPara();
      if(!list || list.type !== 'ul'){ flushList(); list = { type:'ul', items:[] }; }
      list.items.push(bullet[1]);
      continue;
    }

    const num = line.match(/^\d{1,2}[.)]\s+(.+)$/);
    if(num){
      flushPara();
      if(!list || list.type !== 'ol'){ flushList(); list = { type:'ol', items:[] }; }
      list.items.push(num[1]);
      continue;
    }

    flushList();
    para.push(line);
  }
  flushPara();
  flushList();
  return out.join('');
}

/* ------------------------------------------------------------------ *
 * Images
 * ------------------------------------------------------------------ */
function loadImage(src){
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(t('toast.imageUnreadable')));
    img.src = src;
  });
}

// Downscale to <=1280px JPEG q0.84 data URL — small enough for
// localStorage and for vision-API payload limits.
async function fileToDataUrl(file){
  const obj = URL.createObjectURL(file);
  try {
    const img = await loadImage(obj);
    const sw = img.naturalWidth || img.width;
    const sh = img.naturalHeight || img.height;
    const max = 1280;
    const scale = Math.min(1, max / Math.max(sw, sh));
    const w = Math.max(1, Math.round(sw * scale));
    const h = Math.max(1, Math.round(sh * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', 0.84);
  } finally {
    URL.revokeObjectURL(obj);
  }
}

async function setPhotoFromFile(file){
  if(!file || !file.type || file.type.indexOf('image/') !== 0) return;
  try {
    S.photo = await fileToDataUrl(file);
    renderPhoto();
    save();
  } catch(err) {
    toast(t('toast.imageUnreadable'));
  }
}

/* ------------------------------------------------------------------ *
 * Toasts + lightbox
 * ------------------------------------------------------------------ */
let toastTimer = 0;
function toast(msg){
  const old = $('.toast');
  if(old) old.remove();
  const el = document.createElement('div');
  el.className = 'toast';
  el.setAttribute('role', 'status');
  el.textContent = msg;
  document.body.appendChild(el);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.remove(), 3000);
}
function openLightbox(url){
  if(!url) return;
  $('#lightboxImg').src = url;
  $('#lightbox').hidden = false;
}
function closeLightbox(){
  $('#lightbox').hidden = true;
  $('#lightboxImg').removeAttribute('src');
}

/* ------------------------------------------------------------------ *
 * Rendering — setup
 * ------------------------------------------------------------------ */
function applyTheme(){
  document.documentElement.setAttribute('data-theme', S.theme);
  const meta = document.querySelector('meta[name="theme-color"]');
  if(meta) meta.setAttribute('content', S.theme === 'dark' ? '#121410' : '#f4efe4');
  const tb = $('#themeBtn');
  if(tb) tb.setAttribute('aria-label', t(S.theme === 'dark' ? 'theme.toLight' : 'theme.toDark'));
  if(tb) tb.setAttribute('title', t(S.theme === 'dark' ? 'theme.toLight' : 'theme.toDark'));
}

function paintStatus(){
  const pill = $('#statusPill');
  const keyed = !!(S.cfg.apiKey || '').trim();
  const ready = aiReady();
  const label = (S.cfg.model || '').trim() || (S.cfg.baseUrl ? t('status.noModel') : t('status.noEndpoint'));
  pill.classList.toggle('on', keyed);
  $('#statusText').textContent = label;
  pill.title = keyed ? t('settings.aria') : t('status.pillTitle');
  pill.hidden = !ready;
  const sb = $('#settingsBtn'); if(sb) sb.hidden = !ready;
  const cb = $('#connectBtn'); if(cb) cb.hidden = ready;
}

function renderMode(){
  const m = MODES[S.mode];
  $$('.seg [data-mode]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.mode === S.mode)));
  $('#introTitle').textContent = t(m.title);
  $('#introText').textContent = t(m.intro);
  $('#shotTitle').textContent = t(m.shotTitle);
  $('#shotHint').textContent = t(m.shotHint);
  $('#dishOpts').hidden = S.mode !== 'dish';
  $('#menuOpts').hidden = S.mode !== 'menu';
  $('#runBtn').textContent = t(m.run);
  $('#placeLabel').innerHTML = t(S.mode === 'dish' ? 'field.placeDish' : 'field.placeMenu') + ' <span>' + t('field.optional') + '</span>';
  $('#place').placeholder = t(S.mode === 'dish' ? 'field.placePhDish' : 'field.placePhMenu');
  $('#step2Title').textContent = t(m.step2[0]);
  $('#step2Text').textContent = t(m.step2[1]);
  $('#step3Title').textContent = t(m.step3[0]);
  $('#step3Text').textContent = t(m.step3[1]);
  renderGoals();
  renderDiets();
  renderServings();
  renderTabs();
}

function renderGoals(){
  $('#goalChips').innerHTML = GOALS.map(g => (
    '<button type="button" class="chip" data-goal="' + g.id + '" aria-pressed="' + (S.goal === g.id) + '">' + esc(goalLabel(g.id)) + '</button>'
  )).join('');
}

function renderDiets(){
  $('#dietChips').innerHTML = DIETS.map(d => {
    const on = S.diets.indexOf(d.id) >= 0;
    return '<button type="button" class="chip" data-diet="' + d.id + '" aria-pressed="' + on + '">' +
      (on ? '<span class="tick" aria-hidden="true">✓</span>' : '') + esc(dietLabel(d.id)) + '</button>';
  }).join('');
}

function renderServings(){
  $('#servVal').textContent = String(S.servings);
}

function renderPhoto(){
  const has = !!S.photo;
  $('#shotEmpty').hidden = has;
  $('#shotFull').hidden = !has;
  if(has){
    $('#shotImg').src = S.photo;
    $('#shotImg').dataset.zoom = S.photo;
  }
}

function renderSetup(){
  paintStatus();
  renderMode();
  renderPhoto();
  $('#place').value = S.place;
  $('#pantry').value = S.pantry;
  $('#dietNote').value = S.dietNote;
}

/* ------------------------------------------------------------------ *
 * Rendering — result
 * ------------------------------------------------------------------ */
const thinkingHtml = () => '<div class="thinking" role="status"><span>' + esc(t('thinking')) + '</span><i aria-hidden="true"></i><i aria-hidden="true"></i><i aria-hidden="true"></i></div>';

function renderTabs(){
  const m = MODES[S.mode];
  $('#tabA').textContent = t(m.tabA);
  $('#tabB').textContent = t(m.tabB);
  if(S.mode === 'menu'){ $('#legendA').innerHTML = flagBadges(); }
  else { $('#legendA').textContent = t(m.legendA); }
  $('#legendB').textContent = t(m.legendB);
  $('#askInput').placeholder = t(m.askLabel);

  const dot = '<span class="tabDot" aria-hidden="true"></span>';
  $('#tabA').innerHTML = esc(t(m.tabA)) + (S.busy === 'a' ? ' ' + dot : '');
  $('#tabB').innerHTML = esc(t(m.tabB)) + (S.busy === 'b' ? ' ' + dot : '');
  $$('#tabs [data-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === S.tab)));
}

function metaText(){
  if(S.mode === 'dish'){
    const g = goalLabel(S.goal);
    return g + ' · ' + t('res.serves', { n: S.servings }) + (S.pantry.trim() ? ' · ' + t('res.pantrySwaps') : '');
  }
  const picked = S.diets.map(id => dietLabel(id)).filter(Boolean);
  if(S.dietNote.trim()) picked.push(S.dietNote.trim());
  return picked.length ? picked.join(' · ') : t('res.allergensFlagged');
}

function renderResult(){
  $('#resThumb').src = S.photo || '';
  $('#resTitle').textContent = S.title || t(S.mode === 'dish' ? 'res.yourDish' : 'res.thisMenu');
  $('#resMeta').textContent = metaText();

  renderTabs();

  $('#paneA').hidden = S.tab !== 'a';
  $('#paneB').hidden = S.tab !== 'b';
  $('#paneAsk').hidden = S.tab !== 'ask';

  $('#copyA').hidden = !S.a.trim() || S.busy === 'a';
  $('#copyB').hidden = !S.b.trim() || S.busy === 'b';

  paintBodyA();
  paintBodyB();
  renderAsk();
  renderError();
}

function stripHeading(t){
  return String(t || '').replace(/^\s*#{1,2}\s+[^\n]*\n+/, '');
}

function paintBodyA(){
  const el = $('#bodyA');
  const text = stripHeading(S.a);
  el.innerHTML = text.trim() ? mdToHtml(text) : (S.busy === 'a' ? thinkingHtml() : '');
}

function paintBodyB(){
  const el = $('#bodyB');
  const text = stripHeading(S.b);
  el.innerHTML = text.trim()
    ? mdToHtml(text)
    : (S.busy === 'b' ? thinkingHtml() : '<p class="meta" style="margin:0">' + esc(t(S.mode === 'dish' ? 'res.pendingRecipe' : 'res.pendingCheck')) + '</p>');
}

function renderAsk(){
  const log = $('#askLog');
  log.innerHTML = S.ask.map(m => {
    const body = m.text.trim()
      ? (m.role === 'bot' ? mdToHtml(m.text) : esc(m.text).replace(/\n/g, '<br>'))
      : (S.busy === 'ask' ? thinkingHtml() : '');
    return '<div class="msg ' + m.role + '">' + (m.role === 'bot' ? '<div class="md">' + body + '</div>' : body) + '</div>';
  }).join('');

  const chips = MODES[S.mode].chips;
  $('#askChips').innerHTML = chips.map(c => (
    '<button type="button" class="chip" data-ask="' + esc(t(c)) + '">' + esc(t(c)) + '</button>'
  )).join('');
  $('#askSend').disabled = !!S.busy;
  $('#askInput').disabled = !!S.busy;
}

function renderError(){
  const bar = $('#errBar');
  if(!S.error){ bar.hidden = true; return; }
  $('#errMsg').textContent = S.error;
  bar.hidden = false;
}

/* targeted streaming paint */
let paintRaf = 0;
function schedulePaint(){
  if(paintRaf) return;
  paintRaf = requestAnimationFrame(() => {
    paintRaf = 0;
    if(S.busy === 'a'){ paintBodyA(); renderTabs(); }
    else if(S.busy === 'b'){ paintBodyB(); renderTabs(); }
    else if(S.busy === 'ask'){ renderAsk(); }
    else { renderResult(); }
  });
}

function setTab(tab){
  if(tab === 'ask' && !S.a.trim()) return;
  S.tab = tab;
  $$('#tabs [data-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
  $('#paneA').hidden = tab !== 'a';
  $('#paneB').hidden = tab !== 'b';
  $('#paneAsk').hidden = tab !== 'ask';
  if(tab === 'ask') setTimeout(() => $('#askInput').focus(), 40);
  window.scrollTo({ top:0, behavior:'smooth' });
}

function showView(which){
  const result = which === 'result';
  $('#setupView').hidden = result;
  $('#resultView').hidden = !result;
  if(!result) renderSetup();
  window.scrollTo({ top:0 });
}

/* ------------------------------------------------------------------ *
 * Title split
 * ------------------------------------------------------------------ */
function splitTitle(raw){
  const text = String(raw || '').replace(/\r/g, '').trim();
  const m = text.match(/^#{1,2}\s+([^\n]+)\n+/);
  if(m){
    return { title: dedupeName(m[1].replace(/[*_`#]/g, '').trim()), body: text.slice(m[0].length).trim() };
  }
  const first = text.split('\n')[0];
  if(first && first.length <= 80 && !/^[-*#>]/.test(first) && !/\*\*/.test(first)){
    return { title: dedupeName(first.trim()), body: text.split('\n').slice(1).join('\n').trim() };
  }
  return { title:'', body:text };
}

/* ------------------------------------------------------------------ *
 * Runs
 * ------------------------------------------------------------------ */
function clearResult(){
  S.title = ''; S.a = ''; S.b = ''; S.ask = []; S.error = ''; S.errorAt = ''; S.tab = 'a';
}

async function runAll(){
  if(S.busy) return;
  if(!S.photo){ toast(t('toast.addPhoto')); return; }
  if(!aiReady()){ openSettings(); toast(t('toast.connectFirst')); return; }

  clearResult();
  showView('result');
  renderResult();
  await runPrimary();
}

// Two-stage pipeline: stage A identifies/decodes the photo, then stage B
// builds on A's text (no second image upload) for the recipe or diet check.
async function runPrimary(){
  S.busy = 'a';
  S.tab = 'a';
  S.error = '';
  S.errorAt = '';
  const ctrl = new AbortController();
  S.abort = ctrl;
  renderResult();

  try {
    const raw = await chat(primaryMessages(), {
      maxTokens: S.mode === 'dish' ? 950 : 1300,
      signal: ctrl.signal,
      onDelta: tx => { S.a = tx; if(S.tab === 'a') schedulePaint(); }
    });
    const split = splitTitle(raw);
    S.title = split.title || t(S.mode === 'dish' ? 'res.yourDish' : 'res.thisMenu');
    S.a = split.body;
    S.errorAt = '';
    S.busy = '';
    S.abort = null;
    save();
    renderResult();
    await runSecondary();
  } catch(err) {
    S.busy = '';
    S.abort = null;
    S.error = describeFetchError(err);
    S.errorAt = 'a'; // stage tag: retry() picks which stage to re-run
    if(!S.a.trim()) S.title = t(S.mode === 'dish' ? 'res.yourDish' : 'res.thisMenu');
    save();
    renderResult();
  }
}

async function runSecondary(){
  if(!S.a.trim() || S.busy) return;
  S.busy = 'b';
  S.error = '';
  S.errorAt = '';
  renderError();
  const ctrl = new AbortController();
  S.abort = ctrl;
  renderTabs();
  paintBodyB();

  try {
    const raw = await chat(secondaryMessages(), {
      maxTokens: S.mode === 'dish' ? 1700 : 800,
      signal: ctrl.signal,
      onDelta: tx => { S.b = tx; if(S.tab === 'b') schedulePaint(); }
    });
    S.b = splitTitle(raw).body || raw.trim();
    S.errorAt = '';
    S.busy = '';
    S.abort = null;
    if(S.tab === 'a') S.tab = 'b';
    save();
    renderResult();
  } catch(err) {
    S.busy = '';
    S.abort = null;
    S.error = describeFetchError(err);
    S.errorAt = 'b';
    save();
    renderResult();
  }
}

async function ask(text){
  const q = String(text || '').trim();
  if(!q || S.busy) return;
  if(!S.a.trim()){ toast(t('toast.decodeFirst')); return; }

  S.ask.push({ role:'user', text:q });
  S.ask.push({ role:'bot', text:'' });
  S.busy = 'ask';
  S.error = '';
  S.errorAt = '';
  const ctrl = new AbortController();
  S.abort = ctrl;
  $('#askInput').value = '';
  renderAsk();
  renderError();

  try {
    await chat(askMessages(), {
      maxTokens: 620,
      signal: ctrl.signal,
      onDelta: tx => {
        const last = S.ask[S.ask.length - 1];
        if(last && last.role === 'bot') last.text = tx;
        schedulePaint();
      }
    });
    S.busy = '';
    S.abort = null;
    S.errorAt = '';
    save();
    renderAsk();
  } catch(err) {
    S.busy = '';
    S.abort = null;
    const last = S.ask[S.ask.length - 1];
    if(last && last.role === 'bot' && !last.text.trim()) S.ask.pop();
    S.error = describeFetchError(err);
    S.errorAt = 'ask';
    renderAsk();
    renderError();
  }
}

function retryAsk(){
  const lastUser = S.ask.slice().reverse().find(m => m.role === 'user');
  if(!lastUser) return false;
  while(S.ask.length && S.ask[S.ask.length - 1].role !== 'user') S.ask.pop();
  if(S.ask.length) S.ask.pop();
  S.error = '';
  S.errorAt = '';
  if(S.tab !== 'ask') setTab('ask');
  ask(lastUser.text);
  return true;
}

function retry(){
  if(S.busy) return;
  if(S.errorAt === 'ask' && retryAsk()) return;
  if(S.errorAt === 'a' || !S.a.trim()){ runAll(); return; }
  if(S.errorAt === 'b' || !S.b.trim()){ runSecondary(); return; }
  S.error = '';
  S.errorAt = '';
  renderError();
}

function newDish(){
  clearResult();
  S.photo = '';
  S.error = '';
  S.busy = '';
  save();
  renderSetup();
  showView('setup');
}

/* ------------------------------------------------------------------ *
 * Settings
 * ------------------------------------------------------------------ */
function openSettings(){
  $('#cfgUrl').value = S.cfg.baseUrl || '';
  $('#cfgKey').value = S.cfg.apiKey || '';
  $('#cfgModel').value = S.cfg.model || '';
  $('#cfgTemp').value = S.cfg.temperature == null ? 0.5 : S.cfg.temperature;
  $('#cfgTempVal').textContent = Number($('#cfgTemp').value).toFixed(2);
  $('#cfgVision').checked = !!S.cfg.vision;
  $('#cfgKey').type = 'password';
  $('#toggleKey').textContent = t('settings.show');
  $('#modelChips').hidden = true;
  $('#modelChips').innerHTML = '';
  setTest('');
  updateResolved();
  $('#settingsSheet').hidden = false;
  setTimeout(() => $('#cfgUrl').focus(), 60);
}
function closeSettings(){
  $('#settingsSheet').hidden = true;
  applyTheme();
}
function updateResolved(){
  const raw = $('#cfgUrl').value.trim();
  $('#cfgResolved').textContent = raw ? resolveEndpoint(raw) : '—';
}
function readSettingsForm(){
  let url = $('#cfgUrl').value.trim();
  // Bare hostnames get https:// so users can paste "host/v1" directly.
  if(url && !/^https?:\/\//i.test(url)) url = 'https://' + url;
  return {
    baseUrl: url.replace(/\/+$/, ''),
    apiKey: $('#cfgKey').value.trim(),
    model: $('#cfgModel').value.trim(),
    temperature: Number($('#cfgTemp').value),
    vision: $('#cfgVision').checked
  };
}
function setTest(msg, kind){
  const el = $('#testResult');
  el.textContent = msg;
  el.className = 'testResult' + (kind ? ' ' + kind : '');
}
async function testConnection(){
  const cfg = readSettingsForm();
  if(!cfg.baseUrl || !cfg.model){ setTest(t('settings.testNeedBoth'), 'bad'); return; }
  setTest(t('settings.testing', { model: cfg.model }));
  try {
    const out = await chat([{ role:'user', content:'Reply with exactly one word: ready' }], { stream:false, cfg, maxTokens:12 });
    setTest(t('settings.connected', { reply: String(out).trim().slice(0, 40) }), 'ok');
  } catch(err) {
    setTest(describeFetchError(err), 'bad');
  }
}
async function fetchModels(){
  const cfg = readSettingsForm();
  if(!cfg.baseUrl){ setTest(t('settings.needUrl'), 'bad'); return; }
  const url = resolveEndpoint(cfg.baseUrl).replace(/\/chat\/completions$/i, '') + '/models';
  setTest(t('settings.listing'));
  try {
    const res = await fetch(url, { headers: authHeaders(cfg) });
    if(!res.ok){ setTest(t('settings.listFail', { status: res.status }), 'bad'); return; }
    const data = await res.json();
    const list = ((data && (data.data || data.models)) || [])
      .map(m => (m && (m.id || m.name)) || '')
      .filter(Boolean)
      .slice(0, 120);
    if(!list.length){ setTest(t('settings.noModelList'), 'bad'); return; }
    const box = $('#modelChips');
    box.hidden = false;
    box.innerHTML = list.map(id => '<button type="button" data-model="' + esc(id) + '">' + esc(id) + '</button>').join('');
    setTest(t('settings.modelsFound', { n: list.length }), 'ok');
  } catch(err) {
    setTest(describeFetchError(err), 'bad');
  }
}

/* ------------------------------------------------------------------ *
 * Wiring
 * ------------------------------------------------------------------ */
function grow(el){
  el.style.height = 'auto';
  el.style.height = Math.min(130, el.scrollHeight) + 'px';
}

function wire(){
  /* mode toggle */
  $('#setupView').addEventListener('click', (e) => {
    const modeBtn = e.target.closest('[data-mode]');
    if(modeBtn && modeBtn.dataset.mode !== S.mode){
      S.mode = modeBtn.dataset.mode;
      S.photo = '';
      clearResult();
      S.place = '';
      save();
      renderSetup();
    }
    const goal = e.target.closest('[data-goal]');
    if(goal){
      S.goal = goal.dataset.goal;
      renderGoals();
      save();
    }
    const diet = e.target.closest('[data-diet]');
    if(diet){
      const id = diet.dataset.diet;
      const i = S.diets.indexOf(id);
      if(i >= 0) S.diets.splice(i, 1); else S.diets.push(id);
      renderDiets();
      save();
    }
    const step = e.target.closest('[data-step]');
    if(step){
      S.servings = clampServings(S.servings + Number(step.dataset.step));
      renderServings();
      save();
    }
  });

  $('#place').addEventListener('input', (e) => { S.place = e.target.value; save(); });
  $('#pantry').addEventListener('input', (e) => { S.pantry = e.target.value; save(); });
  $('#dietNote').addEventListener('input', (e) => { S.dietNote = e.target.value; save(); });

  /* photos */
  if(matchMedia('(hover:hover) and (pointer:fine)').matches){
    $('#snapBtn').hidden = true;
  }
  $('#snapBtn').addEventListener('click', () => $('#camInput').click());
  $('#pickBtn').addEventListener('click', () => $('#fileInput').click());
  $('#retakeBtn').addEventListener('click', () => $('#fileInput').click());
  $('#removeShot').addEventListener('click', () => {
    S.photo = '';
    renderPhoto();
    save();
  });
  ['fileInput', 'camInput'].forEach(id => {
    $('#' + id).addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      e.target.value = '';
      for(const f of files){
        await setPhotoFromFile(f);
        break;
      }
    });
  });
  $('#shotImg').addEventListener('click', () => openLightbox(S.photo));
  $('#resThumb').addEventListener('click', () => openLightbox(S.photo));
  $('#lightboxClose').addEventListener('click', closeLightbox);
  $('#lightbox').addEventListener('click', (e) => { if(e.target.id === 'lightbox') closeLightbox(); });

  $('#runBtn').addEventListener('click', runAll);

  /* result */
  $('#tabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if(b) setTab(b.dataset.tab);
  });
  $('#newBtn').addEventListener('click', newDish);
  $('#brandHome').addEventListener('click', () => showView('setup'));
  $('#retryBtn').addEventListener('click', retry);

  $('#copyA').addEventListener('click', () => copyText(S.a));
  $('#copyB').addEventListener('click', () => copyText(S.b));

  $('#askChips').addEventListener('click', (e) => {
    const b = e.target.closest('[data-ask]');
    if(b) ask(b.dataset.ask);
  });
  $('#askForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = $('#askInput');
    const tx = input.value;
    input.value = '';
    grow(input);
    ask(tx);
  });
  const input = $('#askInput');
  input.addEventListener('input', () => grow(input));
  const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  input.addEventListener('keydown', (e) => {
    // isComposing skips Enter presses that belong to an IME composition.
    if(e.key === 'Enter' && !e.shiftKey && !e.isComposing && !coarse){
      e.preventDefault();
      $('#askForm').requestSubmit();
    }
  });

  /* header + settings */
  $('#themeBtn').addEventListener('click', () => {
    S.theme = S.theme === 'dark' ? 'light' : 'dark';
    applyTheme();
    save();
  });
  $('#statusPill').addEventListener('click', openSettings);
  $('#settingsBtn').addEventListener('click', openSettings);
  $$('[data-close-settings]').forEach(el => el.addEventListener('click', closeSettings));

  const connectBtn = $('#connectBtn');
  if(connectBtn) connectBtn.addEventListener('click', openSettings);

  /* ---------- Language selector ---------- */
  // Custom dropdown: the button face swaps to a short code on small screens
  // via CSS, while the menu always lists full names. Each language is a
  // separate HTML file, so picking one navigates to it.
  const langSelect = document.getElementById('langSelect');
  if (langSelect) {
    const langBtn = langSelect.querySelector('.lang-btn');
    const langMenu = langSelect.querySelector('.lang-menu');
    const langItems = [...langMenu.querySelectorAll('li')];
    const langFull = langBtn.querySelector('.lang-full');
    const langCode = langBtn.querySelector('.lang-code');
    const curFile = location.pathname.split('/').pop() || 'index.html';
    const markLang = () => {
      langItems.forEach(li => {
        const on = li.dataset.value === curFile;
        li.setAttribute('aria-selected', on ? 'true' : 'false');
        if (on) { langFull.textContent = li.dataset.full; langCode.textContent = li.dataset.code; }
      });
    };
    const closeLang = () => { langMenu.hidden = true; langBtn.setAttribute('aria-expanded', 'false'); };
    markLang();
    langBtn.addEventListener('click', e => {
      e.stopPropagation();
      const open = langMenu.hidden;
      langMenu.hidden = !open;
      langBtn.setAttribute('aria-expanded', String(open));
    });
    langItems.forEach(li => li.addEventListener('click', () => { location.href = li.dataset.value; }));
    document.addEventListener('click', e => { if (!langSelect.contains(e.target)) closeLang(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') closeLang(); });
  }

  /* ---------- Share ---------- */
  async function sharePage(){
    const data = { title: document.title, url: location.href };
    try {
      if (navigator.share) { await navigator.share(data); }
      else {
        await navigator.clipboard.writeText(location.href);
        toast(t('nav.copied'));
      }
    } catch (e) {}
  }
  const shareBtn = document.getElementById('shareBtn');
  if (shareBtn) shareBtn.addEventListener('click', sharePage);
  const footShare = document.getElementById('footShare');
  if (footShare) footShare.addEventListener('click', sharePage);

  /* ---------- Contact dialog ---------- */
  const contactSheet = document.getElementById('contactSheet');
  const contactForm = document.getElementById('contactForm');
  const contactStatus = document.getElementById('contactStatus');
  const cfSend = document.getElementById('cfSend');

  function closeContact(){ if (contactSheet) contactSheet.hidden = true; }
  document.querySelectorAll('[data-contact-open]').forEach(btn => btn.addEventListener('click', () => {
    if (!contactSheet) return;
    contactStatus.hidden = true; contactStatus.textContent = '';
    contactStatus.className = 'cStatus';
    contactSheet.hidden = false;
    const n = document.getElementById('cfName'); if (n) n.focus();
  }));
  document.querySelectorAll('[data-close-contact]').forEach(el => el.addEventListener('click', closeContact));
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && contactSheet && !contactSheet.hidden) closeContact(); });

  if (contactForm) contactForm.addEventListener('submit', async ev => {
    ev.preventDefault();
    if (cfSend.disabled) return;
    const status = (msg, ok) => {
      contactStatus.hidden = false;
      contactStatus.textContent = msg;
      contactStatus.className = 'cStatus ' + (ok ? 'ok' : 'err');
    };
    const name = document.getElementById('cfName').value.trim();
    const email = document.getElementById('cfEmail').value.trim();
    const message = document.getElementById('cfMessage').value.trim();
    if (!name) { status(t('contact.errName'), false); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { status(t('contact.errEmail'), false); return; }
    if (message.length < 10) { status(t('contact.errMessage'), false); return; }
    cfSend.disabled = true;
    const sendLabel = cfSend.querySelector('span');
    const oldLabel = sendLabel ? sendLabel.textContent : '';
    if (sendLabel) sendLabel.textContent = t('contact.sending');
    try {
      const body = new URLSearchParams({
        name, email, message,
        // Honeypot: bots fill hidden fields, humans never see this input.
        website: document.querySelector('#contactForm [name="website"]').value || ''
      });
      const res = await fetch('https://jctansg.alwaysdata.net/contact/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
        body
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) {
        contactForm.reset();
        status(t('contact.success'), true);
        setTimeout(closeContact, 2200);
      } else {
        status(t('contact.error'), false);
      }
    } catch (e) {
      status(t('contact.error'), false);
    } finally {
      cfSend.disabled = false;
      if (sendLabel) sendLabel.textContent = oldLabel;
    }
  });


  $('#toggleKey').addEventListener('click', () => {
    const k = $('#cfgKey');
    const show = k.type === 'password';
    k.type = show ? 'text' : 'password';
    $('#toggleKey').textContent = show ? t('settings.hide') : t('settings.show');
  });
  $('#cfgUrl').addEventListener('input', updateResolved);
  $('#cfgTemp').addEventListener('input', (e) => { $('#cfgTempVal').textContent = Number(e.target.value).toFixed(2); });
  $('#fetchModels').addEventListener('click', fetchModels);
  $('#testConn').addEventListener('click', testConnection);
  $('#modelChips').addEventListener('click', (e) => {
    const b = e.target.closest('[data-model]');
    if(!b) return;
    $('#cfgModel').value = b.dataset.model;
    setTest(t('settings.using', { model: b.dataset.model }), 'ok');
  });
  $('#settingsForm').addEventListener('submit', (e) => {
    e.preventDefault();
    S.cfg = readSettingsForm();
    save();
    paintStatus();
    closeSettings();
    toast(t('settings.saved'));
    if(S.photo && !S.a.trim()) toast(t('settings.tapRun', { run: t(MODES[S.mode].run) }));
  });
  document.addEventListener('keydown', (e) => {
    if(e.key === 'Escape'){
      if(!$('#lightbox').hidden) closeLightbox();
      else if(!$('#settingsSheet').hidden) closeSettings();
    }
  });
}

function copyText(text){
  const tx = String(text || '').trim();
  if(!tx){ toast(t('toast.nothingToCopy')); return; }
  navigator.clipboard.writeText(tx).then(
    () => toast(t('toast.copied')),
    () => toast(t('toast.copyFail'))
  );
}

/* ------------------------------------------------------------------ *
 * Boot
 * ------------------------------------------------------------------ */
load();
applyTheme();
wire();
renderSetup();

if(S.photo && S.a.trim()){
  renderResult();
  showView('result');
} else {
  showView('setup');
}

})();
