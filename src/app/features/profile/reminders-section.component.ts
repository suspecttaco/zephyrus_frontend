import { ChangeDetectionStrategy, Component, computed, inject, signal } from "@angular/core";
import { ApiError, describeApiError } from "@app/core/api";
import {
    MAX_REMINDER_LEAD_DAYS,
    PreferencesService,
    REMINDER_SWITCH_KEYS,
    type ReminderChange,
    type ReminderSettings,
    type ReminderSwitchKey,
} from "@app/core/preferences";
import {
    AlertComponent,
    ButtonComponent,
    SelectFieldComponent,
    SkeletonComponent,
    SwitchComponent,
    ToastService,
    type SelectOption,
} from "@app/shared";
import { PROFILE_FIELDS } from "./field-classes";
import { REMINDER_TEXTS } from "./reminders-texts";

const LEAD_OPTIONS: readonly SelectOption[] = Array.from({ length: MAX_REMINDER_LEAD_DAYS + 1 }, (_, days) => ({
    value: String(days),
    label: REMINDER_TEXTS.leadOption(days),
}));
const UNKNOWN_OPTIONS: readonly SelectOption[] = [{ value: "", label: REMINDER_TEXTS.unknownLead }];

@Component({
    selector: "zx-reminders-section",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AlertComponent, ButtonComponent, SelectFieldComponent, SkeletonComponent, SwitchComponent],
    host: { class: "block" },
    template: `
        @if (loading()) {
            <zx-skeleton kind="list" [rows]="3" [label]="texts.loading" />
        } @else {
            <div [class]="classes">
                @if (failed()) {
                    <div class="flex flex-wrap items-center gap-gutter-sm" data-testid="reminders-load-error">
                        <zx-alert class="min-w-0 flex-1" variant="error">{{ texts.loadError }}</zx-alert>
                        <button zxButton type="button" variant="secondary" (click)="reload()">{{ texts.retry }}</button>
                    </div>
                }
                <zx-select-field
                    data-testid="reminders-lead"
                    [label]="texts.leadLabel"
                    [hint]="texts.leadHint"
                    [options]="leadOptions()"
                    [value]="leadValue()"
                    [disabled]="failed()"
                    (valueChange)="changeLead($event)"
                />
                <ul class="m-0 flex list-none flex-col gap-3.5 divide-y divide-outline-variant p-0 sm:gap-gutter-md">
                    @for (key of keys; track key) {
                        <li class="py-gutter-xs" [attr.data-testid]="'reminder-' + key">
                            <zx-switch
                                [large]="true"
                                [label]="texts.switches[key].label"
                                [hint]="texts.switches[key].hint"
                                [checked]="isOn(key)"
                                [disabled]="failed()"
                                (checkedChange)="toggle(key, $event)"
                            />
                        </li>
                    }
                </ul>
            </div>
        }
    `,
})
export class RemindersSectionComponent {
    private readonly preferences = inject(PreferencesService);
    private readonly toasts = inject(ToastService);

    protected readonly texts = REMINDER_TEXTS;
    protected readonly keys = REMINDER_SWITCH_KEYS;
    protected readonly classes = `zx-content-in flex flex-col gap-gutter-md ${PROFILE_FIELDS}`;
    // Lo elegido y aún sin confirmar; al fallar se descarta y vuelve a verse lo confirmado.
    private readonly chosen = signal<ReminderChange>({});
    private readonly latest = new Map<keyof ReminderSettings, number>();
    private sequence = 0;

    protected readonly loading = computed(
        () => this.preferences.status() === "idle" || this.preferences.status() === "loading",
    );
    protected readonly failed = computed(() => this.preferences.status() === "failed");
    protected readonly leadOptions = computed(() => (this.failed() ? UNKNOWN_OPTIONS : LEAD_OPTIONS));
    protected readonly leadValue = computed(() =>
        this.failed() ? "" : String(this.chosen().reminderLeadDays ?? this.preferences.confirmed().reminderLeadDays),
    );

    protected isOn(key: ReminderSwitchKey): boolean {
        return !this.failed() && (this.chosen()[key] ?? this.preferences.confirmed()[key]);
    }

    protected changeLead(value: string): void {
        void this.save("reminderLeadDays", { reminderLeadDays: Number(value) });
    }

    protected toggle(key: ReminderSwitchKey, value: boolean): void {
        void this.save(key, { [key]: value });
    }

    protected reload(): void {
        void this.preferences.load();
    }

    private async save(key: keyof ReminderSettings, change: ReminderChange): Promise<void> {
        const sequence = ++this.sequence;
        this.latest.set(key, sequence);
        this.chosen.update((current) => ({ ...current, ...change }));
        const result = await this.preferences.saveReminder(change);
        // Una elección posterior de la misma clave sigue en vuelo y manda sobre esta respuesta.
        if (this.latest.get(key) !== sequence) {
            return;
        }
        this.chosen.update((current) => Object.fromEntries(Object.entries(current).filter(([name]) => name !== key)));
        if (!result.ok && result.error instanceof ApiError && result.error.status !== 401) {
            this.toasts.show({
                variant: "error",
                message: `${REMINDER_TEXTS.saveError} ${describeApiError(result.error)}`,
            });
        }
    }
}
