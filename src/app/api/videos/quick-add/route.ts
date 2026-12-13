import { readJsonObject } from '@/lib/request-security';
import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { requireOwnerUser } from '@/lib/server-auth';
import { normalizeCustomerVideoUrl } from '@/lib/customer-video-url';
import { extractYoutubeVideoId } from '@/lib/customer-video-sync';
import { validateModRepositoryName, GitHubApiError } from '@/lib/github/client';
import { ensureModProjectForKey, ModProvisioningError } from '@/lib/mods/mod-provisioning';
import { linkModToVideo, VideoModLinkError } from '@/lib/mods/video-mod-link';

/**
 * Video ekleme + mod bağlama tek adımda:
 * 1. Link doğrulanır; aynı YouTube videosu katalogda varsa yeniden eklenmez, o kayıt kullanılır.
 * 2. Proje ID (mod ID) verildiyse mod kaydı hazırlanır: kayıt yoksa GitHub deposu oluşturulur
 *    veya var olan depo bağlanır, ilk README senkronizasyonu kuyruğa alınır.
 * 3. Video eklenir ve moda bağlanır (her videoya yalnızca bir mod).
 */

async function fetchYoutubeInfo(url: string): Promise<{ title: string; thumbnailUrl: string } | null> {
    try {
        const response = await fetch(
            `https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`,
            { signal: AbortSignal.timeout(8000), cache: 'no-store' }
        );
        if (!response.ok) return null;
        const data = await response.json();
        if (typeof data?.title !== 'string' || !data.title.trim()) return null;
        return {
            title: data.title,
            thumbnailUrl: typeof data.thumbnail_url === 'string' ? data.thumbnail_url : ''
        };
    } catch {
        return null;
    }
}

