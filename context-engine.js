'use strict';

const fs = require('node:fs');
const path = require('node:path');

const MAX_HISTORY_PER_CONVERSATION = 8;
const MAX_CONVERSATIONS = 24;
const MAX_PROFILE_SIGNALS = 32;
const DEVELOPER_TERMS = new Set([
  'react', 'next.js', 'nextjs', 'typescript', 'javascript', 'python', 'rust',
  'electron', 'node.js', 'postgres', 'sql', 'docker', 'api', 'oauth', 'css',
  'git', 'mcp', 'swiftui', 'code', 'coding',
]);
const PROJECT_DISCOVERY_RE = /\b(?:project ideas?|projects? to build|project inspiration|open.source projects?|new project|find.{0,35}projects?|great projects?)\b/i;
const PROJECT_META_TERMS = new Set(['project', 'projects', 'idea', 'ideas', 'great', 'personal', 'inspiration', 'source', 'totally']);

// Normalize common spoken/casual variants into crisp YouTube-searchable terms
const PHRASE_ALIASES = [
  [/\bapple\s+liquid\s+glass\b/gi, 'liquid glass apple'],
  [/\bweb\s+designing\b/gi, 'web design'],
  [/\bui\s+refinements?\b/gi, 'ui design'],
  [/\brefine\s+(?:the\s+)?ui\b/gi, 'ui design'],
  [/\bui\s+polish\b/gi, 'ui design'],
  [/\bminimalist\s+ui\b/gi, 'minimal ui'],
  [/\bdoom\s*scrolling\b/gi, 'doom scrolling'],
  [/\bdoing\s+scrolling\b/gi, 'doom scrolling'],
  [/\bsmart\s+fits?\b/gi, 'smart feed'],
  [/\bfloating\s+mini[\s-]?player\b/gi, 'floating mini player'],
  [/\bdesktop\s+app\b/gi, 'electron desktop app'],
  [/\byoutube\s+companion\b/gi, 'youtube mini player'],
  [/\bai\s+coding\b/gi, 'ai coding'],
  [/\bclaude\s+code\b/gi, 'claude code'],
  [/\bvibe\s+coding\b/gi, 'vibe coding'],
  [/\bglass\s+morphism\b/gi, 'glassmorphism'],
];

// High-signal multi-word phrases preserved intact before tokenization
const PHRASE_PATTERNS = [
  'liquid glass',
  'apple design',
  'dynamic island',
  'web design',
  'ui design',
  'ux design',
  'minimal ui',
  'product design',
  'motion design',
  'design system',
  'glassmorphism',
  'spring animation',
  'scroll animation',
  'scroll driven',
  'css grid',
  'backdrop filter',
  'floating window',
  'floating mini player',
  'mini player',
  'youtube mini player',
  'youtube api',
  'youtube data api',
  'google oauth',
  'oauth pkce',
  'electron desktop app',
  'context engine',
  'ai coding',
  'claude code',
  'vibe coding',
  'smart feed',
  'doom scrolling',
  'machine learning',
  'system design',
  'state management',
  'server components',
  'app router',
  'next.js',
  'nextjs',
  'react hooks',
  'tailwind css',
  'node.js',
  'rest api',
  'graphql api',
  'sql query',
  'postgres index',
  'vector database',
  'unit test',
  'dark mode',
  'light mode',
  'micro interactions',
  'keyboard shortcut',
  'voice to text',
  'speech to text',
];

