export function normalizeSearchText(value: string): string {
    // Standart küçük harf dönüşümü İ'yi i ve birleşik nokta olarak yazabilir.
    return value.normalize('NFC').toLowerCase().replace(/ı|i\u0307/g, 'i');
}

export function createSearchMatcher(query: string): (value: string) => boolean {
    const normalizedQuery = normalizeSearchText(query.trim());
    return value => !normalizedQuery || normalizeSearchText(value).includes(normalizedQuery);
}
