import { ChangeDetectionStrategy, Component, computed, inject, input, output } from "@angular/core";
import { RouterLink } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { MemberDirectory } from "@app/core/groups";
import type { DebtSummary } from "@app/core/household-debts";
import {
    AvatarComponent,
    ErrorStateComponent,
    formatMoney,
    MoneyPipe,
    ValueFlashDirective,
    type BlockState,
} from "@app/shared";
import { DebtsSkeletonComponent } from "./debts-skeleton.component";
import { DEBT_TEXTS } from "./debts-texts";
import { personOf, plainName } from "./people";

const MAX_STAGGER = 6;
const CARD = "rounded-lg border border-outline-variant bg-surface p-gutter-lg";

@Component({
    selector: "zx-debts-summary",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AvatarComponent, DebtsSkeletonComponent, ErrorStateComponent, MoneyPipe, RouterLink, ValueFlashDirective],
    host: { class: "flex flex-col gap-gutter-lg" },
    template: `
        <section
            class="grid grid-cols-1 gap-gutter-md sm:grid-cols-3"
            [attr.aria-label]="texts.summaryRegion"
            [attr.aria-busy]="state().status === 'loading'"
        >
            @if (state().status === "error") {
                <zx-error-state class="sm:col-span-3" [compact]="true" [error]="state().error" (retry)="retry.emit()" />
            } @else if (state().data; as data) {
                <article [class]="card + ' zx-item-in flex flex-col gap-1'" data-testid="card-owed">
                    <span class="font-label text-label-md text-on-surface-variant">{{ texts.owedToMe }}</span>
                    <span
                        class="w-fit font-mono text-headline-md font-medium tabular-nums text-primary"
                        data-testid="owed-amount"
                        [zxValueFlash]="data.owedToMeInCents"
                        >{{ data.owedToMeInCents | zxMoney }}</span
                    >
                    <span class="font-label text-label-sm text-on-surface-variant" data-testid="owed-count">{{
                        texts.openCount(data.owedToMeCount)
                    }}</span>
                </article>
                <article
                    [class]="card + ' zx-item-in flex flex-col gap-1'"
                    style="--zx-index: 1"
                    data-testid="card-owe"
                >
                    <span class="font-label text-label-md text-on-surface-variant">{{ texts.iOwe }}</span>
                    <span
                        class="w-fit font-mono text-headline-md font-medium tabular-nums text-error"
                        data-testid="owe-amount"
                        [zxValueFlash]="data.iOweInCents"
                        >{{ data.iOweInCents | zxMoney }}</span
                    >
                    <span class="font-label text-label-sm text-on-surface-variant" data-testid="owe-count">{{
                        texts.openCount(data.iOweCount)
                    }}</span>
                </article>
                <article
                    [class]="card + ' zx-item-in flex flex-col gap-1'"
                    style="--zx-index: 2"
                    data-testid="card-disputed"
                >
                    <span class="font-label text-label-md text-on-surface-variant">{{ texts.disputedTitle }}</span>
                    <span
                        class="w-fit font-mono text-headline-md font-medium tabular-nums text-on-surface"
                        data-testid="disputed-amount"
                        [zxValueFlash]="data.disputedInCents"
                        >{{ data.disputedInCents | zxMoney }}</span
                    >
                    <span class="font-label text-label-sm text-on-surface-variant">{{ texts.disputedHelp }}</span>
                </article>
            } @else {
                <zx-debts-skeleton class="sm:col-span-3" kind="summary" />
            }
        </section>

        @if (state().data) {
            <section
                [class]="card + ' zx-item-in flex flex-col gap-gutter-md'"
                [attr.aria-label]="texts.byPersonTitle"
                data-testid="by-person"
            >
                <h2 class="font-headline text-title-lg text-on-surface">{{ texts.byPersonTitle }}</h2>
                @if (people().length > 0) {
                    <ul class="m-0 grid list-none grid-cols-1 gap-gutter-sm p-0 sm:grid-cols-2">
                        @for (row of people(); track row.userId; let index = $index) {
                            <li
                                class="zx-item-in flex min-w-0 items-center justify-between gap-gutter-md rounded-md border border-outline-variant bg-surface-container-low p-gutter-md"
                                [style.--zx-index]="stagger(index)"
                                data-testid="person-row"
                            >
                                <span class="flex min-w-0 items-center gap-gutter-sm">
                                    <zx-avatar
                                        size="row"
                                        [name]="row.avatar"
                                        [tone]="row.owedToMe > 0 ? 'container' : 'muted'"
                                    />
                                    <span class="flex min-w-0 flex-col">
                                        <span
                                            class="font-label text-label-lg text-on-surface [overflow-wrap:anywhere]"
                                            data-testid="person-name"
                                            >{{ row.person.name }}</span
                                        >
                                        @if (row.owedToMe > 0) {
                                            <span
                                                class="font-label text-label-sm text-primary"
                                                data-testid="person-owes-you"
                                                >{{ texts.theyOweYou(row.owedToMeText) }}</span
                                            >
                                        }
                                        @if (row.iOwe > 0) {
                                            <span
                                                class="font-label text-label-sm text-error"
                                                data-testid="person-you-owe"
                                                >{{ texts.youOweThem(row.iOweText) }}</span
                                            >
                                        }
                                        @if (row.disputed > 0) {
                                            <span
                                                class="font-label text-label-sm text-on-surface-variant"
                                                data-testid="person-disputed"
                                                >{{ texts.disputedBadge(row.disputedText) }}</span
                                            >
                                        }
                                    </span>
                                </span>
                                <span
                                    class="flex shrink-0 flex-col items-end font-mono text-title-md font-medium tabular-nums"
                                >
                                    @if (row.owedToMe > 0) {
                                        <span class="text-primary" data-testid="person-owes-you-amount"
                                            >+{{ row.owedToMeText }}</span
                                        >
                                    }
                                    @if (row.iOwe > 0) {
                                        <span class="text-error" data-testid="person-you-owe-amount"
                                            >-{{ row.iOweText }}</span
                                        >
                                    }
                                </span>
                            </li>
                        }
                    </ul>
                }
                <div
                    class="flex flex-wrap items-center gap-gutter-sm rounded-md border border-outline-variant bg-surface-container px-gutter-md py-gutter-sm"
                    data-testid="summary-note"
                >
                    <span
                        class="material-symbols-outlined shrink-0 text-[18px] text-on-surface-variant"
                        aria-hidden="true"
                        >info</span
                    >
                    <span class="font-body text-body-md text-on-surface-variant"
                        >{{ texts.summaryNoteBefore }}
                        <a
                            class="font-label text-label-lg text-primary underline underline-offset-2 hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                            routerLink="/balances"
                            >{{ texts.balances }}</a>.</span
                    >
                </div>
            </section>
        }
    `,
})
export class DebtsSummaryComponent {
    private readonly directory = inject(MemberDirectory);
    private readonly auth = inject(AuthService);

    readonly state = input.required<BlockState<DebtSummary>>();
    readonly retry = output();

    protected readonly texts = DEBT_TEXTS;
    protected readonly card = CARD;
    protected readonly people = computed(() =>
        (this.state().data?.byPerson ?? []).map((row) => ({
            userId: row.userId,
            person: personOf(row.userId, this.auth.user()?.id ?? null, this.directory),
            avatar: plainName(row.userId, this.directory),
            owedToMe: row.owedToMeInCents,
            iOwe: row.iOweInCents,
            disputed: row.disputedInCents,
            owedToMeText: formatMoney(row.owedToMeInCents),
            iOweText: formatMoney(row.iOweInCents),
            disputedText: formatMoney(row.disputedInCents),
        })),
    );

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }
}
