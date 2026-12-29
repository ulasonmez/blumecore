// Video atamalarının dolar cinsinden satış fiyatı (`assignments.price`).
// Nottaki "40$" gibi tutarı tahmin eder; `RecordModal` bunu fiyat alanı için kısayol olarak önerir.
// Firebase'e bağımlı değildir.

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

/** Atamaların fiyat toplamı. Ücretsiz atamalar katılmaz; fiyatı girilmemiş olanlar ayrıca sayılır. */
export function sumAssignmentPrices(assignments: { price?: unknown; isFree?: unknown }[]): { total: number; withoutPrice: number } {
    let total = 0;
    let withoutPrice = 0;
    for (const assignment of assignments) {
        if (isFreeAssignment(assignment)) continue;
        const price = readAssignmentPrice(assignment.price);
        if (price === null) withoutPrice++;
        else total += price;
    }
    return { total: Math.round(total * 100) / 100, withoutPrice };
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
