import type { ElementRef } from "@angular/core";
import { ChangeDetectionStrategy, Component, input, output, viewChildren } from "@angular/core";
import type { ParticipationParam, StateParam } from "./debts-params";
import { DEBT_TEXTS } from "./debts-texts";

const CHIP =
    "min-h-11 rounded-full px-gutter-sm font-label text-label-md transition duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:min-h-0 md:py-1.5";
const CHIP_ACTIVE = "bg-primary-container text-on-primary-container";
const CHIP_IDLE = "bg-surface-container text-on-surface-variant hover:text-on-surface";

interface Option<T extends string> {
    value: T;
    label: string;
}

@Component({
    selector: "zx-debts-filters",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: {
        class: "flex flex-col gap-gutter-sm border-b border-outline-variant pb-gutter-sm sm:flex-row sm:items-center sm:justify-between",
    },
    template: `
        <div class="flex flex-wrap items-center gap-gutter-xs" role="group" [attr.aria-label]="texts.stateLabel">
            @for (option of states; track option.value) {
                <button
                    #stateChip
                    type="button"
                    [class]="classes(option.value === state())"
                    [attr.aria-pressed]="option.value === state() ? 'true' : 'false'"
                    [attr.data-testid]="'state-' + option.value"
                    (click)="stateChange.emit(option.value)"
                    (keydown)="onKey($event, stateChips(), option.value, states)"
                >
                    {{ option.label }}
                </button>
            }
        </div>
        <div
            class="flex flex-wrap items-center gap-gutter-xs"
            role="group"
            [attr.aria-label]="texts.participationLabel"
        >
            @for (option of participations; track option.value) {
                <button
                    #participationChip
                    type="button"
                    [class]="classes(option.value === participation())"
                    [attr.aria-pressed]="option.value === participation() ? 'true' : 'false'"
                    [attr.data-testid]="'participation-' + option.value"
                    (click)="participationChange.emit(option.value)"
                    (keydown)="onKey($event, participationChips(), option.value, participations)"
                >
                    {{ option.label }}
                </button>
            }
        </div>
    `,
})
export class DebtsFiltersComponent {
    readonly state = input.required<StateParam>();
    readonly participation = input.required<ParticipationParam>();
    readonly stateChange = output<StateParam>();
    readonly participationChange = output<ParticipationParam>();

    private readonly stateChips = viewChildren<ElementRef<HTMLButtonElement>>("stateChip");
    private readonly participationChips = viewChildren<ElementRef<HTMLButtonElement>>("participationChip");

    protected readonly texts = DEBT_TEXTS;
    protected readonly states: readonly Option<StateParam>[] = (
        Object.keys(DEBT_TEXTS.stateOptions) as StateParam[]
    ).map((value) => ({ value, label: DEBT_TEXTS.stateOptions[value] }));
    protected readonly participations: readonly Option<ParticipationParam>[] = (
        Object.keys(DEBT_TEXTS.participationOptions) as ParticipationParam[]
    ).map((value) => ({ value, label: DEBT_TEXTS.participationOptions[value] }));

    protected classes(active: boolean): string {
        return `${CHIP} ${active ? CHIP_ACTIVE : CHIP_IDLE}`;
    }

    // Las flechas solo mueven el foco; Enter o Espacio eligen.
    protected onKey<T extends string>(
        event: KeyboardEvent,
        chips: readonly ElementRef<HTMLButtonElement>[],
        current: T,
        options: readonly Option<T>[],
    ): void {
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
        if (step === undefined) {
            return;
        }
        event.preventDefault();
        const count = options.length;
        const index = options.findIndex((option) => option.value === current);
        chips[(index + step + count) % count]?.nativeElement.focus();
    }
}
