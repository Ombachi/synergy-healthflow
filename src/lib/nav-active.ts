/**
 * Picks the menu link that matches the open page. Links may carry a query (for example
 * "/attendance?view=team"); the link whose query matches the most parameters wins, so a plain
 * "/attendance" link is not highlighted while its "?view=team" twin is open.
 */
export function activeNavUrl(urls: readonly string[], pathname: string, search: string): string | null {
  const current = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  let best: string | null = null;
  let bestScore = -1;
  for (const url of urls) {
    const [path, query] = url.split("?");
    if (path !== pathname) continue;
    const wanted = Array.from(new URLSearchParams(query ?? "").entries());
    if (!wanted.every(([key, value]) => current.get(key) === value)) continue;
    if (wanted.length > bestScore) { best = url; bestScore = wanted.length; }
  }
  return best;
}
