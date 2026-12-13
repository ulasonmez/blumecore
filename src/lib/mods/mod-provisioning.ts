import { randomUUID } from 'node:crypto';
import { adminDb } from '../firebase-admin';
import { logAudit } from '../audit-log';
import {
    provisionGitHubRepository,
    validateModRepositoryName,
    DEFAULT_ALLOWED_OWNER,
    GitHubApiError
} from '../github/client';
import type { ModProject } from './types';

/**
 * Mod ID için mod kaydını hazırlar: kayıt varsa onu döndürür; yoksa GitHub deposunu
 * oluşturur (depo zaten varsa bağlar), mod kaydını ve INITIAL_SYNC işini aynı transaction'da yazar.
 * `/api/mods/provision-repository` ve `/api/videos/quick-add` bu fonksiyonu paylaşır.
 */

// In-memory locks to prevent parallel creation requests for the same mod ID
const activeProvisioningLocks = new Set<string>();

// Simple sliding-window rate limiter per user: max 5 creations per 60 seconds
const userRateLimits = new Map<string, number[]>();

export function checkProvisionRateLimit(userId: string): boolean {
    const now = Date.now();
    const windowMs = 60 * 1000;
    const maxRequests = 5;

    const timestamps = (userRateLimits.get(userId) || []).filter((t) => now - t < windowMs);
    if (timestamps.length >= maxRequests) {
        return false;
    }
    timestamps.push(now);
    userRateLimits.set(userId, timestamps);
    return true;
}

export type ModProvisioningErrorCode =
    | 'INVALID_MOD_ID'
    | 'PROVISION_IN_PROGRESS'
    | 'RATE_LIMITED'
    | 'STALE_ARCHIVED_RECORD'
    | 'REPOSITORY_PROVISION_FAILED'
    | 'REPOSITORY_PROVISION_FIRESTORE_FAILED';

export class ModProvisioningError extends Error {
    constructor(
        message: string,
        public readonly code: ModProvisioningErrorCode,
        public readonly status: number,
        public readonly details: Record<string, unknown> = {}
    ) {
        super(message);
        this.name = 'ModProvisioningError';
    }
}

export interface EnsureModProjectResult {
    mod: ModProject;
    /** Uygulamada yeni mod kaydı oluşturuldu mu? */
    modCreated: boolean;
    /** GitHub deposu önceden var mıydı? Mod kaydı zaten varsa her zaman true. */
    repositoryAlreadyExisted: boolean;
    repositoryUrl: string;
    branch: string;
    readmeSha: string | null;
    jobId: string | null;
}

function isArchivedModData(data: Record<string, unknown>): boolean {
    return data.isArchived === true || data.lifecycleStatus === 'ARCHIVED' || data.isActive === false;
}

