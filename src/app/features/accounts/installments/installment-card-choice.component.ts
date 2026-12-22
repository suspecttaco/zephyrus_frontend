import { NgTemplateOutlet } from "@angular/common";
import type { ElementRef } from "@angular/core";
import { ChangeDetectionStrategy, Component, computed, input, model, output, viewChildren } from "@angular/core";
import type { FormValueControl, ValidationError } from "@angular/forms/signals";
import { MoneyPipe } from "@app/shared";
import type { Account } from "../account-model";
import { INSTALLMENT_TEXTS } from "./installments-texts";

const TILE =
    "flex items-start gap-gutter-sm rounded border p-gutter-sm text-left transition-colors duration-state-change " +
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-60";
const SELECTED = "border-primary bg-primary-container/30";
const IDLE = "border-outline-variant bg-surface hover:bg-surface-container-low";
const ICON = "flex h-9 w-9 shrink-0 items-center justify-center rounded-md";

@Component({
    selector: "zx-installment-card-choice",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [MoneyPipe, NgTemplateOutlet],
    host: { class: "flex flex-col gap-gutter-xs" },
    template: `
        <span [id]="labelId" class="font-label text-label-lg text-on-surface">{{ label() }}</span>
        <ng-template #tileContent let-card>
            <span [class]="iconClasses(card)" aria-hidden="true">
                <span class="material-symbols-outlined text-[18px]">credit_card</span>
            </span>
            <span class="flex min-w-0 flex-col">
                <span class="truncate font-label text-label-lg text-on-surface">{{ card.name }}</span>
                <span class="font-label text-label-sm text-on-surface-variant">{{ kind }}</span>
                <span class="font-mono text-mono-md tabular-nums text-on-surface">{{
                    card.availableCreditInCents ?? 0 | zxMoney
                }}</span>
            </span>
        </ng-template>
        @if (locked()) {
            <div
                role="group"
                class="grid grid-cols-1 gap-gutter-sm sm:grid-cols-3"
                [attr.aria-labelledby]="labelId"
                data-testid="locked-card"
            >
                @for (card of lockedCards(); track card.id) {
                    <div [class]="'flex items-start gap-gutter-sm rounded border p-gutter-sm text-left ' + selected">
                        <ng-container
                            [ngTemplateOutlet]="tileContent"
                            [ngTemplateOutletContext]="{ $implicit: card }"
                        />
                    </div>
                }
            </div>
        } @else {
            <div
                role="radiogroup"
                class="grid grid-cols-1 gap-gutter-sm sm:grid-cols-3"
                [attr.aria-labelledby]="labelId"
                [attr.aria-invalid]="showErrors() ? 'true' : null"
                [attr.aria-describedby]="showErrors() ? errorsId : null"
            >
                @for (card of cards(); track card.id) {
                    <button
                        #radio
                        type="button"
                        role="radio"
                        [class]="tileClasses(card)"
                        [attr.aria-checked]="card.id === value() ? 'true' : 'false'"
                        [tabindex]="card.id === tabStop() ? 0 : -1"
                        [disabled]="disabled()"
                        (click)="select(card)"
                        (keydown)="onKeydown($event, card)"
                        (blur)="touch.emit()"
                    >
                        <ng-container
                            [ngTemplateOutlet]="tileContent"
                            [ngTemplateOutletContext]="{ $implicit: card }"
                        />
                    </button>
                }
            </div>
        }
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
export class InstallmentCardChoiceComponent implements FormValueControl<string> {
    readonly value = model("");
    readonly cards = input.required<readonly Account[]>();
    readonly label = input.required<string>();
    readonly locked = input(false);
    readonly errors = input<readonly ValidationError.WithOptionalFieldTree[]>([]);
    readonly touched = input(false);
    readonly invalid = input(false);
    readonly disabled = input(false);
    readonly touch = output();

    private readonly radios = viewChildren<ElementRef<HTMLButtonElement>>("radio");

    protected readonly kind = INSTALLMENT_TEXTS.cardKind;
    protected readonly labelId = "zx-card-choice-label";
    protected readonly errorsId = "zx-card-choice-errors";
    protected readonly messages = computed(() => [
        ...new Set(this.errors().flatMap((error) => (error.message ? [error.message] : []))),
    ]);
    protected readonly showErrors = computed(() => this.invalid() && this.touched() && this.messages().length > 0);
    protected readonly selected = SELECTED;
    protected readonly lockedCards = computed(() => this.cards().filter((card) => card.id === this.value()));
    protected readonly tabStop = computed(() => {
        const all = this.cards();
        return (all.find((card) => card.id === this.value()) ?? all.at(0))?.id;
    });

    focus(options?: FocusOptions): void {
        const index = this.cards().findIndex((card) => card.id === this.tabStop());
        if (index >= 0) {
            this.radios()[index].nativeElement.focus(options);
        }
    }

    protected tileClasses(card: Account): string {
        return `${TILE} ${card.id === this.value() ? SELECTED : IDLE}`;
    }

    protected iconClasses(card: Account): string {
        return `${ICON} ${card.id === this.value() ? "bg-primary/10 text-primary" : "bg-surface-container text-on-surface-variant"}`;
    }

    protected select(card: Account): void {
        if (!this.disabled()) {
            this.value.set(card.id);
        }
    }

    protected onKeydown(event: KeyboardEvent, current: Account): void {
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
        if (step === undefined || this.disabled()) {
            return;
        }
        event.preventDefault();
        const all = this.cards();
        const index = (all.indexOf(current) + step + all.length) % all.length;
        this.value.set(all[index].id);
        this.radios()[index].nativeElement.focus();
    }
}
