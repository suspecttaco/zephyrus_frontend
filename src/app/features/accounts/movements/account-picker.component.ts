import type { ElementRef } from "@angular/core";
import {
    ChangeDetectionStrategy,
    Component,
    computed,
    effect,
    input,
    model,
    output,
    signal,
    untracked,
    viewChildren,
} from "@angular/core";
import type { FormValueControl, ValidationError } from "@angular/forms/signals";
import { MoneyPipe, ValueFlashDirective } from "@app/shared";
import { isCredit, TYPE_ICONS, TYPE_LABELS, type Account } from "../account-model";
import { MOVEMENT_TEXTS } from "./movements-texts";

const CARD =
    "flex min-h-11 w-full items-center gap-gutter-md rounded border p-gutter-md text-left transition-colors duration-state-change " +
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-[0.98] motion-reduce:active:scale-100 " +
    "disabled:cursor-not-allowed disabled:opacity-60";
const SELECTED = "border-primary bg-surface-container-low";
const IDLE = "border-outline-variant bg-surface hover:border-outline hover:bg-surface-container-low";

let nextId = 0;

@Component({
    selector: "zx-account-picker",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [MoneyPipe, ValueFlashDirective],
    host: { class: "flex flex-col gap-gutter-xs" },
    template: `
        <span [id]="labelId" class="font-label text-label-lg text-on-surface">{{ label() }}</span>
        <div
            role="radiogroup"
            class="grid grid-cols-1 gap-gutter-sm sm:grid-cols-2 lg:grid-cols-3"
            [attr.aria-labelledby]="labelId"
            [attr.aria-describedby]="showErrors() ? errorsId : null"
            [attr.aria-invalid]="showErrors() ? 'true' : null"
            [class.zx-field-shake]="shaking()"
            (animationend)="shaking.set(false)"
        >
            @for (account of accounts(); track account.id) {
                <button
                    #radio
                    type="button"
                    role="radio"
                    [class]="cardClasses(account)"
                    [attr.aria-checked]="account.id === value() ? 'true' : 'false'"
                    [tabindex]="account.id === tabStop() ? 0 : -1"
                    [disabled]="disabled()"
                    (click)="select(account)"
                    (keydown)="onKeydown($event, account)"
                    (blur)="touch.emit()"
                >
                    <span
                        class="flex h-10 w-10 shrink-0 items-center justify-center rounded bg-surface-container text-on-surface"
                        aria-hidden="true"
                    >
                        <span class="material-symbols-outlined text-title-md">{{ icon(account) }}</span>
                    </span>
                    <span class="flex min-w-0 flex-col">
                        <span class="font-title text-title-md text-on-surface break-words">{{ account.name }}</span>
                        <span class="font-label text-label-md text-on-surface-variant">
                            {{ typeLabel(account) }} · {{ amountLabel(account) }}
                            <span
                                class="rounded-sm font-mono text-mono-md tabular-nums text-on-surface"
                                [zxValueFlash]="amount(account)"
                                >{{ amount(account) | zxMoney }}</span
                            >
                        </span>
                    </span>
                </button>
            }
        </div>
        @if (showErrors()) {
            @for (key of [messageKey()]; track key) {
                <ul [id]="errorsId" class="zx-error-msg m-0 flex list-none flex-col gap-gutter-xs p-0">
                    @for (message of messages(); track message) {
                        <li class="font-label text-label-md text-error flex items-start gap-gutter-xs">
                            <span class="material-symbols-outlined text-title-md shrink-0" aria-hidden="true"
                                >error</span
                            >
                            <span>{{ message }}</span>
                        </li>
                    }
                </ul>
            }
        }
    `,
})
export class AccountPickerComponent implements FormValueControl<string> {
    readonly value = model("");
    readonly accounts = input.required<readonly Account[]>();
    readonly label = input.required<string>();
    readonly errors = input<readonly ValidationError.WithOptionalFieldTree[]>([]);
    readonly touched = input(false);
    readonly invalid = input(false);
    readonly disabled = input(false);
    readonly touch = output();

    private readonly radios = viewChildren<ElementRef<HTMLButtonElement>>("radio");
    private readonly id = nextId++;

    protected readonly labelId = `account-picker-${String(this.id)}-label`;
    protected readonly errorsId = `account-picker-${String(this.id)}-errors`;
    protected readonly messages = computed(() => [
        ...new Set(this.errors().flatMap((error) => (error.message ? [error.message] : []))),
    ]);
    protected readonly messageKey = computed(() => this.messages().join("\u0000"));
    protected readonly showErrors = computed(() => this.invalid() && this.touched() && this.messages().length > 0);
    protected readonly shaking = signal(false);
    protected readonly tabStop = computed(() => {
        const all = this.accounts();
        return (all.find((account) => account.id === this.value()) ?? all.at(0))?.id;
    });

    private shownKey: string | null = null;

    constructor() {
        effect(() => {
            const key = this.showErrors() ? this.messageKey() : null;
            untracked(() => {
                if (key !== null && key !== this.shownKey) {
                    this.shaking.set(true);
                }
                this.shownKey = key;
            });
        });
    }

    focus(options?: FocusOptions): void {
        const index = this.accounts().findIndex((account) => account.id === this.tabStop());
        if (index >= 0) {
            this.radios()[index].nativeElement.focus(options);
        }
    }

    protected cardClasses(account: Account): string {
        return `${CARD} ${account.id === this.value() ? SELECTED : IDLE}`;
    }

    protected icon(account: Account): string {
        return TYPE_ICONS[account.type];
    }

    protected typeLabel(account: Account): string {
        return TYPE_LABELS[account.type];
    }

    protected amountLabel(account: Account): string {
        return isCredit(account.type) ? MOVEMENT_TEXTS.available : MOVEMENT_TEXTS.balanceLabel;
    }

    protected amount(account: Account): number {
        return isCredit(account.type) ? (account.availableCreditInCents ?? 0) : account.balanceInCents;
    }

    protected select(account: Account): void {
        if (!this.disabled()) {
            this.value.set(account.id);
        }
    }

    protected onKeydown(event: KeyboardEvent, current: Account): void {
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
        if (step === undefined || this.disabled()) {
            return;
        }
        event.preventDefault();
        const all = this.accounts();
        const index = (all.indexOf(current) + step + all.length) % all.length;
        this.value.set(all[index].id);
        this.radios()[index].nativeElement.focus();
    }
}
