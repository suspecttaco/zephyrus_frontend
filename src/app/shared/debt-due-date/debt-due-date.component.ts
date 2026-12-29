import {
    afterNextRender,
    ChangeDetectionStrategy,
    Component,
    computed,
    effect,
    inject,
    Injector,
    input,
    linkedSignal,
    output,
    signal,
    untracked,
    viewChild,
    type AnimationCallbackEvent,
    type ElementRef,
} from "@angular/core";
import { ButtonComponent } from "../button/button.component";
import { DateFieldComponent } from "../form-field/date-field.component";
import { todayCivil } from "../format/civil-date";
import { NOW, TIME_ZONE } from "../format/clock";
import { leavePane } from "../overlay/pane-animation";
import { DebtDueLineComponent } from "./debt-due-line.component";
import { DUE_DATE_TEXTS } from "./due-date-texts";
import { isOverdue } from "./overdue";

@Component({
    selector: "zx-debt-due-date",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ButtonComponent, DateFieldComponent, DebtDueLineComponent],
    host: { class: "block empty:hidden" },
    template: `
        @if (visible()) {
            <div class="flex flex-col gap-gutter-sm">
                <div class="flex flex-wrap items-center justify-between gap-gutter-sm">
                    <zx-debt-due-line
                        class="font-body text-body-md text-on-surface"
                        [dueDate]="dueDate()"
                        [open]="open()"
                    />
                    @if (canEdit()) {
                        <button
                            #trigger
                            type="button"
                            class="inline-flex min-h-11 items-center gap-gutter-xs rounded-full font-label text-label-lg text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                            data-testid="due-date-edit"
                            [attr.aria-expanded]="editing()"
                            (click)="toggle()"
                        >
                            <span class="material-symbols-outlined text-[18px]" aria-hidden="true">edit_calendar</span>
                            <span>{{ dueDate() === null ? texts.set : texts.change }}</span>
                        </button>
                    }
                </div>
                <div class="grid empty:hidden">
                    @if (editing() && canEdit()) {
                        <div class="zx-pane zx-pane-in-forward" (animate.leave)="leaveBackward($event)">
                            <div class="min-h-0">
                                <form
                                    class="flex flex-col gap-gutter-sm rounded border border-outline-variant p-gutter-md"
                                    data-testid="due-date-panel"
                                    novalidate
                                    (submit)="onSave($event)"
                                >
                                    <zx-date-field
                                        [label]="texts.label"
                                        [min]="today()"
                                        [value]="draft()"
                                        [invalid]="issue() !== null"
                                        [touched]="issue() !== null"
                                        [errors]="errors()"
                                        (valueChange)="edit($event)"
                                    />
                                    <div
                                        class="flex flex-col-reverse gap-gutter-sm sm:flex-row sm:flex-wrap sm:justify-end"
                                    >
                                        <button zxButton type="button" variant="secondary" (click)="close()">
                                            {{ texts.back }}
                                        </button>
                                        @if (dueDate() !== null) {
                                            <button
                                                zxButton
                                                type="button"
                                                variant="secondary"
                                                data-testid="due-date-remove"
                                                [loading]="busy() && removing()"
                                                [loadingLabel]="texts.working"
                                                [blocked]="busy() && !removing()"
                                                (click)="onRemove()"
                                            >
                                                {{ texts.remove }}
                                            </button>
                                        }
                                        <button
                                            zxButton
                                            type="submit"
                                            data-testid="due-date-save"
                                            [loading]="busy() && !removing()"
                                            [loadingLabel]="texts.working"
                                            [blocked]="unchanged() || (busy() && removing())"
                                        >
                                            {{ texts.save }}
                                        </button>
                                    </div>
                                </form>
                            </div>
                        </div>
                    }
                </div>
            </div>
        }
    `,
})
export class DebtDueDateComponent {
    private readonly injector = inject(Injector);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);
    private readonly field = viewChild(DateFieldComponent);
    private readonly trigger = viewChild<ElementRef<HTMLButtonElement>>("trigger");

    readonly dueDate = input.required<string | null>();
    readonly open = input.required<boolean>();
    readonly editable = input(false);
    readonly busy = input(false);
    readonly error = input<string | null>(null);
    readonly save = output<string | null>();

    protected readonly texts = DUE_DATE_TEXTS;
    protected readonly editing = signal(false);
    protected readonly draft = signal("");
    protected readonly removing = signal(false);
    private readonly attempted = signal(false);
    // El rechazo del servidor deja de mostrarse en cuanto se toca la fecha.
    private readonly serverError = linkedSignal(() => this.error());

    protected readonly today = computed(() => todayCivil(this.now(), this.timeZone));
    protected readonly visible = computed(() => this.open() || this.dueDate() !== null);
    protected readonly canEdit = computed(() => this.open() && this.editable());
    protected readonly unchanged = computed(() => this.draft() === "" || this.draft() === this.dueDate());
    protected readonly issue = computed(() =>
        this.attempted() && this.draft() < this.today() ? this.texts.past : this.serverError(),
    );
    protected readonly errors = computed(() => {
        const message = this.issue();
        return message === null ? [] : [{ kind: "dueDate", message }];
    });

    private shown: string | null | undefined;

    constructor() {
        effect(() => {
            const dueDate = this.dueDate();
            untracked(() => {
                if (this.shown !== undefined && this.shown !== dueDate && this.editing()) {
                    this.close();
                }
                this.shown = dueDate;
            });
        });
    }

    protected toggle(): void {
        if (this.editing()) {
            this.close();
            return;
        }
        const current = this.dueDate();
        this.draft.set(current === null || isOverdue(current, true, this.today()) ? "" : current);
        this.attempted.set(false);
        this.serverError.set(null);
        this.editing.set(true);
        afterNextRender(
            () => {
                this.field()?.focus();
            },
            { injector: this.injector },
        );
    }

    protected close(): void {
        this.editing.set(false);
        this.trigger()?.nativeElement.focus();
    }

    protected edit(value: string): void {
        this.draft.set(value);
        this.attempted.set(false);
        this.serverError.set(null);
    }

    protected onSave(event: Event): void {
        event.preventDefault();
        if (this.busy() || this.unchanged()) {
            return;
        }
        if (this.draft() < this.today()) {
            this.attempted.set(true);
            return;
        }
        this.removing.set(false);
        this.save.emit(this.draft());
    }

    protected onRemove(): void {
        if (this.busy()) {
            return;
        }
        this.removing.set(true);
        this.save.emit(null);
    }

    protected leaveBackward(event: AnimationCallbackEvent): void {
        leavePane(event, "backward");
    }
}
