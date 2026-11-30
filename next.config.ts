import type { NextConfig } from 'next';
import { PRIVATE_NO_STORE } from './src/lib/cache-policy';

const isVercelDeployment = process.env.VERCEL === '1'
    || ['production', 'preview'].includes(process.env.VERCEL_ENV ?? '');
if (isVercelDeployment && process.env.MOCK_AUTH !== undefined) {
    throw new Error('MOCK_AUTH must be removed from the Vercel environment before deploying.');
}

const baselineCsp = "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'";
const scriptPolicy = "script-src 'self'; script-src-attr 'none'";

const nextConfig: NextConfig = {
    reactCompiler: true,
    async headers() {
        return [
            {
                source: '/:path*',
                headers: [
                    { key: 'Content-Security-Policy', value: baselineCsp },
                    { key: 'Content-Security-Policy-Report-Only', value: scriptPolicy },
                    { key: 'X-Frame-Options', value: 'DENY' },
                    { key: 'X-Content-Type-Options', value: 'nosniff' },
                    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' }
                ]
            },
            {
                source: '/api/:path*',
                headers: [{ key: 'Cache-Control', value: PRIVATE_NO_STORE['Cache-Control'] }]
            }
        ];
    }
};

export default nextConfig;