export async function POST(request: NextRequest) {
    try {
        const auth = await requireOwnerUser(request);
        if (!auth.ok) {
            return auth.response;
        }
        const userId = auth.user.userId;

        let body: Record<string, unknown>;
        try {
            body = await readJsonObject(request);
        } catch {
            return NextResponse.json({ error: 'Geçersiz istek gövdesi.' }, { status: 400 });
        }

        const url = normalizeCustomerVideoUrl(body.url);
        const youtubeId = url ? extractYoutubeVideoId(url) : null;
        if (!url || !youtubeId) {
            return NextResponse.json({ error: 'Geçerli bir HTTPS YouTube video bağlantısı girin.' }, { status: 400 });
        }

        const modKey = typeof body.modKey === 'string' ? body.modKey.trim() : '';
        if (modKey) {
            try {
                validateModRepositoryName(modKey);
            } catch (valErr) {
                return NextResponse.json(
                    { error: valErr instanceof GitHubApiError ? valErr.message : 'Geçersiz proje ID formatı.' },
                    { status: 400 }
                );
            }
        }

        // Aynı YouTube videosu zaten katalogda mı? (farklı link biçimleri video kimliğiyle eşleşir)
        const videosSnap = await adminDb.collection('youtube_videos').where('userId', '==', userId).get();
        let maxCreatedAt = 0;
        let existingVideo: { id: string; title: string; url: string } | null = null;
        for (const d of videosSnap.docs) {
            const data = d.data();
            if (typeof data.createdAt === 'number' && data.createdAt > maxCreatedAt) maxCreatedAt = data.createdAt;
            if (!existingVideo && typeof data.url === 'string' && extractYoutubeVideoId(data.url) === youtubeId) {
                existingVideo = { id: d.id, title: typeof data.title === 'string' ? data.title : '', url: data.url };
            }
        }

        // Var olan video başka bir moda bağlıysa GitHub'a gitmeden dur.
        if (existingVideo && modKey) {
            const linksSnap = await adminDb
                .collection('video_mod_projects')
                .where('videoId', '==', existingVideo.id)
                .where('userId', '==', userId)
                .get();
            for (const link of linksSnap.docs) {
                const modSnap = await adminDb.collection('mod_projects').doc(link.data().modProjectId).get();
                const linkedKey = modSnap.data()?.modKey;
                if (typeof linkedKey !== 'string' || linkedKey.toLowerCase() !== modKey.toLowerCase()) {
                    return NextResponse.json(
                        {
                            error: `Bu video zaten katalogda ve başka bir moda bağlı${typeof linkedKey === 'string' ? ` (${linkedKey})` : ''}. Her videoya yalnızca bir mod bağlanabilir; önce video detayından mevcut bağlantıyı kaldırın.`,
                            code: 'VIDEO_ALREADY_HAS_MOD',
                            videoId: existingVideo.id
                        },
                        { status: 409 }
                    );
                }
            }
        }

        let info: { title: string; thumbnailUrl: string } | null = null;
        if (!existingVideo) {
            info = await fetchYoutubeInfo(url);
            if (!info) {
                return NextResponse.json(
                    { error: 'Video bilgisi alınamadı. Gizli video veya hatalı link olabilir.' },
                    { status: 422 }
                );
            }
        }

        // Mod kaydı + GitHub deposu (yoksa oluşturulur, varsa bağlanır)
        let modResult: Awaited<ReturnType<typeof ensureModProjectForKey>> | null = null;
        if (modKey) {
            try {
                modResult = await ensureModProjectForKey({ userId, modKey, enforceRateLimit: true });
            } catch (err) {
                if (err instanceof ModProvisioningError) {
                    return NextResponse.json(
                        { error: err.message, code: err.code, ...err.details, videoCreated: false },
                        { status: err.status }
                    );
                }
                throw err;
            }
        }

        // Video kaydı
        let video = existingVideo;
        const videoCreated = !existingVideo;
        if (!video && info) {
            const createdAt = Math.max(Date.now(), maxCreatedAt + 1000);
            const ref = await adminDb.collection('youtube_videos').add({
                url,
                title: info.title,
                thumbnailUrl: info.thumbnailUrl,
                userId,
                createdAt
            });
            video = { id: ref.id, title: info.title, url };
        }
        if (!video) {
            throw new Error('Video record missing after creation');
        }

        // Video–mod bağlantısı
        let linkCreated = false;
        if (modResult) {
            try {
                const link = await linkModToVideo({ userId, videoId: video.id, modProjectId: modResult.mod.id });
                linkCreated = !link.alreadyLinked;
            } catch (err) {
                if (err instanceof VideoModLinkError) {
                    return NextResponse.json(
                        {
                            error: `Video ${videoCreated ? 'eklendi' : 'zaten vardı'}, mod hazır; ancak bağlantı kurulamadı: ${err.message}`,
                            code: err.code,
                            partialFailure: true,
                            video
                        },
                        { status: err.status }
                    );
                }
                throw err;
            }
        }

        const parts: string[] = [videoCreated ? 'Video eklendi' : 'Video zaten katalogdaydı'];
        if (modResult) {
            if (modResult.modCreated) {
                parts.push(modResult.repositoryAlreadyExisted
                    ? `mevcut GitHub deposu (${modResult.mod.modKey}) bağlandı ve mod oluşturuldu`
                    : `GitHub deposu (${modResult.mod.modKey}) oluşturuldu`);
            } else {
                parts.push(`mevcut mod (${modResult.mod.modKey}) kullanıldı`);
            }
            parts.push(linkCreated ? 'video moda bağlandı' : 'video zaten bu moda bağlıydı');
        }

        return NextResponse.json(
            {
                data: {
                    video,
                    videoCreated,
                    mod: modResult ? {
                        id: modResult.mod.id,
                        modKey: modResult.mod.modKey,
                        displayName: modResult.mod.displayName
                    } : null,
                    modCreated: modResult?.modCreated ?? false,
                    repositoryAlreadyExisted: modResult?.repositoryAlreadyExisted ?? null,
                    repositoryUrl: modResult?.repositoryUrl ?? null,
                    linkCreated,
                    syncState: modResult?.jobId ? 'QUEUED' : null
                },
                message: `${parts.join(', ')}.`
            },
            { status: videoCreated || linkCreated || modResult?.modCreated ? 201 : 200 }
        );
    } catch (err: unknown) {
        console.error('Error in POST /api/videos/quick-add:', err instanceof Error ? err.message : 'Unknown error');
        return NextResponse.json({ error: 'Video eklenirken sunucu hatası oluştu.' }, { status: 500 });
    }
}
