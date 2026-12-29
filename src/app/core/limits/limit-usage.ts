import { computed, effect, inject, signal, untracked, type Signal } from "@angular/core";
import type { LimitedResource } from "@app/core/api";
import {
    closestUsage,
    isHouseholdResource,
    resourceNotice,
    writesNotice,
    type LimitNotice,
    type ResourceUsage,
    type WritesUsage,
} from "./limits-model";
import { LimitsService } from "./limits.service";

export interface LimitUsageOptions {
    // Fijo cuando el aviso lo pinta otra parte de la misma vista.
    noticeId?: string;
    resources?: readonly LimitedResource[];
    // Hogar de la vista o el elegido en el diálogo; solo lo usan los recursos de hogar.
    groupId?: () => string | null;
    // Falso para quien no puede crear: no se consulta ni se avisa.
    enabled?: () => boolean;
    writes?: boolean;
}

export interface LimitUsage {
    readonly noticeId: string;
    readonly notice: Signal<LimitNotice | null>;
    readonly writes: Signal<LimitNotice | null>;
    readonly full: Signal<boolean>;
    // Id del aviso que explica el bloqueo, o null si no hay bloqueo.
    readonly blockedBy: Signal<string | null>;
}

let nextId = 0;

export function limitUsage(options: LimitUsageOptions): LimitUsage {
    const limits = inject(LimitsService);
    const resources = options.resources ?? [];
    const household = resources.some(isHouseholdResource);
    const noticeId = options.noticeId ?? `limit-notice-${String(++nextId)}`;
    const usages = signal<readonly ResourceUsage[]>([]);
    const writes = signal<WritesUsage | null>(null);
    let attempt = 0;
    let lastKey: string | null = null;
    let lastVersion = 0;

    async function load(group: string | null): Promise<void> {
        const current = ++attempt;
        const own = !household || options.writes === true ? limits.mine().catch(() => null) : null;
        const shared = household && group !== null ? limits.household(group).catch(() => null) : null;
        const [mine, home] = await Promise.all([own, shared]);
        if (current !== attempt) {
            return;
        }
        usages.set((household ? home?.resources : mine?.resources) ?? []);
        writes.set(options.writes === true ? (mine?.writes ?? null) : null);
    }

    effect(() => {
        const enabled = options.enabled?.() ?? true;
        const group = household ? (options.groupId?.() ?? null) : null;
        const version = limits.version();
        const key = enabled ? (group ?? "") : null;
        if (key === lastKey && version === lastVersion) {
            return;
        }
        const changed = key !== lastKey;
        lastKey = key;
        lastVersion = version;
        untracked(() => {
            if (changed) {
                // Nada del hogar anterior se muestra mientras llega el nuevo.
                attempt++;
                usages.set([]);
                writes.set(null);
            }
            if (key !== null) {
                void load(group);
            }
        });
    });

    const notice = computed(() => resourceNotice(closestUsage(usages(), resources)));
    const full = computed(() => notice()?.tone === "error");
    return {
        noticeId,
        notice,
        writes: computed(() => writesNotice(writes())),
        full,
        blockedBy: computed(() => (full() ? noticeId : null)),
    };
}
