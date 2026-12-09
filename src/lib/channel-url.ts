/**
 * YouTuber kanal bağlantısını kaydetmeden önce normalleştirir.
 * Boş değer '' döner (alan kaldırılır); geçersiz değer null döner.
 * Protokol yazılmamışsa https:// eklenir; yalnızca http(s) kabul edilir.
 */
export function normalizeChannelUrl(value: string): string | null {
    const trimmed = value.trim();
    if (!trimmed) return '';
    const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    try {
        const url = new URL(candidate);
        if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
        if (url.username || url.password || !url.hostname.includes('.')) return null;
        return url.toString();
    } catch {
        return null;
    }
}

/** YouTuber belgesinde kanal linki tutan alanlar; sıra önceliği belirtir (ana kanal önce). */
export const CHANNEL_URL_FIELDS = ['channelUrl', 'secondChannelUrl'] as const;
export type ChannelUrlField = typeof CHANNEL_URL_FIELDS[number];

/**
 * YouTuber kaydındaki dolu kanal linklerini ana kanal önce olacak şekilde döner.
 * Boş/metin olmayan değerler atlanır; aynı link (büyük/küçük harf ve sondaki `/` farkı yok sayılarak) bir kez yer alır.
 */
export function getYoutuberChannelUrls(youtuber: { channelUrl?: unknown; secondChannelUrl?: unknown } | null | undefined): string[] {
    const urls: string[] = [];
    const seen = new Set<string>();
    for (const field of CHANNEL_URL_FIELDS) {
        const raw = youtuber?.[field];
        const url = typeof raw === 'string' ? raw.trim() : '';
        if (!url) continue;
        const key = url.toLowerCase().replace(/\/+$/, '');
        if (seen.has(key)) continue;
        seen.add(key);
        urls.push(url);
    }
    return urls;
}
