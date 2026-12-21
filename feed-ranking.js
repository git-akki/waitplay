'use strict';

function words(value) {
  return String(value || '').toLowerCase().match(/[a-z0-9+#]+/g) || [];
}

function refineSearchTopic(query) {
  return String(query || '')
    .replace(/\bsmart feed\b/gi, 'personalized app feed')
    .replace(/\b(as|this|that)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function rankFeedByRelevance(items, query) {
  if (!Array.isArray(items)) return [];
  const queryWords = [...new Set(words(query).filter((word) => word.length >= 2))];
  if (queryWords.length === 0) return items.map((item) => ({ item, relevance: 0 }));

  const queryPhrase = queryWords.join(' ');
  return items.map((item, idx) => {
    const title = words(item?.title);
    const channel = words(item?.channelTitle);
    const titleSet = new Set(title);
    const channelSet = new Set(channel);
    let relevance = 0;
    for (const word of queryWords) {
      if (titleSet.has(word)) relevance += 3;
      else if (channelSet.has(word)) relevance += 1;
    }
    if (queryWords.length > 1 && title.join(' ').includes(queryPhrase)) relevance += 4;
    return { item, relevance, idx };
  }).sort((a, b) => b.relevance - a.relevance || a.idx - b.idx);
}

function selectSmartMatches(items, query) {
  const ranked = rankFeedByRelevance(items, query);
  const best = ranked[0]?.relevance || 0;
  if (best === 0) return [];
  const threshold = best >= 6 ? Math.max(3, Math.min(6, best * 0.45)) : best;
  const distinctive = words(query).filter((word) =>
    !['smart', 'feed', 'design', 'tips', 'tutorial', 'video', 'videos', 'shorts', 'project', 'ideas'].includes(word)
  );
  const softwareTerms = new Set([
    'app', 'apps', 'software', 'system', 'algorithm', 'ranking', 'recommendation',
    'personalized', 'personalization', 'instagram', 'social', 'product', 'ui', 'ux',
  ]);
  const softwareQuery = words(query).some((word) => softwareTerms.has(word));
  return ranked.filter((entry) => {
    if (entry.relevance < threshold) return false;
    if (!distinctive.length) return true;
    const titleWords = new Set(words(entry.item?.title));
    return distinctive.some((word) => titleWords.has(word)) ||
      (softwareQuery && [...titleWords].some((word) => softwareTerms.has(word)));
  });
}

if (typeof module !== 'undefined' && module.exports) module.exports = { rankFeedByRelevance, refineSearchTopic, selectSmartMatches };
if (typeof window !== 'undefined') window.WaitPlayRanking = { rankFeedByRelevance, refineSearchTopic, selectSmartMatches };
