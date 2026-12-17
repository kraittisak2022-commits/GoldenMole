const THAI_CHAR_RE = /[\u0e00-\u0e7f]/;
const MAX_TEXTS_PER_REQUEST = 80;
const CONCURRENCY = 6;
const UPSTREAM_TIMEOUT_MS = 6000;

interface TranslateRequestBody {
  texts?: unknown;
}

function extractGoogleTranslatedText(payload: unknown): string {
  if (!Array.isArray(payload) || !Array.isArray(payload[0])) return '';
  const segments = payload[0] as unknown[];
  const parts: string[] = [];
  for (const seg of segments) {
    if (Array.isArray(seg) && typeof seg[0] === 'string') {
      parts.push(seg[0]);
    }
  }
  return parts.join('').trim();
}

async function translateSingleThaiToZh(text: string): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    const url = new URL('https://translate.googleapis.com/translate_a/single');
    url.searchParams.set('client', 'gtx');
    url.searchParams.set('sl', 'th');
    url.searchParams.set('tl', 'zh-CN');
    url.searchParams.set('dt', 't');
    url.searchParams.set('q', text);

    const res = await fetch(url.toString(), {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) return '';
    const json = (await res.json()) as unknown;
    return extractGoogleTranslatedText(json);
  } catch {
    return '';
  } finally {
    clearTimeout(timer);
  }
}

export async function POST(request: Request): Promise<Response> {
  let body: TranslateRequestBody;
  try {
    body = (await request.json()) as TranslateRequestBody;
  } catch {
    return new Response(JSON.stringify({ error: 'invalid_json', translations: {} }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const rawList = Array.isArray(body?.texts) ? body.texts : [];
  const uniqueTexts = Array.from(
    new Set(
      rawList
        .filter((item): item is string => typeof item === 'string')
        .map((s) => s.trim().replace(/\s+/g, ' '))
        .filter((s) => s.length > 0 && s.length <= 500 && THAI_CHAR_RE.test(s)),
    ),
  ).slice(0, MAX_TEXTS_PER_REQUEST);

  const translations: Record<string, string> = {};
  for (let i = 0; i < uniqueTexts.length; i += CONCURRENCY) {
    const batch = uniqueTexts.slice(i, i + CONCURRENCY);
    const results = await Promise.all(
      batch.map(async (text) => ({
        text,
        zh: await translateSingleThaiToZh(text),
      })),
    );
    for (const { text, zh } of results) {
      if (zh) translations[text] = zh;
    }
  }

  return new Response(JSON.stringify({ translations }), {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'public, max-age=86400',
    },
  });
}
