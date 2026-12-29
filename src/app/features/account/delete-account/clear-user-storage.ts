import { HINT_KEY } from "@app/core/auth";
import { SESSION_STORAGE_KEY } from "@app/core/auth/session-store";
import { INVITATION_STORAGE_KEY } from "@app/core/invitations/pending-code";
import { PREFERENCES_KEY, TIME_ZONE_PROMPT_KEY } from "@app/core/preferences";

const HOUSEHOLD_PREFIX = "zx.household.";
const COOLDOWN_PREFIX = "zx.email-cooldown.";

// El tema se queda: es del navegador, no de la cuenta.
export function clearUserStorage(view: Window | null, userId: string | null): void {
    const household = userId === null ? [] : [`${HOUSEHOLD_PREFIX}${userId}`];
    remove(
        () => view?.localStorage,
        () => [HINT_KEY, PREFERENCES_KEY, TIME_ZONE_PROMPT_KEY, ...household],
    );
    remove(
        () => view?.sessionStorage,
        (storage) => [
            SESSION_STORAGE_KEY,
            INVITATION_STORAGE_KEY,
            ...Array.from({ length: storage.length }, (_, index) => storage.key(index) ?? "").filter(
                (key) => userId !== null && key.startsWith(COOLDOWN_PREFIX) && key.endsWith(`.${userId}`),
            ),
        ],
    );
}

function remove(open: () => Storage | undefined, keys: (storage: Storage) => readonly string[]): void {
    try {
        const storage = open();
        if (storage) {
            for (const key of keys(storage)) {
                storage.removeItem(key);
            }
        }
    } catch {
        // Sin almacenamiento (modo privado) no hay nada guardado que borrar.
    }
}
