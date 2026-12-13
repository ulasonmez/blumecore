// Video atamalarının dolar cinsinden satış fiyatı (`assignments.price`).
// Eski atamalarda fiyat not alanına yazı olarak girildi ("40$" gibi); bu dosya o notlardan
// fiyatı tahmin eder ve tek seferlik aktarma ekranının satırlarını üretir. Firebase'e bağımlı değildir.

const MAX_PRICE = 1_000_000;

/** Kayıtlı fiyatı okur; geçersiz/eksik değer `null` döner. */
export function readAssignmentPrice(value: unknown): number | null {
    return typeof value === 'number' && Number.isFinite(value) && value > 0 && value < MAX_PRICE
        ? Math.round(value * 100) / 100
        : null;
}

/**
 * Bedava verilen video ataması (`assignments.isFree === true`). Ücretsiz atama silinmez: mod erişimi
 * ve geçmiş korunur, ancak ödeme beklenmez ve fiyat aktarma listesine girmez.
 */
export function isFreeAssignment(assignment: { isFree?: unknown }): boolean {
    return assignment.isFree === true;
}

/** Formdaki fiyat metni: boş → `null`, geçersiz → `'invalid'`, aksi hâlde sayı. */
export function parsePriceInput(raw: string): number | null | 'invalid' {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const amount = parseNumber(trimmed.replace(/\$/g, '').trim());
    return amount === null ? 'invalid' : amount;
}

// Binlik ayraçlı sayı (1.500 / 1,500,00) ya da düz sayı (40, 40.5, 40,50).
// Önündeki karakter rakam veya ayraç olamaz; böylece sayının ortasından başlanmaz.
const NUMBER = String.raw`(?<![\d.,])(\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)(?![\d])`;
const DOLLAR_SUFFIX = new RegExp(`${NUMBER}\\s*(?:\\$|usd\\b|dolar\\w*|dollar\\w*)`, 'giu');
// "$40" / "USD 40"; "40$ 2 video" içindeki "$ 2" tutar sayılmaz (önceki sayının işaretidir).
const DOLLAR_PREFIX = new RegExp(`(?<!\\d\\s*)(?:\\$|\\busd\\s+)\\s*${NUMBER}`, 'giu');
const OTHER_CURRENCY = new RegExp(`${NUMBER}\\s*(?:tl\\b|₺|try\\b|€|eur\\b|euro\\w*)|(?:₺|€)\\s*${NUMBER}`, 'iu');
const NUMBER_ONLY = /^\d+(?:[.,]\d{1,2})?$/;

function parseNumber(text: string): number | null {
    let normalized = text;
    if (/^\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?$/.test(text)) {
        // Binlik ayraçları at; varsa son kuruş kısmını ondalık yap.
        const decimals = text.match(/[.,](\d{1,2})$/);
        const integerPart = decimals ? text.slice(0, -decimals[0].length) : text;
        normalized = integerPart.replace(/[.,]/g, '') + (decimals ? `.${decimals[1]}` : '');
    } else {
        normalized = text.replace(',', '.');
    }
    if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) return null;
    const value = Number(normalized);
    return Number.isFinite(value) && value > 0 && value < MAX_PRICE ? Math.round(value * 100) / 100 : null;
}

export type NotePriceGuess =
    /** Notta tek bir dolar tutarı var (aynı tutar tekrar edebilir). */
    | { kind: 'found'; amount: number }
    /** Notta birden fazla farklı dolar tutarı var; hangisi olduğu sahibe bırakılır. */
    | { kind: 'multiple'; candidates: number[] }
    /** Not yalnızca bir sayıdan oluşuyor; para birimi yazılmamış. */
    | { kind: 'numberOnly'; amount: number }
    /** TL/Euro gibi başka bir para birimi var; dolar sanılmaz. */
    | { kind: 'otherCurrency' }
    | { kind: 'none' };

