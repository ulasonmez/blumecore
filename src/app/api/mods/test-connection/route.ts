import { randomUUID } from 'node:crypto';
import { readJsonObject } from '@/lib/request-security';
import { NextRequest, NextResponse } from 'next/server';
import { testRepositoryConnection, type ConnectionResultCode } from '@/lib/github/client';
import { parseLegacyReadme } from '@/lib/github/readme-parser';
import { requireOwnerUser } from '@/lib/server-auth';

const connectionErrors: Record<ConnectionResultCode, string> = {
    REPOSITORY_FOUND: 'README dosyası boş.',
    REPOSITORY_NOT_FOUND: 'GitHub deposu bulunamadı.',
    README_NOT_FOUND: 'GitHub deposunda README dosyası bulunamadı.',
    TOKEN_PERMISSION_DENIED: 'GitHub erişimi reddedildi. Depo izinlerini kontrol edin.',
    RATE_LIMITED: 'GitHub istek sınırı aşıldı. Daha sonra tekrar deneyin.',
    GITHUB_UNAVAILABLE: 'GitHub bağlantısı doğrulanamadı.'
};

export async function POST(request: NextRequest) {
    try {
        const auth = await requireOwnerUser(request);
        if (!auth.ok) {
            return auth.response;
        }

        let body: Record<string, unknown>;
        try {
            body = await readJsonObject(request);
        } catch {
            return NextResponse.json({ error: 'Geçersiz JSON istek gövdesi.' }, { status: 400 });
        }
        const rawKey = body.modKey || body.githubRepository;
        const repo = typeof rawKey === 'string' ? rawKey.trim() : '';

        const owner = process.env.GITHUB_ALLOWED_OWNER || 'blumeplugins';
        const targetBranch = 'main';
        const targetPath = 'README.md';

        if (!repo) {
            return NextResponse.json({ error: 'Mod ID veya Repository ismi gereklidir.' }, { status: 400 });
        }

        const connTest = await testRepositoryConnection({
            githubOwner: owner,
            githubRepository: repo,
            branch: targetBranch,
            allowlistPath: targetPath
        });

        if (!connTest.success || !connTest.fileContent) {
            const requestId = randomUUID();
            const code = connTest.resultCode;
            console.warn('[mods/test-connection]', { requestId, code });
            return NextResponse.json({
                data: {
                    success: false,
                    resultCode: connTest.resultCode,
                    repositoryFound: connTest.repositoryFound,
                    branchFound: connTest.branchFound,
                    fileFound: false,
                    defaultBranch: connTest.defaultBranch || targetBranch,
                    writePermissionNote: connTest.writePermissionNote,
                    requiredPermissionsNote: connTest.requiredPermissionsNote,
                    error: connectionErrors[code],
                    errorCode: code,
                    requestId
                }
            });
        }

        const parsed = parseLegacyReadme(connTest.fileContent);

        return NextResponse.json({
            data: {
                success: true,
                resultCode: connTest.resultCode,
                repositoryFound: true,
                branchFound: true,
                fileFound: true,
                defaultBranch: connTest.defaultBranch || targetBranch,
                fileSha: connTest.fileSha,
                writePermissionNote: connTest.writePermissionNote,
                requiredPermissionsNote: connTest.requiredPermissionsNote,
                isManagedSectionPresent: parsed.isManagedSectionPresent,
                hasMalformedMarkers: parsed.hasMalformedMarkers,
                malformedReason: parsed.malformedReason || null,
                legacyUuidCount: parsed.legacyUuids.length,
                managedUuidCount: parsed.allManagedUuids.length
            }
        });
    } catch {
        const requestId = randomUUID();
        const code = 'GITHUB_CONNECTION_FAILED';
        console.error('[mods/test-connection]', { requestId, code });
        return NextResponse.json({ error: 'GitHub bağlantısı doğrulanamadı.', code, requestId }, { status: 502 });
    }
}
