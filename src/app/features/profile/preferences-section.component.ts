import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from "@angular/core";
import { disabled, form, FormField, submit, type FieldTree } from "@angular/forms/signals";
import { ApiError, describeApiError } from "@app/core/api";
import {
    DEFAULT_PREFERENCES,
    PreferenceCatalogs,
    filterZones,
    matchingZones,
    PreferencesService,
    withCurrentOption,
    zoneOption,
    type CatalogKind,
} from "@app/core/preferences";
import { ThemeService } from "@app/core/theme";
import {
    AlertComponent,
    ButtonComponent,
    NOW,
    SelectFieldComponent,
    SkeletonComponent,
    SwitchComponent,
    TextFieldComponent,
    ToastService,
    ValueFlashDirective,
    bindServerErrors,
    DEFAULT_TIME_ZONE,
    formatDate,
    formatMoney,
    formatTime,
} from "@app/shared";
import { injectIsNarrow } from "../../shared/layout/phone-query";
import { PalettePickerComponent } from "../../shared/palette-picker/palette-picker.component";
import { PROFILE_FIELDS } from "./field-classes";
import { PREFERENCES_MESSAGES, PREFERENCES_TEXTS } from "./preferences-texts";

const PREVIEW_CENTS = 1_234_567;

function focusFirstInvalid(root: FieldTree<unknown>): void {
    root().errorSummary().at(0)?.fieldTree().focusBoundControl();
}

