import { readJsonObject } from '@/lib/request-security';
import { NextRequest, NextResponse } from 'next/server';
import { requireOwnerUser } from '@/lib/server-auth';
import {
    checkProvisionRateLimit,
    ensureModProjectForKey,
    ModProvisioningError
} from '@/lib/mods/mod-provisioning';

export async function POST(request: NextRequest) {
    const auth = await requireOwnerUser(request);
    if (!auth.ok) {
        return auth.response;
    }
    const userId = auth.user.userId;

    // Rate limit check
    if (!checkProvisionRateLimit(userId)) {
        return NextResponse.json(
            { error: 'Repository oluşturma istek sınırı aşıldı. Lütfen bir dakika bekleyin.' },
            { status: 429 }
        );
    }

    let body: Record<string, unknown>;
    try {
        body = await readJsonObject(request);
    } catch {
        return NextResponse.json({ error: 'Geçersiz istek gövdesi.' }, { status: 400 });
    }

    const { modId, description } = body || {};
    const rawModId = typeof modId === 'string' ? modId.trim() : '';

    try {
        // Mod kaydı varsa korunur; yoksa GitHub deposu oluşturulur veya mevcut depo bağlanır.
        const result = await ensureModProjectForKey({
            userId,
            modKey: rawModId,
            description: typeof description === 'string' ? description : undefined
        });

        if (!result.modCreated) {
            return NextResponse.json(
                {
                    success: true,
                    data: {
                        id: result.mod.id,
                        mod: result.mod,
                        repositoryUrl: result.repositoryUrl,
                        branch: result.branch,
                        alreadyExisted: true
                    }
                },
                { status: 200 }
            );
        }

        return NextResponse.json(
            {
                success: true,
                data: {
                    id: result.mod.id,
                    mod: result.mod,
                    repositoryUrl: result.repositoryUrl,
                    branch: result.branch,
                    readmeSha: result.readmeSha,
                    alreadyExisted: result.repositoryAlreadyExisted,
                    jobId: result.jobId,
                    syncState: 'QUEUED'
                }
            },
            { status: 201 }
        );
    } catch (err: unknown) {
        if (err instanceof ModProvisioningError) {
            const extra = err.code === 'INVALID_MOD_ID' || err.code === 'PROVISION_IN_PROGRESS' || err.code === 'RATE_LIMITED'
                ? {}
                : { code: err.code, ...err.details };
            return NextResponse.json({ error: err.message, ...extra }, { status: err.status });
        }
        console.error('[mods/provision-repository]', { code: 'UNEXPECTED_ERROR' });
        return NextResponse.json({ error: 'GitHub deposu oluşturulamadı.', code: 'REPOSITORY_PROVISION_FAILED' }, { status: 500 });
    }
}
