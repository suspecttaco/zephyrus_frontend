import { ChangeDetectionStrategy, Component, computed, inject, input, output } from "@angular/core";
import { AuthService } from "@app/core/auth";
import { MemberDirectory } from "@app/core/groups";
import { historyKind, type Settlement, type SettlementHistoryEntry } from "@app/core/settlements";
import {
    AvatarComponent,
    ErrorStateComponent,
    formatDate,
    formatTime,
    NOW,
    SkeletonComponent,
    TIME_ZONE,
    type BlockState,
} from "@app/shared";
import { personOf } from "./people";
import { SETTLEMENT_TEXTS } from "./settlements-texts";

@Component({
    selector: "zx-settlement-history",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AvatarComponent, ErrorStateComponent, SkeletonComponent],
    host: { class: "block" },
    template: `
        <section
            class="flex flex-col gap-gutter-md"
            aria-labelledby="history-heading"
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
                    <ol class="m-0 flex list-none flex-col gap-gutter-sm p-0" [attr.aria-label]="texts.historyRegion">
                        @for (row of rows(); track row.id; let index = $index) {
                            <li
                                class="zx-item-in flex items-start gap-gutter-md rounded border border-outline-variant bg-surface p-gutter-md"
                                data-testid="history-row"
                                [style.--zx-index]="stagger(index)"
                            >
                                <zx-avatar
                                    size="sm"
                                    [name]="row.known ? row.author : null"
                                    [tone]="row.known ? 'primary' : 'neutral'"
                                />
                                <span class="flex min-w-0 flex-col gap-gutter-xs">
                                    <span
                                        class="font-title text-title-md text-on-surface [overflow-wrap:anywhere]"
                                        data-testid="history-phrase"
                                        >{{ row.phrase }}</span
                                    >
                                    <span
                                        class="font-label text-label-md text-on-surface-variant [overflow-wrap:anywhere]"
                                        data-testid="history-meta"
                                        >{{ row.meta }}</span
                                    >
                                    @if (row.note; as note) {
                                        <span
                                            class="text-body-md text-on-surface [overflow-wrap:anywhere]"
                                            data-testid="history-note"
                                            >{{ note }}</span
                                        >
                                    }
                                </span>
                            </li>
                        }
                    </ol>
                }
            } @else {
                <zx-skeleton kind="list" [rows]="3" />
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
    protected readonly rows = computed(() => {
        const me = this.auth.user()?.id ?? null;
        const { fromUserId, toUserId } = this.settlement();
        return (this.state().data ?? []).map((entry) => {
            const actor = personOf(entry.actorUserId, me, this.directory);
            // El servidor solo deja actuar a quien no es parte si es gestor del hogar.
            const outsider = entry.actorUserId !== fromUserId && entry.actorUserId !== toUserId;
            const date = formatDate(entry.createdAt, { now: this.now(), timeZone: this.timeZone }, "short");
            const time = formatTime(entry.createdAt, { timeZone: this.timeZone });
            return {
                id: entry.id,
                known: actor.known,
                author: actor.name,
                phrase: this.texts.historyPhrase(historyKind(entry), actor, entry.fromStatus, entry.toStatus),
                meta: `${actor.name}${outsider ? ` ${this.texts.adminTag}` : ""} · ${date} · ${time}`,
                note: entry.notes,
            };
        });
    });

    protected stagger(index: number): number {
        return Math.min(index, 8);
    }
}