@Component({
    selector: "zx-preferences-section",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        ButtonComponent,
        FormField,
        PalettePickerComponent,
        SelectFieldComponent,
        SkeletonComponent,
        SwitchComponent,
        TextFieldComponent,
        ValueFlashDirective,
    ],
    host: { class: "zx-content-in block" },
    template: `
        <form [class]="formClasses" novalidate (submit)="onSubmit($event)">
            @if (formError(); as message) {
                <zx-alert variant="error">{{ message }}</zx-alert>
            }
            @if (preferences.status() === "failed") {
                <div class="flex flex-wrap items-center gap-gutter-sm" data-testid="preferences-load-error">
                    <zx-alert class="min-w-0 flex-1" variant="error">{{ texts.loadError }}</zx-alert>
                    <button zxButton type="button" variant="secondary" (click)="reload()">{{ texts.retry }}</button>
                </div>
            }
            <ul
                class="m-0 flex list-none flex-col gap-3.5 divide-y divide-outline-variant p-0 max-sm:[&>li:nth-child(n+3)]:border-b-0 sm:gap-gutter-md"
            >
                <li class="py-gutter-xs">
                    <zx-switch
                        [large]="true"
                        [label]="texts.darkMode"
                        [buttonLabel]="texts.darkModeAction"
                        [hint]="narrow() ? texts.darkModeHintNarrow : texts.darkModeHint"
                        [checked]="theme.isDark()"
                        (checkedChange)="preferences.setDark($event)"
                    />
                </li>
                <li class="py-gutter-xs" data-testid="preferences-palette">
                    <zx-palette-picker
                        class="flex flex-col gap-gutter-sm"
                        variant="cards"
                        [selected]="theme.palette()"
                        (choose)="preferences.setPalette($event)"
                    />
                </li>
                <li class="flex flex-col gap-gutter-sm sm:pb-gutter-sm" data-testid="preferences-currency">
                    @if (pending("currencies")) {
                        <zx-skeleton kind="list" [rows]="1" />
                    } @else {
                        <zx-select-field
                            [label]="texts.currency"
                            [hint]="narrow() ? texts.currencyHintNarrow : texts.currencyHint"
                            [options]="currencyOptions()"
                            [formField]="prefsForm.currency"
                        />
                        @if (catalogs.currencies().status === "error") {
                            <div class="flex flex-wrap items-center gap-gutter-sm">
                                <zx-alert class="min-w-0 flex-1" variant="error">{{
                                    texts.catalogError(texts.currencies)
                                }}</zx-alert>
                                <button zxButton type="button" variant="secondary" (click)="retry('currencies')">
                                    {{ texts.retry }}
                                </button>
                            </div>
                        }
                    }
                </li>
                <li class="flex flex-col gap-gutter-sm sm:pb-gutter-sm" data-testid="preferences-locale">
                    @if (pending("locales")) {
                        <zx-skeleton kind="list" [rows]="1" />
                    } @else {
                        <zx-select-field
                            [label]="texts.locale"
                            [hint]="narrow() ? texts.localeHintNarrow : texts.localeHint"
                            [options]="localeOptions()"
                            [formField]="prefsForm.locale"
                        />
                        @if (catalogs.locales().status === "error") {
                            <div class="flex flex-wrap items-center gap-gutter-sm">
                                <zx-alert class="min-w-0 flex-1" variant="error">{{
                                    texts.catalogError(texts.locales)
                                }}</zx-alert>
                                <button zxButton type="button" variant="secondary" (click)="retry('locales')">
                                    {{ texts.retry }}
                                </button>
                            </div>
                        }
                    }
                </li>
                <li class="flex flex-col gap-gutter-sm" data-testid="preferences-time-zone">
                    @if (pending("timeZones")) {
                        <zx-skeleton kind="list" [rows]="1" />
                    } @else {
                        @if (zonesAvailable()) {
                            <div class="relative flex flex-col gap-gutter-xs">
                                <zx-text-field
                                    type="search"
                                    autocomplete="off"
                                    [label]="texts.zoneSearch"
                                    [placeholder]="
                                        narrow() ? texts.zoneSearchPlaceholderNarrow : texts.zoneSearchPlaceholder
                                    "
                                    [(value)]="zoneQuery"
                                    (keydown.enter)="$event.preventDefault()"
                                />
                                <span
                                    class="font-label text-label-md tabular-nums text-on-surface-variant max-sm:absolute max-sm:top-0 max-sm:right-0 sm:text-label-sm"
                                    role="status"
                                    aria-live="polite"
                                    [zxValueFlash]="zoneSummary()"
                                    data-testid="zone-results"
                                    >{{ zoneSummary() }}</span
                                >
                            </div>
                        }
                        <zx-select-field
                            [label]="texts.timeZone"
                            [hint]="narrow() ? texts.timeZoneHintNarrow : texts.timeZoneHint"
                            [options]="zoneOptions()"
                            [formField]="prefsForm.timeZone"
                        />
                        @if (catalogs.timeZones().status === "error") {
                            <div class="flex flex-wrap items-center gap-gutter-sm">
                                <zx-alert class="min-w-0 flex-1" variant="error">{{
                                    texts.catalogError(texts.timeZones)
                                }}</zx-alert>
                                <button zxButton type="button" variant="secondary" (click)="retry('timeZones')">
                                    {{ texts.retry }}
                                </button>
                            </div>
                        } @else if (!zonesAvailable()) {
                            <zx-alert variant="info" data-testid="zones-empty">{{ texts.zonesEmpty }}</zx-alert>
                        }
                        <div>
                            <button
                                zxButton
                                type="button"
                                [bare]="true"
                                class="min-h-11 text-left font-label text-label-lg text-primary sm:min-h-10 sm:rounded-full sm:border sm:border-outline-variant sm:bg-surface-container-low sm:px-gutter-md sm:text-label-md sm:text-on-surface sm:hover:bg-surface-container"
                                [blocked]="defaultZoneBlocked()"
                                [loading]="resettingZone()"
                                [loadingLabel]="texts.saving"
                                (click)="onResetZone()"
                            >
                                {{ texts.useDefaultZone }}
                            </button>
                        </div>
                    }
                </li>
            </ul>

            <div
                class="flex flex-col gap-gutter-sm rounded-lg border border-outline-variant bg-surface-container-low p-gutter-md sm:gap-gutter-xs"
                role="status"
                aria-live="polite"
                data-testid="preferences-preview"
            >
                <span class="font-label text-label-md text-on-surface-variant max-sm:tracking-wider max-sm:uppercase">{{
                    texts.previewTitle
                }}</span>
                <span
                    class="whitespace-nowrap font-mono text-headline-md tabular-nums text-on-surface"
                    [zxValueFlash]="previewMoney()"
                    data-testid="preview-money"
                    >{{ previewMoney() }}</span
                >
                <span class="text-body-md text-on-surface" [zxValueFlash]="previewDate()" data-testid="preview-date">{{
                    previewDate()
                }}</span>
                <span
                    class="font-label text-label-md tabular-nums text-on-surface-variant"
                    [zxValueFlash]="previewTime()"
                    data-testid="preview-time"
                    >{{ texts.previewTime }}: {{ previewTime() }}</span
                >
            </div>

            <div class="flex flex-col gap-gutter-md sm:gap-gutter-xs sm:pt-gutter-xs">
                <div class="grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap sm:items-center sm:gap-gutter-sm">
                    <button
                        zxButton
                        [bare]="true"
                        class="min-h-11 rounded-lg bg-primary px-gutter-md font-label text-label-lg text-on-primary hover:opacity-95 sm:rounded-full sm:px-gutter-lg"
                        type="submit"
                        [blocked]="saveBlocked()"
                        [loading]="prefsForm().submitting()"
                        [loadingLabel]="texts.saving"
                    >
                        {{ texts.save }}
                    </button>
                    <button
                        zxButton
                        [bare]="true"
                        class="min-h-11 rounded-lg bg-surface-container px-gutter-md font-label text-label-lg text-on-surface sm:rounded-full sm:border sm:border-outline-variant sm:bg-surface sm:px-gutter-lg sm:hover:bg-surface-container"
                        type="button"
                        [blocked]="resetBlocked()"
                        [loading]="resetting()"
                        [loadingLabel]="texts.saving"
                        aria-describedby="preferences-reset-hint"
                        (click)="onReset()"
                    >
                        {{ texts.reset }}
                    </button>
                </div>
                <span
                    id="preferences-reset-hint"
                    class="font-label text-label-md text-pretty text-on-surface-variant sm:text-label-sm"
                    >{{ narrow() ? texts.resetHintNarrow : texts.resetHint }}</span
                >
            </div>
        </form>
    `,
})
export class PreferencesSectionComponent {
    protected readonly preferences = inject(PreferencesService);
    protected readonly catalogs = inject(PreferenceCatalogs);
    protected readonly theme = inject(ThemeService);
    private readonly toasts = inject(ToastService);
    private readonly now = inject(NOW);

