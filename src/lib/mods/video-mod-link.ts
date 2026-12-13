import { adminDb } from '../firebase-admin';
import type { VideoModProject } from './types';

/**
 * Bir videoya yalnızca bir mod bağlanabilir.
 * Karar saf fonksiyondadır; Firestore okuma/yazması `linkModToVideo` transaction'ındadır.
 */
export type VideoModLinkDecision =
    | { kind: 'CREATE' }
    | { kind: 'ALREADY_LINKED'; linkId: string }
    | { kind: 'VIDEO_ALREADY_HAS_MOD'; existingModProjectId: string };

export function decideVideoModLink(
    existingLinks: { id: string; modProjectId: string }[],
    modProjectId: string
): VideoModLinkDecision {
    const same = existingLinks.find(link => link.modProjectId === modProjectId);
    if (same) return { kind: 'ALREADY_LINKED', linkId: same.id };
    const other = existingLinks[0];
    if (other) return { kind: 'VIDEO_ALREADY_HAS_MOD', existingModProjectId: other.modProjectId };
    return { kind: 'CREATE' };
}

export class VideoModLinkError extends Error {
    constructor(
        message: string,
        public readonly code: 'VIDEO_NOT_FOUND' | 'MOD_NOT_FOUND' | 'VIDEO_ALREADY_HAS_MOD',
        public readonly status: number,
        public readonly existingMod?: { id: string; modKey?: string; displayName?: string }
    ) {
        super(message);
        this.name = 'VideoModLinkError';
    }
}

export interface VideoModLinkResult {
    link: VideoModProject;
    alreadyLinked: boolean;
    mod: Record<string, unknown> & { id: string };
}

/**
 * Videoyu moda bağlar. Video ve mod sahibin olmalıdır; videoda başka bir mod bağlıysa
 * `VIDEO_ALREADY_HAS_MOD` hatası verilir (önce mevcut bağlantı kaldırılmalıdır).
 * Aynı mod zaten bağlıysa yeni kayıt oluşturulmaz. Tüm okumalar yazmadan önce yapılır.
 */
export async function linkModToVideo(params: {
    userId: string;
    videoId: string;
    modProjectId: string;
}): Promise<VideoModLinkResult> {
    const { userId, videoId, modProjectId } = params;

    return adminDb.runTransaction(async (tx) => {
        const videoRef = adminDb.collection('youtube_videos').doc(videoId);
        const modRef = adminDb.collection('mod_projects').doc(modProjectId);
        const linksQuery = adminDb
            .collection('video_mod_projects')
            .where('videoId', '==', videoId)
            .where('userId', '==', userId);

        const [videoSnap, modSnap, linksSnap] = await Promise.all([
            tx.get(videoRef),
            tx.get(modRef),
            tx.get(linksQuery),
        ]);

        if (!videoSnap.exists || videoSnap.data()?.userId !== userId) {
            throw new VideoModLinkError('Video bulunamadı veya yetkisiz erişim.', 'VIDEO_NOT_FOUND', 404);
        }
        if (!modSnap.exists || modSnap.data()?.userId !== userId) {
            throw new VideoModLinkError('Mod projesi bulunamadı veya yetkisiz erişim.', 'MOD_NOT_FOUND', 404);
        }

        const existingLinks = linksSnap.docs.map(d => ({ id: d.id, ...(d.data() as Omit<VideoModProject, 'id'>) }));
        const decision = decideVideoModLink(existingLinks, modProjectId);
        const mod = { id: modSnap.id, ...(modSnap.data() as Record<string, unknown>) };

        if (decision.kind === 'VIDEO_ALREADY_HAS_MOD') {
            const existingModSnap = await tx.get(adminDb.collection('mod_projects').doc(decision.existingModProjectId));
            const existingData = existingModSnap.data();
            throw new VideoModLinkError(
                `Bu videoya zaten bir mod bağlı${existingData?.modKey ? ` (${existingData.modKey})` : ''}. Her videoya yalnızca bir mod bağlanabilir; önce mevcut bağlantıyı kaldırın.`,
                'VIDEO_ALREADY_HAS_MOD',
                409,
                {
                    id: decision.existingModProjectId,
                    modKey: typeof existingData?.modKey === 'string' ? existingData.modKey : undefined,
                    displayName: typeof existingData?.displayName === 'string' ? existingData.displayName : undefined,
                }
            );
        }

        if (decision.kind === 'ALREADY_LINKED') {
            const existing = existingLinks.find(link => link.id === decision.linkId)!;
            return { link: existing, alreadyLinked: true, mod };
        }

        const linkRef = adminDb.collection('video_mod_projects').doc();
        const newLink: Omit<VideoModProject, 'id'> = {
            videoId,
            modProjectId,
            userId,
            createdAt: Date.now(),
        };
        tx.set(linkRef, newLink);
        return { link: { id: linkRef.id, ...newLink }, alreadyLinked: false, mod };
    });
}
