import { ChangeDetectionStrategy, Component, computed, inject, input, output } from "@angular/core";
import { AuthService } from "@app/core/auth";
import { MemberDirectory } from "@app/core/groups";
import { historyKind, type HistoryKind, type Settlement, type SettlementHistoryEntry } from "@app/core/settlements";
import { ErrorStateComponent, formatDate, formatTime, NOW, TIME_ZONE, type BlockState } from "@app/shared";
import { personOf } from "./people";
import { SettlementsSkeletonComponent } from "./settlements-skeleton.component";
import { SETTLEMENT_TEXTS } from "./settlements-texts";

interface Mark {
    icon: string;
    tone: string;
}

const PRIMARY = "bg-primary-container text-on-primary-container";
const SECONDARY = "bg-secondary-container text-on-secondary-container";

// El mockup dibuja solo «creada» y «notificada»; el resto de las transiciones deriva su icono y color de ellas.
const MARKS: Record<HistoryKind | "other", Mark> = {
    created: { icon: "calculate", tone: PRIMARY },
    notified: { icon: "notifications_active", tone: SECONDARY },
    instant: { icon: "bolt", tone: "bg-success-container text-on-success-container" },
    declared: { icon: "payments", tone: "bg-warning-container text-on-warning-container" },
    rejected: { icon: "undo", tone: "bg-error-container text-on-error-container" },
    verified: { icon: "verified", tone: "bg-success-container text-on-success-container" },
    cancelled: { icon: "cancel", tone: "bg-error-container text-on-error-container" },
    other: { icon: "history", tone: SECONDARY },
};

@Component({
    selector: "zx-settlement-history",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ErrorStateComponent, SettlementsSkeletonComponent],
    host: { class: "block min-w-0" },
    template: `
        <section
            class="flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg"
            [attr.aria-label]="texts.historyTitle"
            [attr.aria-busy]="state().status === 'loading'"
        >
            <h2 id="history-heading" class="font-headline text-title-lg text-on-surface">{{ texts.historyTitle }}</h2>
            @if (state().status === "error") {
                <zx-error-state [compact]="true" [error]="state().error" (retry)="retry.emit()" />
            } @else if (state().data) {
                @if (rows().length === 0) {
                    <p class="m-0 text-body-md text-on-surface-variant" data-testid="history-empty">
                        {{ texts.historyEmpty }}
                    </p>
                } @else {
                    <ul
                        class="m-0 flex list-none flex-col divide-y divide-outline-variant p-0"
                        [attr.aria-label]="texts.historyRegion"
                    >
                        @for (row of rows(); track row.id; let index = $index) {
                            <li
                                class="zx-item-in flex items-start justify-between gap-gutter-md py-gutter-sm"
                                data-testid="history-row"
                                [style.--zx-index]="stagger(index)"
                            >
                                <div class="flex min-w-0 items-start gap-gutter-sm">
                                    <span
                                        class="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
                                        [class]="row.tone"
                                    >
                                        <span class="material-symbols-outlined text-[16px]" aria-hidden="true">{{
                                            row.icon
                                        }}</span>
                                    </span>
                                    <div class="flex min-w-0 flex-col">
                                        <span
                                            class="font-label text-label-lg text-on-surface [overflow-wrap:anywhere]"
                                            data-testid="history-phrase"
                                            >{{ row.phrase }}</span
                                        >
                                        <span
                                            class="font-body text-body-md text-on-surface-variant [overflow-wrap:anywhere]"
                                            data-testid="history-meta"
                                            >{{ row.meta }}</span
                                        >
                                        @if (row.note; as note) {
                                            <span
                                                class="font-body text-body-md text-on-surface-variant [overflow-wrap:anywhere]"
                                                data-testid="history-note"
                                                >{{ note }}</span
                                            >
                                        }
                                    </div>
                                </div>
                                <span
                                    class="shrink-0 font-mono text-label-md font-normal tabular-nums text-on-surface-variant"
                                    data-testid="history-time"
                                    >{{ row.time }}</span
                                >
                            </li>
                        }
                    </ul>
                }
            } @else {
                <zx-settlements-skeleton kind="rows" />
            }
        </section>
    `,
})
export class SettlementHistoryComponent {
    private readonly directory = inject(MemberDirectory);
    private readonly auth = inject(AuthService);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);

    readonly state = input.required<BlockState<SettlementHistoryEntry[]>>();
    readonly settlement = input.required<Settlement>();
    readonly retry = output();

    protected readonly texts = SETTLEMENT_TEXTS;
    // El mockup lista del más reciente al más antiguo.
    protected readonly rows = computed(() => {
        const me = this.auth.user()?.id ?? null;
        const { fromUserId, toUserId } = this.settlement();
        return [...(this.state().data ?? [])].reverse().map((entry) => {
            const actor = personOf(entry.actorUserId, me, this.directory);
            // El servidor solo deja actuar a quien no es parte si es gestor del hogar.
            const outsider = entry.actorUserId !== fromUserId && entry.actorUserId !== toUserId;
            const date = formatDate(entry.createdAt, { now: this.now(), timeZone: this.timeZone }, "short");
            const time = formatTime(entry.createdAt, { timeZone: this.timeZone });
            const kind = historyKind(entry);
            return {
                id: entry.id,
                ...MARKS[kind ?? "other"],
                phrase: this.texts.historyPhrase(kind, actor, entry.fromStatus, entry.toStatus),
                meta: `${actor.name}${outsider ? ` ${this.texts.adminTag}` : ""} · ${date} · ${time}`,
                time,
                note: entry.notes,
            };
        });
    });

    protected stagger(index: number): number {
        return Math.min(index, 8);
    }
}
