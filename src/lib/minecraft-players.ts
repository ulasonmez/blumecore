import { collection, doc, query, where, getDoc, onSnapshot, Unsubscribe } from 'firebase/firestore';
import { db } from './firebase';

export type RelationshipType = 'owner' | 'friend' | 'team' | 'other';

export const RELATIONSHIP_LABELS: Record<RelationshipType, string> = {
    owner: "YouTuber’ın Kendisi",
    friend: 'Arkadaş',
    team: 'Ekip Üyesi',
    other: 'Diğer'
};

export interface MinecraftPlayer {
    id: string;
    username: string;
    uuid: string; // Canonical lowercase hyphenated (8-4-4-4-12)
    createdAt: Date;
    updatedAt: Date;
}

export interface YoutuberMinecraftPlayer {
    id: string;
    youtuberId: string;
    minecraftPlayerId: string;
    relationshipType: RelationshipType;
    isPrimary: boolean;
    isActive: boolean;
    note?: string;
    userId: string;
    createdAt: Date;
    updatedAt: Date;
}

export interface EnrichedYoutuberPlayer {
    associationId: string;
    youtuberId: string;
    relationshipType: RelationshipType;
    isPrimary: boolean;
    isActive: boolean;
    note?: string;
    createdAt: Date;
    updatedAt: Date;
    player: MinecraftPlayer;
}

/**
 * Normalizes UUID to canonical 36-character lowercase hyphenated format:
 * e.g., '550e8400-e29b-41d4-a716-446655440000'
 */
export function normalizeUuid(rawUuid: string): string {
    if (!rawUuid) return '';
    const clean = rawUuid.trim().toLowerCase().replace(/-/g, '');
    if (clean.length !== 32) {
        return rawUuid.trim().toLowerCase();
    }
    return `${clean.slice(0, 8)}-${clean.slice(8, 12)}-${clean.slice(12, 16)}-${clean.slice(16, 20)}-${clean.slice(20)}`;
}

/**
 * Validates a Minecraft UUID.
 * Accepts both 32-char (unhyphenated) and 36-char (hyphenated) hex strings.
 */
export function validateMinecraftUuid(rawUuid: string): { valid: boolean; error?: string } {
    if (!rawUuid || !rawUuid.trim()) {
        return { valid: false, error: 'Minecraft UUID alanı zorunludur.' };
    }
    const clean = rawUuid.trim().toLowerCase().replace(/-/g, '');
    if (clean.length !== 32) {
        return {
            valid: false,
            error: 'Minecraft UUID 32 veya 36 karakter uzunluğunda olmalıdır.'
        };
    }
    if (!/^[0-9a-f]{32}$/.test(clean)) {
        return {
            valid: false,
            error: 'Minecraft UUID yalnızca geçerli onaltılık (hexadecimal 0-9, a-f) karakterler içerebilir.'
        };
    }
    return { valid: true };
}

/**
 * Validates a Minecraft username (3-16 alphanumeric or underscore).
 */
export function validateMinecraftUsername(username: string): { valid: boolean; error?: string } {
    if (!username || !username.trim()) {
        return { valid: false, error: 'Minecraft oyuncu adı zorunludur.' };
    }
    const trimmed = username.trim();
    if (trimmed.length < 3 || trimmed.length > 16) {
        return {
            valid: false,
            error: 'Minecraft oyuncu adı 3 ile 16 karakter arasında olmalıdır.'
        };
    }
    if (!/^[a-zA-Z0-9_]+$/.test(trimmed)) {
        return {
            valid: false,
            error: 'Minecraft oyuncu adı yalnızca harf, rakam ve alt çizgi (_) içerebilir.'
        };
    }
    return { valid: true };
}

/**
 * Helper to convert Firestore timestamp or ISO string to Date safely.
 */
export function parseDate(val: unknown): Date {
    if (!val) return new Date();
    if (val instanceof Date) return val;
    if (typeof (val as { toDate?: () => Date }).toDate === 'function') {
        return (val as { toDate: () => Date }).toDate();
    }
    if (typeof val === 'number') return new Date(val);
    if (typeof val === 'string') return new Date(val);
    return new Date();
}

/**
 * Subscribes to players for a specific YouTuber with real-time updates.
 */
export function subscribeYoutuberPlayers(
    youtuberId: string,
    userId: string,
    onData: (players: EnrichedYoutuberPlayer[]) => void,
    onError?: (err: Error) => void
): Unsubscribe {
    const qAssoc = query(
        collection(db, 'youtuber_minecraft_players'),
        where('youtuberId', '==', youtuberId),
        where('userId', '==', userId)
    );

    return onSnapshot(
        qAssoc,
        async (snapshot) => {
            try {
                if (snapshot.empty) {
                    onData([]);
                    return;
                }

                const playerMap = new Map<string, MinecraftPlayer>();
                const playerIdsToFetch: string[] = [];

                snapshot.docs.forEach((d) => {
                    const pid = d.data().minecraftPlayerId;
                    if (pid && !playerIdsToFetch.includes(pid)) {
                        playerIdsToFetch.push(pid);
                    }
                });

                // Fetch player details
                await Promise.all(
                    playerIdsToFetch.map(async (pid) => {
                        try {
                            const pSnap = await getDoc(doc(db, 'minecraft_players', pid));
                            if (pSnap.exists()) {
                                const pData = pSnap.data();
                                playerMap.set(pid, {
                                    id: pSnap.id,
                                    username: pData.username || 'Bilinmeyen',
                                    uuid: pData.uuid || '',
                                    createdAt: parseDate(pData.createdAt),
                                    updatedAt: parseDate(pData.updatedAt)
                                });
                            }
                        } catch (e) {
                            console.error(`Error loading player ${pid}:`, e);
                        }
                    })
                );

                const enriched: EnrichedYoutuberPlayer[] = [];
                snapshot.docs.forEach((d) => {
                    const data = d.data();
                    const player = playerMap.get(data.minecraftPlayerId);
                    if (player) {
                        enriched.push({
                            associationId: d.id,
                            youtuberId: data.youtuberId,
                            relationshipType: data.relationshipType || 'other',
                            isPrimary: !!data.isPrimary,
                            isActive: data.isActive !== false,
                            note: data.note || undefined,
                            createdAt: parseDate(data.createdAt),
                            updatedAt: parseDate(data.updatedAt),
                            player
                        });
                    }
                });

                // Sort: 1) Primary, 2) Active, 3) Passive, 4) Player name
                enriched.sort((a, b) => {
                    if (a.isPrimary !== b.isPrimary) {
                        return a.isPrimary ? -1 : 1;
                    }
                    if (a.isActive !== b.isActive) {
                        return a.isActive ? -1 : 1;
                    }
                    return a.player.username.localeCompare(b.player.username, 'tr', { sensitivity: 'base' });
                });

                onData(enriched);
            } catch (err) {
                if (onError) onError(err as Error);
            }
        },
        (err) => {
            if (onError) onError(err);
        }
    );
}
