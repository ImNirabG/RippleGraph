import type { ClusterSummaryItem, GraphPayload } from '@/lib/analyzer/types';

/**
 * Completely optional architectural cluster summary powered by Gemini.
 * Only executes when GEMINI_API_KEY is explicitly configured; returns null otherwise.
 * RippleGraph operates 100% deterministically without this key.
 */
export async function generateOptionalClusterSummary(
  owner: string,
  repo: string,
  graph: GraphPayload
): Promise<ClusterSummaryItem[] | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || graph.nodes.length === 0) {
    return null;
  }

  const directoryGroups = new Map<string, string[]>();
  for (const node of graph.nodes) {
    const topDir = node.directory.split('/').slice(0, 2).join('/') || '/';
    const list = directoryGroups.get(topDir) ?? [];
    list.push(node.path);
    directoryGroups.set(topDir, list);
  }

  const compactSummary = {
    repo: `${owner}/${repo}`,
    fileCount: graph.summary.fileCount,
    edgeCount: graph.summary.edgeCount,
    cycleCount: graph.summary.cycleCount,
    hotspots: graph.hotspots.slice(0, 8),
    directories: Array.from(directoryGroups.entries())
      .sort((a, b) => b[1].length - a[1].length)
      .slice(0, 8)
      .map(([dir, files]) => ({ dir, count: files.length, sample: files.slice(0, 4) })),
  };

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5_000);

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text:
                    'Summarize the top 3 architectural clusters of this codebase strictly from the JSON telemetry below. Return ONLY a JSON array of objects with keys: clusterName (string), description (1 concise sentence, no emojis), keyFiles (string[] of 1-3 exact file paths from the input).\n\n' +
                    JSON.stringify(compactSummary),
                },
              ],
            },
          ],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.1,
          },
        }),
      }
    );

    clearTimeout(timeout);
    if (!response.ok) return null;

    const payload = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) return null;

    const parsed = JSON.parse(rawText) as unknown;
    if (!Array.isArray(parsed)) return null;

    const validPaths = new Set(graph.nodes.map((n) => n.path));
    return parsed
      .slice(0, 4)
      .filter(
        (item): item is ClusterSummaryItem =>
          typeof item === 'object' &&
          item !== null &&
          typeof (item as ClusterSummaryItem).clusterName === 'string' &&
          typeof (item as ClusterSummaryItem).description === 'string' &&
          Array.isArray((item as ClusterSummaryItem).keyFiles)
      )
      .map((item) => ({
        clusterName: item.clusterName.slice(0, 48),
        description: item.description.slice(0, 180),
        keyFiles: item.keyFiles.filter((f) => validPaths.has(f)).slice(0, 3),
      }));
  } catch {
    return null;
  }
}
