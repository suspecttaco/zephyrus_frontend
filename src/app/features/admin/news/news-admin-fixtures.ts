import type { ManagedReleaseNote, ManagedReleaseNotePage } from "@app/core/release-notes/release-note-model";

export const DRAFT_ID = "55555555-5555-4555-8555-555555555501";
export const PUBLISHED_ID = "55555555-5555-4555-8555-555555555502";

export function managedNote(patch: Partial<ManagedReleaseNote> = {}): ManagedReleaseNote {
    return {
        id: DRAFT_ID,
        date: "2026-12-16",
        text: "Cambios nuevos\n- una viñeta",
        status: "DRAFT",
        announce: true,
        createdAt: "2026-12-16T15:30:00.000Z",
        updatedAt: "2026-12-16T15:30:00.000Z",
        firstPublishedAt: null,
        ...patch,
    };
}

export function publishedNote(patch: Partial<ManagedReleaseNote> = {}): ManagedReleaseNote {
    return managedNote({
        id: PUBLISHED_ID,
        date: "2026-12-15",
        text: "Ya publicada",
        status: "PUBLISHED",
        firstPublishedAt: "2026-12-15T16:00:00.000Z",
        ...patch,
    });
}

export function managedPage(
    data: ManagedReleaseNote[],
    patch: Partial<ManagedReleaseNotePage> = {},
): ManagedReleaseNotePage {
    return { data, page: 1, limit: 20, total: data.length, totalPages: data.length === 0 ? 0 : 1, ...patch };
}
