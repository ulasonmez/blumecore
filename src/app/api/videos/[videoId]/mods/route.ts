import { readJsonObject } from '@/lib/request-security';
import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { ModProject, VideoModProject } from '@/lib/mods/types';
import { linkModToVideo, VideoModLinkError } from '@/lib/mods/video-mod-link';
import { requireOwnerUser } from '@/lib/server-auth';

export async function GET(
    request: NextRequest,
    context: { params: Promise<{ videoId: string }> }
) {
    try {
        const { videoId } = await context.params;
        const auth = await requireOwnerUser(request);
        if (!auth.ok) {
            return auth.response;
        }
        const userId = auth.user.userId;

        const linkSnap = await adminDb
            .collection('video_mod_projects')
            .where('videoId', '==', videoId)
            .where('userId', '==', userId)
            .get();

        const mods: (ModProject & { linkId: string })[] = [];
        for (const lDoc of linkSnap.docs) {
            const linkData = lDoc.data() as VideoModProject;
            const modSnap = await adminDb.collection('mod_projects').doc(linkData.modProjectId).get();
            if (modSnap.exists) {
                mods.push({
                    id: modSnap.id,
                    linkId: lDoc.id,
                    ...(modSnap.data() as Omit<ModProject, 'id'>)
                });
            }
        }

        return NextResponse.json({ data: mods });
    } catch (err: unknown) {
        console.error('Error in GET /api/videos/[videoId]/mods:', err instanceof Error ? err.message : 'Unknown error');
        return NextResponse.json({ error: 'Bağlı modlar yüklenirken sunucu hatası oluştu.' }, { status: 500 });
    }
}

export async function POST(
    request: NextRequest,
    context: { params: Promise<{ videoId: string }> }
) {
    try {
        const { videoId } = await context.params;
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

        const { modProjectId } = body;

        if (!modProjectId || typeof modProjectId !== 'string') {
            return NextResponse.json({ error: 'modProjectId parametresi zorunludur.' }, { status: 400 });
        }

        // Her videoya yalnızca bir mod bağlanabilir; kontrol ve yazma tek transaction'dadır.
        try {
            const result = await linkModToVideo({ userId, videoId, modProjectId });
            if (result.alreadyLinked) {
                return NextResponse.json({ error: 'Bu mod zaten bu videoya bağlı.' }, { status: 409 });
            }
            return NextResponse.json({
                data: {
                    ...result.link,
                    mod: result.mod
                }
            }, { status: 201 });
        } catch (linkErr) {
            if (linkErr instanceof VideoModLinkError) {
                return NextResponse.json(
                    { error: linkErr.message, code: linkErr.code, existingMod: linkErr.existingMod },
                    { status: linkErr.status }
                );
            }
            throw linkErr;
        }
    } catch (err: unknown) {
        console.error('Error in POST /api/videos/[videoId]/mods:', err instanceof Error ? err.message : 'Unknown error');
        return NextResponse.json({ error: 'Mod bağlanırken sunucu hatası oluştu.' }, { status: 500 });
    }
}