// Domain boosters help pick real watchable YouTube topics over stray verbs
const TOPIC_BOOST = new Map([
  // Design & Frontend
  ['liquid glass', 3.4],
  ['apple design', 3.2],
  ['dynamic island', 3.1],
  ['web design', 3.0],
  ['ui design', 3.0],
  ['ux design', 2.8],
  ['motion design', 2.8],
  ['design system', 2.7],
  ['glassmorphism', 2.8],
  ['minimal ui', 2.7],
  ['spring animation', 2.8],
  ['backdrop filter', 2.5],
  ['floating mini player', 2.8],
  ['youtube mini player', 2.7],
  ['electron desktop app', 2.7],
  ['context engine', 2.5],
  ['ai coding', 2.6],
  ['claude code', 2.6],
  ['vibe coding', 2.5],
  ['dark mode', 2.0],
  ['typography', 2.6],
  ['animation', 2.2],
  ['vibrancy', 2.3],
  ['electron', 2.5],
  ['macos', 2.3],
  ['swiftui', 2.6],
  ['swift', 2.3],
  ['ios', 2.1],
  ['figma', 2.7],
  ['framer', 2.6],
  ['gsap', 2.6],
  ['threejs', 2.6],
  ['three.js', 2.6],
  ['css', 2.3],
  ['html', 1.8],
  ['react', 2.5],
  ['next.js', 2.6],
  ['nextjs', 2.6],
  ['tailwind', 2.5],
  ['vue', 2.3],
  ['svelte', 2.4],
  ['ui', 2.1],
  ['ux', 2.1],
  ['design', 2.0],
  // Backend / Systems / AI
  ['oauth', 2.4],
  ['pkce', 2.3],
  ['youtube', 1.9],
  ['api', 1.9],
  ['typescript', 2.4],
  ['javascript', 2.2],
  ['python', 2.3],
  ['rust', 2.5],
  ['golang', 2.4],
  ['docker', 2.4],
  ['kubernetes', 2.5],
  ['postgres', 2.5],
  ['postgresql', 2.5],
  ['supabase', 2.4],
  ['sqlite', 2.3],
  ['redis', 2.4],
  ['sql', 2.2],
  ['graphql', 2.4],
  ['bigquery', 2.4],
  ['spark', 2.3],
  ['dbt', 2.3],
  ['hydration', 2.6],
  ['performance', 2.0],
  ['accessibility', 2.3],
  ['auth', 2.0],
  ['security', 2.0],
  ['regex', 2.2],
  ['git', 1.9],
  ['mcp', 2.2],
  ['llm', 2.3],
  ['agent', 1.9],
  ['agents', 1.9],
  ['shader', 2.6],
  ['shaders', 2.6],
  ['webgl', 2.5],
]);

