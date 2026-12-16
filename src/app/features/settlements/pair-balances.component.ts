import { ChangeDetectionStrategy, Component, computed, inject, input, output } from "@angular/core";
import { RouterLink } from "@angular/router";
import { AuthService } from "@app/core/auth";
import type { DirectBalance } from "@app/core/balances";
import { MemberDirectory } from "@app/core/groups";
import { pairVerdict, type ActionContext } from "@app/core/settlements";
import {
    AvatarComponent,
    buttonClasses,
    EmptyStateComponent,
    ErrorStateComponent,
    formatMoney,
    SkeletonComponent,
    ValueFlashDirective,
    type BlockState,
} from "@app/shared";
import { personOf, type Person } from "./people";
import { SETTLEMENT_TEXTS } from "./settlements-texts";

const MAX_STAGGER = 8;

interface PairView {
    key: string;
    debtor: Person;
    creditor: Person;
    amount: number;
    sentence: string;
    verdict: ReturnType<typeof pairVerdict>;
    mine: boolean;
    query: { de: string; a: string };
}

@Component({
    selector: "zx-pair-balances",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AvatarComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        RouterLink,
        SkeletonComponent,
        ValueFlashDirective,
    ],
    host: { class: "block" },
    template: `
        <section
            id="saldos-por-pares"
            class="flex scroll-mt-gutter-lg flex-col gap-gutter-md rounded border border-outline-variant bg-surface p-gutter-lg"
            aria-labelledby="pairs-heading"
            [attr.aria-busy]="state().status === 'loading'"
        >
            <h2 id="pairs-heading" tabindex="-1" class="font-headline text-title-lg text-on-surface focus:outline-none">
                {{ texts.pairsTitle }}
            </h2>
            @if (state().status === "error") {
                <zx-error-state [compact]="true" [error]="state().error" (retry)="retry.emit()" />
            } @else if (state().data) {
                @if (rows().length === 0) {
                    <zx-empty-state
                        icon="balance"
                        [title]="texts.pairsEmptyTitle"
                        [message]="texts.pairsEmptyMessage"
                    />
                } @else {
                    <ul class="m-0 flex list-none flex-col gap-gutter-sm p-0" [attr.aria-label]="texts.pairsRegion">
                        @for (row of rows(); track row.key; let index = $index) {
                            <li
                                class="zx-item-in flex flex-col gap-gutter-sm rounded border p-gutter-md sm:flex-row sm:items-center sm:justify-between"
                                [class]="
                                    row.mine ? 'border-primary bg-surface-container-low' : 'border-outline-variant'
                                "
                                data-testid="pair-row"
                                [style.--zx-index]="stagger(index)"
                            >
                                <div class="flex min-w-0 items-center gap-gutter-sm">
                                    <zx-avatar
                                        size="sm"
                                        [name]="row.debtor.known ? row.debtor.name : null"
                                        [tone]="row.debtor.known ? 'primary' : 'neutral'"
                                    />
                                    <zx-avatar
                                        size="sm"
                                        [name]="row.creditor.known ? row.creditor.name : null"
                                        [tone]="row.creditor.known ? 'primary' : 'neutral'"
                                    />
                                    <span
                                        class="font-title text-title-md text-on-surface [overflow-wrap:anywhere]"
                                        data-testid="pair-sentence"
                                        >{{ row.sentence }}</span
                                    >
                                </div>
                                <div class="flex flex-col gap-gutter-xs sm:items-end">
                                    <span
                                        class="font-mono text-mono-md tabular-nums text-on-surface"
                                        data-testid="pair-amount"
                                        [zxValueFlash]="row.amount"
                                        >{{ money(row.amount) }}</span
                                    >
                                    @if (row.verdict === "settle") {
                                        <a
                                            [class]="primaryClasses"
                                            data-testid="pair-settle"
                                            routerLink="/liquidaciones/nueva"
                                            [queryParams]="row.query"
                                            [attr.aria-label]="settleAria(row)"
                                            >{{ texts.settle }}</a
                                        >
                                    } @else if (row.verdict === "creditor_waits") {
                                        <span
                                            class="font-label text-label-md text-on-surface-variant"
                                            data-testid="pair-waits"
                                            >{{ texts.registeredBy(row.debtor.name) }}</span
                                        >
                                    }
                                </div>
                            </li>
                        }
                    </ul>
                }
            } @else {
                <zx-skeleton kind="list" [rows]="3" />
            }
        </section>
    `,
})
export class PairBalancesComponent {
    private readonly directory = inject(MemberDirectory);
    private readonly auth = inject(AuthService);

    readonly state = input.required<BlockState<DirectBalance[]>>();
    readonly ctx = input.required<ActionContext>();
    readonly retry = output();

    protected readonly texts = SETTLEMENT_TEXTS;
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly rows = computed<PairView[]>(() => {
        const me = this.auth.user()?.id ?? null;
        return (this.state().data ?? []).map((pair) => {
            const debtor = personOf(pair.debtorId, me, this.directory);
            const creditor = personOf(pair.creditorId, me, this.directory);
            return {
                key: `${pair.debtorId}|${pair.creditorId}`,
                debtor,
                creditor,
                amount: pair.amountInCents,
                sentence: this.texts.owes(debtor, creditor),
                verdict: pairVerdict(pair, this.ctx()),
                mine: debtor.isMe || creditor.isMe,
                query: { de: pair.debtorId, a: pair.creditorId },
            };
        });
    });

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }

    protected money(cents: number): string {
        return formatMoney(cents);
    }

    protected settleAria(row: PairView): string {
        return this.texts.settleAria(row.debtor, row.creditor, formatMoney(row.amount));
    }
}
