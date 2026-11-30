import { NextResponse } from 'next/server';

import { PRIVATE_NO_STORE } from './cache-policy';

export function privateJson(body: unknown, status = 200) {
    return NextResponse.json(body, { status, headers: PRIVATE_NO_STORE });
}

export async function readJsonObject(request: Request): Promise<Record<string, unknown>> {
    const contentType = request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
    if (contentType !== 'application/json') throw new Error('JSON content type required');

    const body: unknown = await request.json();
    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
        throw new Error('JSON object required');
    }
    return body as Record<string, unknown>;
}

export function hasTrustedSessionOrigin(request: Request): boolean {
    const origin = request.headers.get('origin');
    if (!origin) return false;
    const fetchSite = request.headers.get('sec-fetch-site');
    if (fetchSite && fetchSite !== 'same-origin') return false;

    const allowedOrigins = process.env.SESSION_ALLOWED_ORIGINS?.split(',').map(value => value.trim()) ?? [];
    if (process.env.VERCEL_ENV === 'production') {
        allowedOrigins.push('https://blumecore.vercel.app');
        if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
            allowedOrigins.push(`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`);
        }
    }
    if (process.env.VERCEL_URL) allowedOrigins.push(`https://${process.env.VERCEL_URL}`);
    if (process.env.VERCEL_BRANCH_URL) allowedOrigins.push(`https://${process.env.VERCEL_BRANCH_URL}`);

    if (allowedOrigins.includes(origin)) return true;

    const localUrl = new URL(request.url);
    const host = request.headers.get('host') ?? localUrl.host;
    // Next.js can normalize loopback to localhost internally. The direct Host keeps the browser's address.
    return /^(?:localhost|127\.0\.0\.1|\[::1\])(?::[0-9]+)?$/.test(host)
        && origin === `${localUrl.protocol}//${host}`;
}