    protected readonly texts = PREFERENCES_TEXTS;
    protected readonly narrow = injectIsNarrow();
    protected readonly formClasses = `flex flex-col gap-gutter-md ${PROFILE_FIELDS}`;
    protected readonly formError = signal<string | null>(null);
    protected readonly resetting = signal(false);
    protected readonly resettingZone = signal(false);
    protected readonly zoneQuery = signal("");

    private readonly model = signal({
        currency: this.preferences.confirmed().currency,
        locale: this.preferences.confirmed().locale,
        timeZone: this.preferences.confirmed().timeZone,
    });
    private seeded = this.preferences.confirmed();

    protected readonly prefsForm = form(this.model, (path) => {
        disabled(path.currency, { when: () => this.locked("currencies") });
        disabled(path.locale, { when: () => this.locked("locales") });
        disabled(path.timeZone, { when: () => this.locked("timeZones") || !this.zonesAvailable() });
    });

    protected readonly dirty = computed(() => {
        const confirmed = this.preferences.confirmed();
        const { currency, locale, timeZone } = this.model();
        return currency !== confirmed.currency || locale !== confirmed.locale || timeZone !== confirmed.timeZone;
    });
    protected readonly zonesAvailable = computed(
        () => this.catalogs.timeZones().status === "ready" && this.catalogs.timeZones().items.length > 0,
    );
    protected readonly defaultZoneBlocked = computed(
        () =>
            this.preferences.confirmed().timeZone === DEFAULT_TIME_ZONE ||
            this.preferences.status() !== "ready" ||
            this.preferences.saving() ||
            this.resetting() ||
            this.prefsForm().submitting(),
    );
    protected readonly saveBlocked = computed(
        () =>
            !this.dirty() ||
            this.preferences.status() !== "ready" ||
            this.catalogs.currencies().status !== "ready" ||
            this.catalogs.locales().status !== "ready" ||
            this.preferences.saving() ||
            this.resetting() ||
            this.resettingZone(),
    );
    protected readonly resetBlocked = computed(() => {
        const { currency, locale, theme, palette } = this.preferences.confirmed();
        return (
            (currency === DEFAULT_PREFERENCES.currency &&
                locale === DEFAULT_PREFERENCES.locale &&
                theme === DEFAULT_PREFERENCES.theme &&
                palette === DEFAULT_PREFERENCES.palette) ||
            this.preferences.status() !== "ready" ||
            this.preferences.saving() ||
            this.prefsForm().submitting()
        );
    });
    protected readonly currencyOptions = computed(() =>
        this.options("currencies", this.model().currency, this.catalogs.currencies().items),
    );
    protected readonly localeOptions = computed(() =>
        this.options("locales", this.model().locale, this.catalogs.locales().items),
    );
    protected readonly zoneOptions = computed(() => {
        const current = this.model().timeZone;
        if (!this.zonesAvailable()) {
            return [{ value: current, label: this.zoneLabel(current), disabled: true }];
        }
        const filtered = filterZones(this.catalogs.timeZones().items, this.zoneQuery(), current);
        return withCurrentOption(filtered, current, PREFERENCES_TEXTS.unavailable);
    });
    protected readonly zoneSummary = computed(() => {
        const query = this.zoneQuery().trim();
        const items = this.catalogs.timeZones().items;
        if (query === "") {
            return PREFERENCES_TEXTS.zonesCount(items.length);
        }
        const matches = matchingZones(items, query).length;
        return matches === 0 ? PREFERENCES_TEXTS.zonesNone(query) : PREFERENCES_TEXTS.zonesMatching(matches);
    });
    protected readonly previewMoney = computed(() => {
        const { currency, locale } = this.model();
        try {
            return formatMoney(PREVIEW_CENTS, { currency, locale, fixedDecimals: true });
        } catch {
            return "—";
        }
    });
    protected readonly previewDate = computed(() => {
        try {
            return formatDate(
                this.now(),
                { now: this.now(), timeZone: this.model().timeZone, locale: this.model().locale },
                "long",
            );
        } catch {
            return "—";
        }
    });
    protected readonly previewTime = computed(() => {
        const { timeZone, locale } = this.model();
        try {
            return formatTime(this.now(), { timeZone, locale });
        } catch {
            return "—";
        }
    });

