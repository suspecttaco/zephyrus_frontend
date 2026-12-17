import {
    afterNextRender,
    ChangeDetectionStrategy,
    Component,
    computed,
    effect,
    inject,
    Injector,
    input,
    output,
    signal,
    untracked,
    viewChild,
    type AnimationCallbackEvent,
} from "@angular/core";
import {
    AlertComponent,
    ButtonComponent,
    centsToInput,
    formatMoney,
    leavePane,
    MoneyFieldComponent,
    parseMoney,
} from "@app/shared";
import { payAllAmount, validateAbono, type Loan } from "./loans-investments-model";
import { LI_TEXTS } from "./loans-investments-texts";

@Component({
    selector: "zx-pay-panel",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AlertComponent, ButtonComponent, MoneyFieldComponent],
    host: { class: "block", "(keydown.escape)": "closed.emit()" },
    template: `
        <div class="grid empty:hidden">
            @if (open()) {
                <div class="zx-pane zx-pane-in-forward" (animate.leave)="leaveBackward($event)">
                    <div class="min-h-0">
                        <div
                            class="flex flex-col gap-gutter-sm rounded border border-outline-variant p-gutter-md"
                            data-testid="pay-panel"
                        >
                            <zx-money-field
                                [label]="texts.payAmountLabel"
                                placeholder="0.00"
                                [value]="amount()"
                                [invalid]="issueText() !== null"
                                [touched]="issueText() !== null"
                                [errors]="errors()"
                                (valueChange)="amount.set($event)"
                            />
                            <button
                                zxButton
                                type="button"
                                variant="secondary"
                                class="w-fit"
                                data-testid="pay-all"
                                (click)="payAll()"
                            >
                                {{ texts.payAll }}
                            </button>
                            <zx-alert variant="info" icon="balance" data-testid="pay-notice">{{
                                texts.moneyNotice
                            }}</zx-alert>
                            <div class="flex flex-col-reverse gap-gutter-sm sm:flex-row sm:justify-end">
                                <button zxButton type="button" variant="secondary" (click)="closed.emit()">
                                    {{ texts.panelBack }}
                                </button>
                                <button
                                    zxButton
                                    type="button"
                                    data-testid="pay-confirm"
                                    [loading]="busy()"
                                    [loadingLabel]="working"
                                    (click)="confirm()"
                                >
                                    {{ texts.payConfirm }}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            }
        </div>
    `,
})
export class PayPanelComponent {
    private readonly injector = inject(Injector);
    private readonly moneyField = viewChild(MoneyFieldComponent);

    readonly loan = input.required<Loan>();
    readonly open = input(false);
    readonly busy = input(false);
    readonly pay = output<number>();
    readonly closed = output();

    protected readonly texts = LI_TEXTS.loanDetail;
    protected readonly working = LI_TEXTS.working;
    protected readonly amount = signal("");
    private readonly attempted = signal(false);

    protected readonly issueText = computed(() => {
        const issue = validateAbono(this.amount(), this.loan().remainingInCents);
        if (issue === "over") {
            return this.texts.payOver(formatMoney(this.loan().remainingInCents));
        }
        return issue === "required" && this.attempted() ? this.texts.payRequired : null;
    });
    protected readonly errors = computed(() => {
        const message = this.issueText();
        return message === null ? [] : [{ kind: "amount", message }];
    });

    constructor() {
        effect(() => {
            if (this.open()) {
                untracked(() => {
                    this.amount.set("");
                    this.attempted.set(false);
                    afterNextRender(
                        () => {
                            this.moneyField()?.focus();
                        },
                        { injector: this.injector },
                    );
                });
            }
        });
    }

    protected leaveBackward(event: AnimationCallbackEvent): void {
        leavePane(event, "backward");
    }

    protected payAll(): void {
        this.amount.set(centsToInput(payAllAmount(this.loan())));
    }

    protected confirm(): void {
        this.attempted.set(true);
        const cents = parseMoney(this.amount());
        if (cents === null || validateAbono(this.amount(), this.loan().remainingInCents) !== null) {
            return;
        }
        this.pay.emit(cents);
    }
}
