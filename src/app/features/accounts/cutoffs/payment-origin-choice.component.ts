import type { ElementRef } from "@angular/core";
import { ChangeDetectionStrategy, Component, computed, input, model, output, viewChildren } from "@angular/core";
import type { FormValueControl, ValidationError } from "@angular/forms/signals";
import { MoneyPipe } from "@app/shared";
import { TYPE_ICONS, TYPE_LABELS, type Account } from "../account-model";
import { CUTOFF_TEXTS } from "./cutoffs-texts";

const TILE =
    "flex items-start gap-gutter-sm rounded border p-gutter-sm text-left transition-colors duration-state-change " +
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-60";
const SELECTED = "border-primary bg-primary-container/30";
const IDLE = "border-outline-variant bg-surface hover:bg-surface-container-low";
const ICON = "flex h-9 w-9 shrink-0 items-center justify-center rounded-md";

let nextId = 0;

@Component({
    selector: "zx-payment-origin-choice",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [MoneyPipe],
    host: { class: "flex flex-col gap-gutter-xs" },
    template: `
        <span [id]="labelId" class="font-label text-label-lg text-on-surface">{{ label() }}</span>
        <div
            role="radiogroup"
            class="grid grid-cols-1 gap-gutter-sm sm:grid-cols-3"
            [attr.aria-labelledby]="labelId"
            [attr.aria-invalid]="showErrors() ? 'true' : null"
            [attr.aria-describedby]="showErrors() ? errorsId : null"
        >
            @for (account of accounts(); track account.id) {
                <button
                    #radio
                    type="button"
                    role="radio"
                    [class]="tileClasses(account)"
                    [attr.aria-checked]="account.id === value() ? 'true' : 'false'"
                    [tabindex]="account.id === tabStop() ? 0 : -1"
                    [disabled]="disabled()"
                    (click)="select(account)"
                    (keydown)="onKeydown($event, account)"
                    (blur)="touch.emit()"
                >
                    <span [class]="iconClasses(account)" aria-hidden="true">
                        <span class="material-symbols-outlined text-[18px]">{{ icon(account) }}</span>
                    </span>
                    <span class="flex min-w-0 flex-col">
                        <span class="truncate font-label text-label-lg text-on-surface">{{ account.name }}</span>
                        <span class="font-label text-label-sm text-on-surface-variant">{{ kind(account) }}</span>
                        <span class="font-mono text-mono-md tabular-nums text-on-surface">{{
                            account.balanceInCents | zxMoney
                        }}</span>
                        @if (short(account)) {
                            <span class="font-label text-label-sm text-error">{{ insufficient }}</span>
                        }
                    </span>
                </button>
            }
        </div>
        @if (showErrors()) {
            <ul [id]="errorsId" class="zx-error-msg m-0 flex list-none flex-col gap-gutter-xs p-0">
                @for (message of messages(); track message) {
                    <li class="flex items-start gap-gutter-xs font-label text-label-md text-error">
                        <span class="material-symbols-outlined shrink-0 text-title-md" aria-hidden="true">error</span>
                        <span>{{ message }}</span>
                    </li>
                }
            </ul>
        }
    `,
})
export class PaymentOriginChoiceComponent implements FormValueControl<string> {
    readonly value = model("");
    readonly accounts = input.required<readonly Account[]>();
    readonly label = input.required<string>();
    readonly errors = input<readonly ValidationError.WithOptionalFieldTree[]>([]);
    readonly touched = input(false);
    readonly invalid = input(false);
    readonly disabled = input(false);
    readonly needed = input<number | null>(null);
    readonly touch = output();

    private readonly radios = viewChildren<ElementRef<HTMLButtonElement>>("radio");
    private readonly id = nextId++;

    protected readonly insufficient = CUTOFF_TEXTS.originInsufficient;
    protected readonly labelId = `zx-origin-choice-${String(this.id)}-label`;
    protected readonly errorsId = `zx-origin-choice-${String(this.id)}-errors`;
    protected readonly messages = computed(() => [
        ...new Set(this.errors().flatMap((error) => (error.message ? [error.message] : []))),
    ]);
    protected readonly showErrors = computed(() => this.invalid() && this.touched() && this.messages().length > 0);
    protected readonly tabStop = computed(() => {
        const all = this.accounts();
        return (all.find((account) => account.id === this.value()) ?? all.at(0))?.id;
    });

    focus(options?: FocusOptions): void {
        const index = this.accounts().findIndex((account) => account.id === this.tabStop());
        if (index >= 0) {
            this.radios()[index].nativeElement.focus(options);
        }
    }

    protected tileClasses(account: Account): string {
        return `${TILE} ${account.id === this.value() ? SELECTED : IDLE}`;
    }

    protected iconClasses(account: Account): string {
        return `${ICON} ${account.id === this.value() ? "bg-primary/10 text-primary" : "bg-surface-container text-on-surface-variant"}`;
    }

    protected icon(account: Account): string {
        return TYPE_ICONS[account.type];
    }

    protected kind(account: Account): string {
        return CUTOFF_TEXTS.originKind(TYPE_LABELS[account.type]);
    }

    protected short(account: Account): boolean {
        const needed = this.needed();
        return needed !== null && account.balanceInCents < needed;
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
