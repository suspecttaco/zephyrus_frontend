import type { ElementRef } from "@angular/core";
import {
    afterNextRender,
    ChangeDetectionStrategy,
    Component,
    computed,
    inject,
    input,
    linkedSignal,
    signal,
    viewChild,
    type AnimationCallbackEvent,
} from "@angular/core";
import { RouterLink } from "@angular/router";
import {
    AlertComponent,
    BadgeComponent,
    buttonClasses,
    DatePipe,
    formatDate,
    leavePane,
    MoneyPipe,
    NOW,
    paneClass,
    TIME_ZONE,
    ValueFlashDirective,
} from "@app/shared";
import { isCredit, TYPE_LABELS, type Account } from "../account-model";
import { PostingFixComponent } from "./posting-fix.component";
import type { ConfirmResultView, Occurrence } from "./recurring-model";
import { confirmReturn, type ConfirmOrigin } from "./recurring-params";
import { RECURRING_TEXTS } from "./recurring-texts";

@Component({
    selector: "zx-confirm-result",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        BadgeComponent,
        DatePipe,
        MoneyPipe,
        PostingFixComponent,
        RouterLink,
        ValueFlashDirective,
    ],
    host: { class: "block" },
    template: `
        <section
            class="zx-pane zx-pane-in-forward flex flex-col gap-gutter-md rounded border border-outline-variant bg-surface p-gutter-lg"
            aria-labelledby="confirm-result-title"
            data-testid="confirm-result"
        >
            <header class="flex items-start gap-gutter-md">
                <span
                    class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-success-container text-on-success-container"
                    aria-hidden="true"
                >
                    <span class="material-symbols-outlined text-title-md">check_circle</span>
                </span>
                <div class="flex min-w-0 flex-col gap-gutter-xs">
                    <h2
                        #title
                        id="confirm-result-title"
                        tabindex="-1"
                        class="font-headline text-title-lg text-on-surface focus:outline-none"
                    >
                        {{ texts.resultTitle }}
                    </h2>
                    <p class="font-mono text-mono-lg tabular-nums text-on-surface">
                        {{ result().amountInCents | zxMoney }}
                    </p>
                </div>
            </header>

            @if (result().recovered) {
                <zx-alert variant="info" icon="task_alt">{{ texts.recovered }}</zx-alert>
            }

            <p class="text-body-md text-on-surface">
                {{ accountLine() }}
                @if (figure() !== null) {
                    <span
                        class="rounded-sm font-mono text-mono-md tabular-nums"
                        data-testid="result-figure"
                        [zxValueFlash]="figure()"
                        [zxValueFlashKey]="figureKey()"
                        >{{ figure() ?? 0 | zxMoney }}</span
                    >
                }
            </p>

            <div class="flex flex-wrap items-center gap-gutter-sm">
                @if (posting().status === "IN_PROCESS") {
                    <zx-badge tone="warning" icon="schedule">{{ texts.inProcess }}</zx-badge>
                } @else {
                    <zx-badge tone="success" icon="check_circle">{{ texts.posted }}</zx-badge>
                }
                <span class="font-label text-label-md text-on-surface-variant">{{
                    texts.paidOn(date(posting().paidDate))
                }}</span>
                <span class="font-label text-label-md text-on-surface-variant" data-testid="posted-line">{{
                    texts.postsOn(date(posting().postedDate))
                }}</span>
            </div>

            @if (posting().statement; as statement) {
                <div
                    class="flex flex-col gap-gutter-xs rounded bg-surface-container-low p-gutter-md"
                    data-testid="cycle-block"
                >
                    <p class="font-title text-title-md text-on-surface">
                        {{ texts.countsIn }}
                        <span class="font-mono tabular-nums">{{ statement.cutOffDate | zxDate: "medium" }}</span>
                    </p>
                    @if (statement.paymentDueDate; as due) {
                        <p class="text-body-md text-on-surface-variant">
                            {{ texts.paymentDue }} {{ due | zxDate: "medium" }}
                        </p>
                    }
                </div>
                @if (statement.shiftedToNextCycle) {
                    <zx-alert variant="warning" icon="update">
                        <span class="flex flex-col gap-gutter-xs">
                            <span data-testid="shift-notice">{{
                                texts.shiftNotice(date(statement.paidDateCutOffDate))
                            }}</span>
                            @if (canFix()) {
                                <span>
                                    {{ texts.shiftHint }}
                                    <button
                                        type="button"
                                        class="inline-flex min-h-11 items-center rounded font-label text-label-md underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                        [attr.aria-expanded]="fixing() ? 'true' : 'false'"
                                        (click)="fixing.set(!fixing())"
                                    >
                                        {{ texts.fixPosting }}
                                    </button>
                                </span>
                            }
                        </span>
                    </zx-alert>
                }
            }

            <div class="grid empty:hidden">
                @if (fixing() && canFix()) {
                    <div [class]="panelClass" (animate.leave)="leaveBackward($event)">
                        <div class="min-h-0">
                            <zx-posting-fix
                                [paymentId]="paymentId()"
                                [date]="result().occurrenceDate"
                                [accountId]="result().accountId"
                                [movementId]="result().movementId ?? ''"
                                [paidDate]="posting().paidDate"
                                [postedDate]="posting().postedDate"
                                (saved)="onSaved($event)"
                                (closed)="fixing.set(false)"
                                (gone)="fixing.set(false)"
                            />
                        </div>
                    </div>
                }
            </div>

            <div class="flex flex-col gap-gutter-sm sm:flex-row sm:flex-wrap sm:justify-end">
                @if (canFix() && !shifted()) {
                    <button type="button" [class]="secondaryClasses" (click)="fixing.set(!fixing())">
                        {{ texts.fixPosting }}
                    </button>
                }
                @if (posting().statement; as statement) {
                    <a
                        [class]="secondaryClasses"
                        [routerLink]="['/cuentas', result().accountId]"
                        [queryParams]="{ corte: statement.cutOffDate }"
                        >{{ texts.viewCycle }}</a
                    >
                }
                <a [class]="secondaryClasses" [routerLink]="['/pagos-recurrentes', paymentId()]">{{
                    texts.viewPayment
                }}</a>
                <a [class]="primaryClasses" [routerLink]="back().path" [queryParams]="back().queryParams">{{
                    texts.back
                }}</a>
            </div>
        </section>
    `,
})
export class ConfirmResultComponent {
    readonly result = input.required<ConfirmResultView>();
    readonly paymentId = input.required<string>();
    readonly account = input<Account | null>(null);
    readonly canWrite = input(false);
    readonly origin = input<ConfirmOrigin | null>(null);

    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);
    private readonly title = viewChild<ElementRef<HTMLElement>>("title");

    protected readonly texts = RECURRING_TEXTS;
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly panelClass = paneClass("forward");
    protected readonly fixing = signal(false);
    private readonly shownPosting = linkedSignal(() => this.result().posting);

    protected readonly posting = computed(() => this.shownPosting());
    protected readonly shifted = computed(() => this.posting().statement?.shiftedToNextCycle === true);
    protected readonly canFix = computed(() => this.canWrite() && this.result().movementId !== null);
    protected readonly back = computed(() =>
        confirmReturn(this.origin(), this.paymentId(), this.result().occurrenceDate),
    );
    protected readonly credit = computed(() => {
        const account = this.account();
        return account !== null && isCredit(account.type);
    });
    protected readonly figure = computed(() => {
        const figures = this.result().figures;
        if (figures === null) {
            return null;
        }
        return this.credit() ? figures.availableCreditInCents : figures.balanceInCents;
    });
    protected readonly figureKey = computed(() => `confirm:${this.result().accountId}:figure`);
    protected readonly accountLine = computed(() => {
        const account = this.account();
        if (account === null) {
            return this.texts.accountUnavailable;
        }
        return this.texts.accountAfter(account.name, TYPE_LABELS[account.type], this.credit());
    });

    constructor() {
        afterNextRender(() => {
            this.title()?.nativeElement.focus();
        });
    }

    protected date(value: string): string {
        return formatDate(value, { now: this.now(), timeZone: this.timeZone }, "medium");
    }

    protected leaveBackward(event: AnimationCallbackEvent): void {
        leavePane(event, "backward");
    }

    protected onSaved(occurrence: Occurrence): void {
        if (occurrence.posting !== null) {
            this.shownPosting.set(occurrence.posting);
        }
        this.fixing.set(false);
    }
}