    constructor() {
        this.catalogs.ensure();
        if (this.preferences.status() === "failed") {
            void this.preferences.load();
        }
        effect(() => {
            const confirmed = this.preferences.confirmed();
            untracked(() => {
                const { currency, locale, timeZone } = this.model();
                const wasDirty =
                    currency !== this.seeded.currency ||
                    locale !== this.seeded.locale ||
                    timeZone !== this.seeded.timeZone;
                this.seeded = confirmed;
                if (!wasDirty) {
                    this.reseed();
                }
            });
        });
    }

    hasUnsavedChanges(): boolean {
        return this.dirty();
    }

    discardChanges(): void {
        this.reseed();
    }

    protected pending(kind: CatalogKind): boolean {
        const loading = this.preferences.status() === "idle" || this.preferences.status() === "loading";
        const status = this.catalogs[kind]().status;
        return loading || status === "idle" || status === "loading";
    }

    protected retry(kind: CatalogKind): void {
        this.catalogs.retry(kind);
    }

    protected reload(): void {
        void this.preferences.load();
    }

    protected async onSubmit(event: Event): Promise<void> {
        event.preventDefault();
        if (this.saveBlocked()) {
            return;
        }
        this.formError.set(null);
        const succeeded = await submit(this.prefsForm, {
            action: async () => this.attempt(),
            onInvalid: () => {
                focusFirstInvalid(this.prefsForm);
            },
        });
        if (!succeeded) {
            focusFirstInvalid(this.prefsForm);
        }
    }