export async function ensureModProjectForKey(params: {
    userId: string;
    modKey: string;
    description?: string;
    /** true ise GitHub'a gitmeden hemen önce kullanıcı başına hız sınırı uygulanır. */
    enforceRateLimit?: boolean;
}): Promise<EnsureModProjectResult> {
    const { userId } = params;
    const rawModId = params.modKey.trim();
    const description = typeof params.description === 'string' ? params.description.trim() : '';

    try {
        validateModRepositoryName(rawModId);
    } catch (valErr) {
        throw new ModProvisioningError(
            valErr instanceof GitHubApiError ? valErr.message : 'Geçersiz Mod ID formatı.',
            'INVALID_MOD_ID',
            400
        );
    }

    // Owner is strictly server-enforced GITHUB_ALLOWED_OWNER (never accepted from request body)
    const owner = process.env.GITHUB_ALLOWED_OWNER || DEFAULT_ALLOWED_OWNER;
    const lockKey = `${userId}:${rawModId.toLowerCase()}`;

    if (activeProvisioningLocks.has(lockKey)) {
        throw new ModProvisioningError(
            `Bu mod (${rawModId}) için şu anda devam eden bir repository oluşturma işlemi var.`,
            'PROVISION_IN_PROGRESS',
            409
        );
    }
    activeProvisioningLocks.add(lockKey);

    try {
        // Existing ModProject for this user (case-insensitive)
        const canonicalModKey = rawModId.toLowerCase();
        const existingSnap = await adminDb
            .collection('mod_projects')
            .where('userId', '==', userId)
            .get();

        const existingDoc = existingSnap.docs.find((d) => {
            const data = d.data();
            return data.canonicalModKey === canonicalModKey || (data.modKey && data.modKey.toLowerCase() === canonicalModKey);
        });

        if (existingDoc) {
            const existingData = { id: existingDoc.id, ...existingDoc.data() } as ModProject;
            if (isArchivedModData(existingDoc.data())) {
                throw new ModProvisioningError(
                    'Bu Mod ID için eski bir arşiv kaydı mevcut. Yeni mod eklemeden önce eski kaydı kalıcı olarak temizleyin.',
                    'STALE_ARCHIVED_RECORD',
                    409,
                    { modId: existingDoc.id, modKey: existingData.modKey }
                );
            }
            return {
                mod: existingData,
                modCreated: false,
                repositoryAlreadyExisted: true,
                repositoryUrl: `https://github.com/${existingData.githubOwner || owner}/${existingData.githubRepository || existingData.modKey}`,
                branch: existingData.branch || 'main',
                readmeSha: null,
                jobId: null
            };
        }

        if (params.enforceRateLimit && !checkProvisionRateLimit(userId)) {
            throw new ModProvisioningError(
                'Repository oluşturma istek sınırı aşıldı. Lütfen bir dakika bekleyin.',
                'RATE_LIMITED',
                429
            );
        }

        await logAudit({
            eventType: 'REPOSITORY_PROVISION_ATTEMPT',
            actorUserId: userId,
            timestamp: Date.now(),
            modId: rawModId,
            owner
        });

        // Provision repository (or link the existing one) and verify README on GitHub
        let provisionResult: Awaited<ReturnType<typeof provisionGitHubRepository>>;
        try {
            provisionResult = await provisionGitHubRepository({
                modId: rawModId,
                description: description || undefined
            });
        } catch (err) {
            const requestId = randomUUID();
            const code = 'REPOSITORY_PROVISION_FAILED';
            const providerStatus = err instanceof GitHubApiError ? err.statusCode : undefined;
            const status = providerStatus === 429 ? 429 : providerStatus ? 502 : 500;
            console.error('[mods/provision-repository]', { requestId, code, providerStatus });

            await logAudit({
                eventType: 'REPOSITORY_PROVISION_FAILED',
                actorUserId: userId,
                timestamp: Date.now(),
                modId: rawModId,
                owner,
                details: { requestId, code, providerStatus: providerStatus ?? null }
            });

            throw new ModProvisioningError(
                status === 429 ? 'GitHub istek sınırı aşıldı.' : 'GitHub deposu oluşturulamadı.',
                code,
                status,
                { requestId }
            );
        }

        // Save ModProject to Firestore together with the INITIAL_SYNC job
        const now = Date.now();
        const effectiveBranch = provisionResult.defaultBranch || 'main';
        const newModData: Omit<ModProject, 'id'> = {
            modKey: rawModId,
            canonicalModKey,
            displayName: rawModId,
            description,
            githubOwner: owner,
            githubRepository: rawModId,
            branch: effectiveBranch,
            allowlistPath: 'README.md',
            syncMode: 'LEGACY_README',
            lifecycleStatus: 'ACTIVE',
            isActive: true,
            isArchived: false,
            archiveStatus: 'ACTIVE',
            syncStatus: 'PENDING',
            lastSuccessfulSyncAt: null,
            lastSuccessfulCommitSha: null,
            userId,
            createdAt: now,
            updatedAt: now
        };

        let docRefId = '';
        let initialJobId: string | null = null;
        try {
            const { prepareSyncJobInTx, applySyncJobInTx, processSyncJob } = await import('./mod-service');
            const res = await adminDb.runTransaction(async (tx) => {
                const modRef = adminDb.collection('mod_projects').doc();

                // 1. ALL READS: Read pending/running sync jobs for coalescing before writing
                const preparedJob = await prepareSyncJobInTx(tx, modRef.id, userId, 'INITIAL_SYNC');

                // 2. ALL WRITES: Execute writes strictly after all reads
                tx.set(modRef, newModData);
                const syncJob = applySyncJobInTx(tx, preparedJob);

                return { id: modRef.id, jobId: syncJob.id };
            });
            docRefId = res.id;
            initialJobId = res.jobId;

            try {
                const { after } = await import('next/server');
                after(async () => {
                    try {
                        await processSyncJob(initialJobId!, 'provision-initial-sync-worker');
                    } catch {
                        console.warn('[mods/provision-repository]', { code: 'INITIAL_SYNC_FAILED', jobId: initialJobId });
                    }
                });
            } catch {
                // Not in request context; cron will reconcile
            }
        } catch {
            const requestId = randomUUID();
            const code = 'REPOSITORY_PROVISION_FIRESTORE_FAILED';
            console.error('[mods/provision-repository]', { requestId, code });
            await logAudit({
                eventType: 'REPOSITORY_PROVISION_FIRESTORE_FAILED',
                actorUserId: userId,
                timestamp: Date.now(),
                modId: rawModId,
                owner,
                details: { requestId, code }
            });

            throw new ModProvisioningError(
                'Repository oluşturuldu ancak BlumeCore kaydı tamamlanamadı. Yeniden içe aktarabilirsiniz.',
                code,
                500,
                {
                    requestId,
                    partialFailure: true,
                    repositoryUrl: provisionResult.repositoryUrl,
                    branch: effectiveBranch,
                    readmeSha: provisionResult.readmeSha
                }
            );
        }

        await logAudit({
            eventType: provisionResult.alreadyExisted
                ? 'REPOSITORY_PROVISION_LINKED_EXISTING'
                : 'REPOSITORY_PROVISION_SUCCESS',
            actorUserId: userId,
            timestamp: Date.now(),
            modId: rawModId,
            owner,
            details: {
                docId: docRefId,
                branch: effectiveBranch,
                readmeSha: provisionResult.readmeSha
            }
        });

        return {
            mod: { id: docRefId, ...newModData },
            modCreated: true,
            repositoryAlreadyExisted: provisionResult.alreadyExisted,
            repositoryUrl: provisionResult.repositoryUrl,
            branch: effectiveBranch,
            readmeSha: provisionResult.readmeSha,
            jobId: initialJobId
        };
    } finally {
        activeProvisioningLocks.delete(lockKey);
    }
}
