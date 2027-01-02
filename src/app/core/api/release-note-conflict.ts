import type { components } from "./generated/schema";

type ConflictDetailSchema = NonNullable<components["schemas"]["Error"]["error"]["details"]>[number];

export const RELEASE_NOTE_CONFLICT_REASONS = [
    "date_taken",
    "published",
    "announce_locked",
] as const satisfies readonly NonNullable<ConflictDetailSchema["reason"]>[];

export type ReleaseNoteConflictReason = (typeof RELEASE_NOTE_CONFLICT_REASONS)[number];

export function isReleaseNoteConflictReason(value: unknown): value is ReleaseNoteConflictReason {
    return RELEASE_NOTE_CONFLICT_REASONS.some((reason) => reason === value);
}