    protected async onReset(): Promise<void> {
        if (this.resetBlocked()) {
            return;
        }
        this.formError.set(null);
        this.resetting.set(true);
        const result = await this.preferences.reset();
        this.resetting.set(false);
        if (result.ok) {
            this.reseed();
            this.toasts.show({ variant: "success", message: PREFERENCES_TEXTS.resetDone });
        } else {
            this.formError.set(this.describe(result.error));
        }
    }

    protected async onResetZone(): Promise<void> {
        if (this.defaultZoneBlocked()) {
            return;
        }
        this.formError.set(null);
        this.resettingZone.set(true);
        const result = await this.preferences.saveFormat({ timeZone: null });
        this.resettingZone.set(false);
        if (result.ok) {
            const { timeZone } = this.preferences.confirmed();
            this.model.update((current) => ({ ...current, timeZone }));
            this.toasts.show({ variant: "success", message: PREFERENCES_TEXTS.zoneReset });
        } else {
            this.formError.set(this.describe(result.error));
        }
    }

    private async attempt() {
        const confirmed = this.preferences.confirmed();
        const { currency, locale, timeZone } = this.model();
        const changes: { currency?: string; locale?: string; timeZone?: string } = {};
        if (currency !== confirmed.currency) {
            changes.currency = currency;
        }
        if (locale !== confirmed.locale) {
            changes.locale = locale;
        }
        if (timeZone !== confirmed.timeZone) {
            changes.timeZone = timeZone;
        }
        const result = await this.preferences.saveFormat(changes);
        if (result.ok) {
            this.reseed();
            this.toasts.show({ variant: "success", message: PREFERENCES_TEXTS.saved });
            return undefined;
        }
        return this.handleError(result.error);
    }

    private handleError(error: unknown) {
        if (error instanceof ApiError && error.status === 400 && error.details.length > 0) {
            const bound = bindServerErrors(error, this.prefsForm, PREFERENCES_MESSAGES);
            if (bound.unbound.length > 0) {
                this.formError.set(this.describe(error));
            }
            return bound.errors;
        }
        this.formError.set(this.describe(error));
        return undefined;
    }

    private describe(error: unknown): string {
        return `${PREFERENCES_TEXTS.saveError} ${describeApiError(error)}`;
    }

    private reseed(): void {
        const { currency, locale, timeZone } = this.preferences.confirmed();
        this.prefsForm().reset({ currency, locale, timeZone });
        this.zoneQuery.set("");
    }

    private zoneLabel(code: string): string {
        try {
            return zoneOption({ code, name: code }, this.now()).label;
        } catch {
            return code;
        }
    }

    private locked(kind: CatalogKind): boolean {
        return this.preferences.status() === "failed" || this.catalogs[kind]().status !== "ready";
    }

    private options(kind: CatalogKind, current: string, items: readonly { value: string; label: string }[]) {
        if (this.catalogs[kind]().status !== "ready") {
            return [{ value: current, label: current, disabled: true }];
        }
        return withCurrentOption(items, current, PREFERENCES_TEXTS.unavailable);
    }
}