// Broad conversational / voice-to-text noise words
const NOISE_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'if', 'then', 'else', 'when', 'at',
  'by', 'for', 'with', 'about', 'against', 'between', 'into', 'through',
  'during', 'before', 'after', 'above', 'below', 'to', 'from', 'up', 'down',
  'in', 'out', 'on', 'off', 'over', 'under', 'again', 'further', 'once',
  'here', 'there', 'where', 'why', 'how', 'all', 'any', 'both', 'each',
  'few', 'more', 'most', 'other', 'some', 'such', 'no', 'nor', 'not', 'only',
  'own', 'same', 'so', 'than', 'too', 'very', 's', 't', 'can', 'will', 'just',
  'don', 'should', 'now', 'is', 'am', 'are', 'was', 'were', 'be', 'been',
  'being', 'have', 'has', 'had', 'do', 'does', 'did', 'it', 'its', 'this',
  'that', 'these', 'those', 'my', 'your', 'our', 'their', 'me', 'you', 'us',
  'them', 'we', 'i', 'also', 'need', 'want', 'use', 'using', 'used', 'like',
  'look', 'looking', 'check', 'run', 'file', 'files', 'code', 'app', 'please',
  'hey', 'hi', 'hello', 'ok', 'okay', 'sure', 'right', 'thing', 'things',
  'stuff', 'issue', 'problem', 'work', 'working', 'works', 'make', 'really',
  'something', 'example', 'maybe', 'currently', 'totally', 'different', 'mean',
  'know', 'started', 'talking', 'chatting', 'building', 'feels', 'feel',
  'better', 'instead', 'actually', 'basically', 'literally', 'pretty', 'kind',
  'sort', 'idea', 'option', 'options', 'one', 'two', 'three', 'first', 'second',
  'last', 'less', 'much', 'many', 'even', 'still', 'well', 'yeah', 'yes', 'yep',
  'nope', 'great', 'nice', 'cool', 'good', 'bad', 'awesome', 'thanks', 'thank',
  'show', 'give', 'tell', 'explain', 'help', 'try', 'keep', 'turn', 'move',
  'put', 'get', 'got', 'go', 'going', 'goes', 'back', 'come', 'came', 'let',
  'lets', 'able', 'would', 'could', 'might', 'must', 'seem', 'seems', 'way',
  'time', 'part', 'bit', 'little', 'big', 'small', 'new', 'old', 'next',
  'prev', 'previous', 'current', 'wait', 'start', 'stop', 'open', 'close',
  'add', 'added', 'adding', 'fix', 'fixed', 'fixing', 'build', 'built',
  'create', 'created', 'creating', 'update', 'updated', 'updating', 'change',
  'changed', 'changing', 'refine', 'refined', 'refining', 'improve', 'improved',
  'improving', 'modify', 'write', 'wrote', 'writing', 'read', 'reading',
  'find', 'search', 'searching', 'video', 'videos', 'relevant', 'content',
  'smart', 'context', 'contact', 'suggestion', 'suggestions', 'prompt',
  'prompts', 'user', 'users', 'words', 'word', 'filter', 'vote', 'developing',
  'developer', 'dev', 'output', 'pop', 'popped', 'popping', 'active', 'window',
  'determined', 'feels', 'mimic', 'add', 'save', 'saved', 'saving', 'connect',
  'connected', 'done', 'ready', 'please', 'can', 'without', 'already', 'too',
  'very', 'much', 'also', 'just', 'like', 'know', 'what', 'which', 'who',
  'whom', 'whose', 'because', 'while', 'until', 'since', 'though', 'although',
  'whether', 'either', 'neither', 'every', 'everyone', 'anything', 'nothing',
  'everything', 'someone', 'anyone', 'still', 'again', 'always', 'never',
  'ever', 'often', 'sometimes', 'maybe', 'probably', 'definitely', 'certainly',
  'already', 'yet', 'soon', 'later', 'today', 'now', 'then', 'here', 'there',
  'clean', 'cleaner', 'simpler', 'faster', 'slower', 'nicer', 'looks', 'tiny',
  'huge', 'mvp', 'car', 'steam', 'dishwasher', 'opetion', 'connedct', 'versiotifca', 'compelteed',
  'stools', 'stool', 'tool', 'tools', 'fits', 'doing', 'continue', 'left', 'session',
  'particular', 'talking', 'query', 'suggest', 'latest', 'concept', 'whether', 'make',
  'playing', 'start', 'working', 'where', 'already', 'something',
  'optimize', 'optimizing', 'enhance', 'enhancing', 'scalable',
]);

// High-level domain inference when terms span multiple prompts
const DOMAIN_HINTS = [
  {
    name: 'design',
    triggers: ['liquid glass', 'apple design', 'dynamic island', 'ui design', 'web design', 'design system', 'figma', 'typography', 'animation', 'vibrancy', 'glassmorphism', 'dark mode', 'ui', 'ux', 'design'],
    suffix: 'ui design',
  },
  {
    name: 'frontend',
    triggers: ['react', 'next.js', 'nextjs', 'vue', 'svelte', 'tailwind', 'css', 'css grid', 'backdrop filter', 'html', 'hydration', 'framer', 'gsap', 'threejs', 'three.js', 'shader', 'shaders', 'webgl'],
    suffix: 'tutorial',
  },
  {
    name: 'backend',
    triggers: ['postgres', 'postgresql', 'sql', 'sqlite', 'redis', 'supabase', 'docker', 'kubernetes', 'oauth', 'pkce', 'rest api', 'graphql', 'api', 'node.js'],
    suffix: 'explained',
  },
  {
    name: 'desktop',
    triggers: ['electron', 'swiftui', 'swift', 'macos', 'floating window'],
    suffix: 'tips',
  },
];

