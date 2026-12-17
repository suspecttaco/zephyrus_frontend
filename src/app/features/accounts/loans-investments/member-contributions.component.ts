import { ChangeDetectionStrategy, Component, computed, inject, input, output } from "@angular/core";
import { AuthService } from "@app/core/auth";
import { MemberDirectory } from "@app/core/groups";
import {
    AlertComponent,
    AvatarComponent,
    ErrorStateComponent,
    MoneyPipe,
    ProgressBarComponent,
    SkeletonComponent,
    ValueFlashDirective,
    type BlockState,
} from "@app/shared";
import { memberTotals, type Contribution } from "./loans-investments-model";
import { LI_TEXTS } from "./loans-investments-texts";
import { personOf } from "./person";

@Component({
    selector: "zx-member-contributions",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        AvatarComponent,
        ErrorStateComponent,
        MoneyPipe,
        ProgressBarComponent,
        SkeletonComponent,
        ValueFlashDirective,
    ],
    host: { class: "block" },
    template: `
        <section
            class="flex flex-col gap-gutter-md rounded border border-outline-variant bg-surface p-gutter-lg"
            aria-labelledby="member-contributions-heading"
            [attr.aria-busy]="state().status === 'loading'"
        >
            <h2 id="member-contributions-heading" class="font-headline text-title-lg text-on-surface">
                {{ texts.byMemberTitle }}
            </h2>
            @if (state().status === "error") {
                <zx-error-state [compact]="true" [error]="state().error" (retry)="retry.emit()" />
            } @else if (state().data; as list) {
                @if (totals().rows.length === 0) {
                    <p class="m-0 text-body-md text-on-surface-variant" data-testid="by-member-empty">
                        {{ texts.byMemberEmpty }}
                    </p>
                } @else {
                    <ul class="m-0 flex list-none flex-col gap-gutter-md p-0" [attr.aria-label]="texts.byMemberRegion">
                        @for (row of totals().rows; track row.userId; let index = $index) {
                            <li
                                class="zx-item-in flex flex-col gap-gutter-xs"
                                [style.--zx-index]="index"
                                data-testid="member-row"
                            >
                                <span class="flex flex-wrap items-center justify-between gap-gutter-sm">
                                    <span class="flex min-w-0 items-center gap-gutter-sm">
                                        <zx-avatar
                                            size="sm"
                                            [name]="person(row.userId).known ? person(row.userId).name : null"
                                            [tone]="person(row.userId).known ? 'primary' : 'neutral'"
                                        />
                                        <span
                                            class="font-title text-title-md text-on-surface [overflow-wrap:anywhere]"
                                            data-testid="member-name"
                                            >{{ person(row.userId).name }}</span
                                        >
                                    </span>
                                    <span class="flex items-baseline gap-gutter-sm">
                                        <span
                                            class="font-mono text-mono-md tabular-nums text-on-surface"
                                            data-testid="member-amount"
                                            [zxValueFlash]="row.amountInCents"
                                            >{{ row.amountInCents | zxMoney }}</span
                                        >
                                        <span
                                            class="font-label text-label-lg text-on-surface-variant"
                                            data-testid="member-share"
                                            >{{ texts.share(row.percent) }}</span
                                        >
                                    </span>
                                </span>
                                <zx-progress-bar
                                    [label]="person(row.userId).name"
                                    [value]="row.percent"
                                    [valueText]="texts.share(row.percent)"
                                />
                            </li>
                        }
                    </ul>
                    @if (!totals().complete) {
                        <zx-alert variant="info" icon="info" data-testid="truncated">{{ texts.truncated }}</zx-alert>
                    }
                }
            } @else {
                <zx-skeleton kind="list" [rows]="2" />
            }
        </section>
    `,
})
export class MemberContributionsComponent {
    private readonly directory = inject(MemberDirectory);
    private readonly auth = inject(AuthService);

    readonly state = input.required<BlockState<Contribution[]>>();
    readonly investedInCents = input.required<number>();
    readonly retry = output();

    protected readonly texts = LI_TEXTS.investmentDetail;
    protected readonly totals = computed(() => memberTotals(this.state().data ?? [], this.investedInCents()));

    protected person(userId: string) {
        return personOf(userId, this.auth.user()?.id ?? null, this.directory);
    }
}
