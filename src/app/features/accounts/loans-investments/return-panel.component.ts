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
    ButtonComponent,
    leavePane,
    MoneyFieldComponent,
    SegmentedControlComponent,
    TextFieldComponent,
    type SegmentedOption,
} from "@app/shared";
import { buildReturnBody, validateReturn, type CreateReturnBody } from "./loans-investments-model";
import { LI_TEXTS } from "./loans-investments-texts";

@Component({
    selector: "zx-return-panel",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ButtonComponent, MoneyFieldComponent, SegmentedControlComponent, TextFieldComponent],
    host: { class: "block", "(keydown.escape)": "closed.emit()" },
    template: `
        <div class="grid empty:hidden">
            @if (open()) {
                <div class="zx-pane zx-pane-in-forward" (animate.leave)="leaveBackward($event)">
                    <div class="min-h-0">
                        <div
                            class="flex flex-col gap-gutter-sm rounded border border-outline-variant p-gutter-md"
                            data-testid="return-panel"
                        >
                            <zx-segmented-control
                                [label]="texts.senseLabel"
                                [options]="senseOptions"
                                [value]="sense()"
                                (valueChange)="sense.set($event === 'loss' ? 'loss' : 'gain')"
                            />
                            <zx-money-field
                                [label]="texts.amountLabel"
                                placeholder="0.00"
                                [value]="amount()"
                                [invalid]="issues().amount !== undefined"
                                [touched]="issues().amount !== undefined"
                                [errors]="wrap('amount', issues().amount)"
                                (valueChange)="amount.set($event)"
                            />
                            <zx-text-field
                                [label]="texts.descriptionLabel"
                                autocomplete="off"
                                [value]="description()"
                                [invalid]="issues().description !== undefined"
                                [touched]="issues().description !== undefined"
                                [errors]="wrap('description', issues().description)"
                                (valueChange)="description.set($event)"
                            />
                            <div class="flex flex-col-reverse gap-gutter-sm sm:flex-row sm:justify-end">
                                <button zxButton type="button" variant="secondary" (click)="closed.emit()">
                                    {{ shared.cancel }}
                                </button>
                                <button
                                    zxButton
                                    type="button"
                                    data-testid="return-confirm"
                                    [loading]="busy()"
                                    [loadingLabel]="shared.working"
                                    (click)="confirm()"
                                >
                                    {{ texts.confirm }}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            }
        </div>
    `,
})
export class ReturnPanelComponent {
    private readonly injector = inject(Injector);
    private readonly money = viewChild(MoneyFieldComponent);

    readonly open = input(false);
    readonly busy = input(false);
    readonly register = output<CreateReturnBody>();
    readonly closed = output();

    protected readonly texts = LI_TEXTS.investmentDetail.returnPanel;
    protected readonly shared = LI_TEXTS;
    protected readonly senseOptions: readonly SegmentedOption[] = [
        { value: "gain", label: LI_TEXTS.investmentDetail.returnPanel.gain },
        { value: "loss", label: LI_TEXTS.investmentDetail.returnPanel.loss },
    ];
    protected readonly sense = signal<"gain" | "loss">("gain");
    protected readonly amount = signal("");
    protected readonly description = signal("");
    private readonly attempted = signal(false);

    protected readonly issues = computed(() => {
        const found = validateReturn({ sense: this.sense(), amount: this.amount(), description: this.description() });
        return { ...found, amount: this.attempted() ? found.amount : undefined };
    });

    constructor() {
        effect(() => {
            if (this.open()) {
                untracked(() => {
                    this.sense.set("gain");
                    this.amount.set("");
                    this.description.set("");
                    this.attempted.set(false);
                    afterNextRender(
                        () => {
                            this.money()?.focus();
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

    protected wrap(kind: string, message: string | undefined) {
        return message === undefined ? [] : [{ kind, message }];
    }

    protected confirm(): void {
        this.attempted.set(true);
        const body = buildReturnBody({ sense: this.sense(), amount: this.amount(), description: this.description() });
        if (body !== null) {
            this.register.emit(body);
        }
    }
}