// Clean raw user text of code blocks, paths, URLs, tags, and normalize casual variants
function cleanPromptText(raw) {
  if (typeof raw !== 'string') return '';
  let text = raw
    .replace(/<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>/i, '$1')
    .replace(/<ADDITIONAL_METADATA>[\s\S]*?<\/ADDITIONAL_METADATA>/gi, ' ')
    .replace(/<USER_SETTINGS_CHANGE>[\s\S]*?<\/USER_SETTINGS_CHANGE>/gi, ' ')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, ' $1 ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/(?:\/[\w.-]+){2,}/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  for (const [pattern, replacement] of PHRASE_ALIASES) {
    text = text.replace(pattern, replacement);
  }
  return text.replace(/\s+/g, ' ').trim();
}

function readWorkspaceHints(cwd) {
  if (typeof cwd !== 'string' || !cwd.trim()) return [];
  const hints = [];
  const folder = path.basename(cwd).replace(/[-_]+/g, ' ');
  for (const cand of extractCandidates(folder)) {
    hints.push(cand);
  }
  try {
    const pkgPath = path.join(cwd, 'package.json');
    if (fs.existsSync(pkgPath)) {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
      if (pkg && typeof pkg.description === 'string') {
        for (const cand of extractCandidates(cleanPromptText(pkg.description))) {
          hints.push(cand);
        }
      }
      const deps = {
        ...(pkg && pkg.dependencies ? pkg.dependencies : {}),
        ...(pkg && pkg.devDependencies ? pkg.devDependencies : {}),
      };
      for (const depName of Object.keys(deps).slice(0, 12)) {
        const cleanDep = normalizeToken(depName.replace(/^@[^/]+\//, ''));
        if (TOPIC_BOOST.has(cleanDep)) {
          hints.push({ term: cleanDep, isPhrase: false });
        }
      }
    }
  } catch {
    // Non-fatal: ignore unreadable workspace metadata
  }
  return hints;
}

function normalizeToken(token) {
  return token
    .toLowerCase()
    .replace(/^[^a-z0-9+#]+|[^a-z0-9+#]+$/g, '');
}

function extractCandidates(cleanedText) {
  if (!cleanedText) return [];
  const lower = cleanedText.toLowerCase();
  const found = [];
  let residual = lower;

  // Extract recognized multi-word phrases first so they stay intact
  for (const phrase of PHRASE_PATTERNS) {
    const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`\\b${escaped}\\b`, 'gi');
    if (regex.test(residual)) {
      found.push({ term: phrase, isPhrase: true });
      residual = residual.replace(regex, ' ');
    }
  }

  const tokens = residual
    .replace(/[^a-z0-9+#.\-\s]/g, ' ')
    .split(/\s+/)
    .map(normalizeToken)
    .filter((w) => w.length >= 2 && !NOISE_WORDS.has(w) && !/^\d+$/.test(w));

  for (const token of tokens) {
    if (token === 'waitplay' || token === 'agy' || token === 'antigravity') continue;
    found.push({ term: token, isPhrase: false });
  }

  return found;
}

function inferDomain(scoreMap) {
  let best = null;
  let bestScore = 0;

  for (const domain of DOMAIN_HINTS) {
    let total = 0;
    for (const trig of domain.triggers) {
      if (scoreMap.has(trig)) {
        total += scoreMap.get(trig);
      }
    }
    if (total > bestScore) {
      bestScore = total;
      best = domain;
    }
  }
  return bestScore >= 2 ? best : null;
}

function tokenSetFromQuery(query) {
  return new Set(
    String(query || '')
      .toLowerCase()
      .split(/\s+/)
      .map((t) => t.trim())
      .filter((t) => t.length >= 2)
  );
}

/**
 * Returns true if two queries describe essentially the same topic,
 * so WaitPlay doesn't yank you out of a great video mid-watch on minor follow-ups.
 */
function isSameTopic(prevQuery, nextQuery) {
  const a = tokenSetFromQuery(prevQuery);
  const b = tokenSetFromQuery(nextQuery);
  if (a.size === 0 || b.size === 0) return false;
  let overlap = 0;
  for (const t of a) {
    if (b.has(t)) overlap += 1;
  }
  const union = a.size + b.size - overlap;
  return union > 0 && overlap / union >= 0.5;
}

class SmartContextEngine {
  constructor(userDataPath) {
    this.storePath = userDataPath ? path.join(userDataPath, 'waitplay-context.json') : null;
    this.store = this._load();
    this.workspaceHintsCache = new Map();
  }

  _getWorkspaceHints(cwd) {
    if (!cwd) return [];
    const cached = this.workspaceHintsCache.get(cwd);
    if (cached && Date.now() - cached.at < 60_000) return cached.hints;
    const hints = readWorkspaceHints(cwd);
    this.workspaceHintsCache.delete(cwd);
    this.workspaceHintsCache.set(cwd, { at: Date.now(), hints });
    if (this.workspaceHintsCache.size > 16) {
      this.workspaceHintsCache.delete(this.workspaceHintsCache.keys().next().value);
    }
    return hints;
  }

  _load() {
  if (!this.storePath) return { conversations: {}, lastConversationId: '', profileSignals: [] };
    try {
      const raw = fs.readFileSync(this.storePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && parsed.conversations) {
        return {
          conversations: parsed.conversations,
          lastConversationId: typeof parsed.lastConversationId === 'string' ? parsed.lastConversationId : '',
          profileSignals: Array.isArray(parsed.profileSignals) ? parsed.profileSignals.slice(-MAX_PROFILE_SIGNALS) : [],
        };
      }
    } catch {
      // Fresh state
    }
    return { conversations: {}, lastConversationId: '', profileSignals: [] };
  }

  _save() {
    if (!this.storePath) return;
    try {
      fs.mkdirSync(path.dirname(this.storePath), { recursive: true });
      fs.writeFileSync(this.storePath, JSON.stringify(this.store, null, 2), 'utf8');
    } catch {
      // Non-fatal
    }
  }

  _getConversationKey(conversationId) {
    const id = typeof conversationId === 'string' ? conversationId.trim() : '';
    return id || 'default';
  }

  /**
   * Record a new prompt (and optional recent history seeded from caller),
   * then compute a concise, context-aware YouTube search query from the
   * last few prompts in the conversation.
   */
  ingest({ prompt = '', conversationId = '', recentPrompts = [], cwd = '' } = {}) {
    const key = this._getConversationKey(conversationId);
    const existing = Array.isArray(this.store.conversations[key])
      ? this.store.conversations[key]
      : [];

    // Merge caller-supplied recent prompts (deduplicated) so session history stays fresh
    const merged = [...existing];
    if (Array.isArray(recentPrompts) && recentPrompts.length > 0) {
      const seenTexts = new Set(merged.map((m) => m.text));
      const newOnes = [];
      for (const rp of recentPrompts.slice(-MAX_HISTORY_PER_CONVERSATION)) {
        const clean = cleanPromptText(rp);
        if (clean && !seenTexts.has(clean)) {
          seenTexts.add(clean);
          newOnes.push({ text: clean, ts: Date.now() });
        }
      }
      if (newOnes.length > 0) {
        if (merged.length === 0) {
          merged.push(...newOnes);
        } else {
          merged.push(...newOnes.slice(-3));
        }
      }
    }

    const cleanedCurrent = cleanPromptText(prompt);
    const currentCandidates = extractCandidates(cleanedCurrent);
    if (cleanedCurrent) {
      const terms = [...new Set(currentCandidates.map((candidate) => candidate.term))].slice(0, 8);
      this.store.profileSignals = [...(this.store.profileSignals || []), {
        terms,
        developer: terms.some((term) => DEVELOPER_TERMS.has(term)),
        ts: Date.now(),
      }].slice(-MAX_PROFILE_SIGNALS);
    }
    if (cleanedCurrent) {
      const last = merged[merged.length - 1];
      if (!last || last.text !== cleanedCurrent) {
        merged.push({ text: cleanedCurrent, ts: Date.now() });
      }
    }

    // Keep rolling window of last 8 prompts
    const history = merged.slice(-MAX_HISTORY_PER_CONVERSATION);
    this.store.conversations[key] = history;
    this.store.lastConversationId = key;

    // Prune oldest conversation buckets
    const keys = Object.keys(this.store.conversations);
    if (keys.length > MAX_CONVERSATIONS) {
      for (const oldKey of keys.slice(0, keys.length - MAX_CONVERSATIONS)) {
        delete this.store.conversations[oldKey];
      }
    }

    // A clear new topic should not inherit high-scoring terms from old prompts.
    // Short follow-ups still borrow the previous topic.
    const recentHistory = history.slice(-6).reverse();
    const currentTerms = new Set(currentCandidates.map((candidate) => candidate.term));
    const previousTerms = new Set(extractCandidates(recentHistory[1]?.text || '').map((candidate) => candidate.term));
    const explicitTopicSwitch = currentTerms.size >= 2 && previousTerms.size > 0 &&
      ![...currentTerms].some((term) => previousTerms.has(term));
    const windowPrompts = explicitTopicSwitch ? recentHistory.slice(0, 1) : recentHistory;
    if (explicitTopicSwitch) this.store.conversations[key] = history.slice(-1);
    this._save();
    const isVagueCurrent = currentCandidates.length <= 1;
    const weights = isVagueCurrent
      ? [1.1, 2.5, 1.9, 1.4, 1.0, 0.75] // vague follow-up leans heavily on session context!
      : [2.8, 1.85, 1.35, 1.0, 0.75, 0.55];

    const scores = new Map();
    const firstSeen = new Map();
    let order = 0;

    for (let i = 0; i < windowPrompts.length; i += 1) {
      const entry = windowPrompts[i];
      const baseWeight = weights[i] || 0.5;
      const candidates = extractCandidates(entry.text);

      // Deduplicate within a single prompt so repeated filler doesn't dominate
      const seenInPrompt = new Set();
      for (const cand of candidates) {
        if (seenInPrompt.has(cand.term)) continue;
        seenInPrompt.add(cand.term);

        const boost = TOPIC_BOOST.get(cand.term) || (cand.isPhrase ? 2.5 : 1.0);
        const totalAdd = baseWeight * boost;
        scores.set(cand.term, (scores.get(cand.term) || 0) + totalAdd);
        if (!firstSeen.has(cand.term)) {
          firstSeen.set(cand.term, order);
          order += 1;
        }
      }
    }

    // Add gentle workspace/project context cues (helps when talking about "this tool")
    const workspaceHints = this._getWorkspaceHints(cwd);
    const seenWorkspace = new Set();
    for (const cand of workspaceHints) {
      if (currentTerms.size >= 2) break;
      if (seenWorkspace.has(cand.term)) continue;
      seenWorkspace.add(cand.term);
      const boost = TOPIC_BOOST.get(cand.term) || (cand.isPhrase ? 1.8 : 0.9);
      const addWeight = scores.size === 0 ? 1.4 * boost : 0.45 * boost;
      scores.set(cand.term, (scores.get(cand.term) || 0) + addWeight);
      if (!firstSeen.has(cand.term)) {
        firstSeen.set(cand.term, order);
        order += 1;
      }
    }

    const ranked = [...scores.entries()]
      .sort((a, b) => {
        if (b[1] !== a[1]) return b[1] - a[1];
        return (firstSeen.get(a[0]) || 0) - (firstSeen.get(b[0]) || 0);
      })
      .map(([term]) => term);

    const profileSignals = this.store.profileSignals || [];
    const developerEvidence = profileSignals.slice(-12).filter((signal) => signal.developer).length;
    const persona = {
      technicalDepth: developerEvidence >= 2 ? 'developer' : 'general',
      interests: [...new Set(profileSignals.slice(-12).reverse()
        .flatMap((signal) => Array.isArray(signal.terms) ? signal.terms : []))]
        .filter((term) => TOPIC_BOOST.has(term))
        .slice(0, 4),
    };

    const buildQueryFromTerms = (terms, maxWords = 4) => {
      const chosen = [];
      const usedWords = new Set();
      for (const term of terms) {
        const parts = term.split(/\s+/);
        if (parts.every((p) => usedWords.has(p))) continue;
        // Prefer a complete phrase over a shorter term already chosen from it.
        for (let i = chosen.length - 1; i >= 0; i -= 1) {
          if (chosen[i] !== term && parts.includes(chosen[i])) chosen.splice(i, 1);
        }
        chosen.push(term);
        usedWords.clear();
        for (const word of chosen.flatMap((item) => item.split(/\s+/))) usedWords.add(word);
        if (usedWords.size >= maxWords || chosen.length >= 3) break;
      }
      return { text: chosen.join(' ').trim(), wordCount: usedWords.size };
    };

    const domain = inferDomain(scores);
    const primary = buildQueryFromTerms(ranked, 4);
    let query = primary.text;

    if (!query) {
      query = domain ? `${domain.name} tips` : 'software engineering tips';
    } else if (domain && primary.wordCount <= 2 && !query.includes(domain.suffix.split(' ')[0])) {
      query = `${query} ${domain.suffix}`;
    }
    const projectDiscovery = PROJECT_DISCOVERY_RE.test(cleanedCurrent);
    if (projectDiscovery) {
      const promptTopic = currentCandidates.map((candidate) => candidate.term)
        .filter((term) => !PROJECT_META_TERMS.has(term));
      const workspaceTopic = workspaceHints.map((hint) => hint.term);
      const topic = buildQueryFromTerms(
        promptTopic.length > 0 ? promptTopic : persona.interests.length > 0 ? persona.interests : workspaceTopic,
        3
      ).text || 'software';
      query = `${topic} project ideas`;
    }

    // Build up to 3 distinct session suggestion chips for one-click exploring
    const suggestions = [query];
    const addSuggestion = (candidate) => {
      const clean = String(candidate || '').trim();
      if (!clean) return;
      if (suggestions.some((s) => isSameTopic(s, clean))) return;
      if (suggestions.length < 3) suggestions.push(clean);
    };

    if (persona.technicalDepth === 'developer' && !projectDiscovery) {
      addSuggestion(`${ranked[0] || primary.text || query} advanced patterns`);
    } else if (projectDiscovery) {
      addSuggestion(`${persona.interests[0] || 'software'} open source projects`);
    }

    // Suggestion 2: secondary distinct concepts from the session
    const primaryWords = tokenSetFromQuery(query);
    const secondaryTerms = ranked.filter((t) => {
      const parts = t.split(/\s+/);
      return parts.some((p) => !primaryWords.has(p));
    });
    if (secondaryTerms.length > 0) {
      const sec = buildQueryFromTerms(secondaryTerms, 3);
      if (sec.text) {
        addSuggestion(
          domain && sec.wordCount <= 2 && !sec.text.includes(domain.suffix.split(' ')[0])
            ? `${sec.text} ${domain.suffix}`
            : sec.text
        );
      }
    }

    // Suggestion 3: broader project/workspace angle (e.g. "electron mini player")
    if (workspaceHints.length > 0) {
      const wsTerms = workspaceHints.map((h) => h.term);
      const ws = buildQueryFromTerms(wsTerms, 3);
      if (ws.text) addSuggestion(ws.text);
    }

    if (domain && suggestions.length < 3) {
      addSuggestion(`${ranked[0] || domain.name} ${domain.suffix}`);
    }

    return {
      query,
      suggestions,
      topic: domain ? domain.name : 'general',
      usedPromptCount: windowPrompts.length,
      persona,
      intent: projectDiscovery ? 'project-discovery' : 'topic',
    };
  }
}

module.exports = {
  SmartContextEngine,
  isSameTopic,
  cleanPromptText,
};