export function guessPriceFromNote(note: unknown): NotePriceGuess {
    if (typeof note !== 'string' || !note.trim()) return { kind: 'none' };
    const text = note.trim();

    const amounts: number[] = [];
    for (const pattern of [DOLLAR_SUFFIX, DOLLAR_PREFIX]) {
        pattern.lastIndex = 0;
        for (const match of text.matchAll(pattern)) {
            const amount = parseNumber(match[1]);
            if (amount !== null) amounts.push(amount);
        }
    }
    const unique = [...new Set(amounts)];
    if (unique.length === 1) return { kind: 'found', amount: unique[0] };
    if (unique.length > 1) return { kind: 'multiple', candidates: unique };

    if (OTHER_CURRENCY.test(text)) return { kind: 'otherCurrency' };
    if (NUMBER_ONLY.test(text)) {
        const amount = parseNumber(text);
        if (amount !== null) return { kind: 'numberOnly', amount };
    }
    return { kind: 'none' };
}

/** Önerinin forma yazılacak tutarı (birden fazla adayda boş). */
export function suggestedAmount(guess: NotePriceGuess): number | null {
    return guess.kind === 'found' || guess.kind === 'numberOnly' ? guess.amount : null;
}

export interface PriceImportAssignmentInput {
    id: string;
    youtuberId?: unknown;
    videoId?: unknown;
    name?: unknown;
    note?: unknown;
    price?: unknown;
    isFree?: unknown;
    source?: unknown;
    createdAt?: unknown;
}

export interface PriceImportRow {
    assignmentId: string;
    youtuberId: string;
    youtuberName: string;
    videoTitle: string;
    note: string;
    createdAt: number | null;
    guess: NotePriceGuess;
}

export interface PriceImportOverview {
    rows: PriceImportRow[];
    /** Zaten geçerli fiyatı olan atama sayısı. */
    alreadyPriced: number;
    /** Ücretsiz işaretlenmiş atama sayısı. */
    free: number;
    counts: Record<NotePriceGuess['kind'], number>;
}

/**
 * Fiyatı olmayan satış atamalarını (mod kaynaklılar hariç) önerileriyle listeler.
 * Sıra: YouTuber adı (Türkçe alfabetik), sonra en yeni atama.
 */
export function buildPriceImportOverview(
    assignments: PriceImportAssignmentInput[],
    videos: { id: string; title?: unknown }[],
    youtubers: { id: string; name: string }[],
): PriceImportOverview {
    const videoTitles = new Map(videos.map(video => [video.id, typeof video.title === 'string' && video.title ? video.title : 'İsimsiz Video']));
    const youtuberNames = new Map(youtubers.map(youtuber => [youtuber.id, youtuber.name]));
    const counts: PriceImportOverview['counts'] = { found: 0, multiple: 0, numberOnly: 0, otherCurrency: 0, none: 0 };
    const rows: PriceImportRow[] = [];
    let alreadyPriced = 0;
    let free = 0;

    for (const assignment of assignments) {
        if (assignment.source === 'mods') continue;
        if (isFreeAssignment(assignment)) {
            free++;
            continue;
        }
        if (readAssignmentPrice(assignment.price) !== null) {
            alreadyPriced++;
            continue;
        }
        const youtuberId = typeof assignment.youtuberId === 'string' ? assignment.youtuberId : '';
        const videoId = typeof assignment.videoId === 'string' ? assignment.videoId : '';
        const guess = guessPriceFromNote(assignment.note);
        counts[guess.kind]++;
        rows.push({
            assignmentId: assignment.id,
            youtuberId,
            youtuberName: youtuberNames.get(youtuberId) || (typeof assignment.name === 'string' && assignment.name) || 'Bilinmeyen YouTuber',
            videoTitle: videoTitles.get(videoId) || 'Bilinmeyen video',
            note: typeof assignment.note === 'string' ? assignment.note.trim() : '',
            createdAt: typeof assignment.createdAt === 'number' && Number.isFinite(assignment.createdAt) ? assignment.createdAt : null,
            guess,
        });
    }

    rows.sort((a, b) =>
        a.youtuberName.localeCompare(b.youtuberName, 'tr', { sensitivity: 'base' }) ||
        (b.createdAt ?? 0) - (a.createdAt ?? 0) ||
        a.assignmentId.localeCompare(b.assignmentId)
    );
    return { rows, alreadyPriced, free, counts };
}
