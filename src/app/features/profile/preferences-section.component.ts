import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from "@angular/core";
import { disabled, form, FormField, submit, type FieldTree } from "@angular/forms/signals";
import { ApiError, describeApiError } from "@app/core/api";
import {
    DEFAULT_PREFERENCES,
    PreferenceCatalogs,
    PreferencesService,
    withCurrentOption,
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
    TIME_ZONE,
    ToastService,
    ValueFlashDirective,
    bindServerErrors,
    formatDate,
    formatMoney,
} from "@app/shared";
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
        SelectFieldComponent,
        SkeletonComponent,
        SwitchComponent,
        ValueFlashDirective,
    ],
    host: { class: "zx-content-in block" },
    template: `
        <form class="flex flex-col gap-gutter-md" novalidate (submit)="onSubmit($event)">
            @if (formError(); as message) {
                <zx-alert variant="error">{{ message }}</zx-alert>
            }
            @if (preferences.status() === "failed") {
                <div class="flex flex-wrap items-center gap-gutter-sm" data-testid="preferences-load-error">
                    <zx-alert class="min-w-0 flex-1" variant="error">{{ texts.loadError }}</zx-alert>
                    <button zxButton type="button" variant="secondary" (click)="reload()">{{ texts.retry }}</button>
                </div>
            }
            <ul class="m-0 flex list-none flex-col divide-y divide-outline-variant p-0">
                <li class="py-gutter-xs first:pt-0 last:pb-0">
                    <zx-switch
                        [label]="texts.darkMode"
                        [hint]="texts.darkModeHint"
                        [checked]="theme.isDark()"
                        (checkedChange)="preferences.setDark($event)"
                    />
                </li>
                <li class="flex flex-col gap-gutter-sm py-gutter-md" data-testid="preferences-currency">
                    @if (pending("currencies")) {
                        <zx-skeleton kind="list" [rows]="1" />
                    } @else {
                        <zx-select-field
                            [label]="texts.currency"
                            [hint]="texts.currencyHint"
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
                <li class="flex flex-col gap-gutter-sm py-gutter-md last:pb-0" data-testid="preferences-locale">
                    @if (pending("locales")) {
                        <zx-skeleton kind="list" [rows]="1" />
                    } @else {
                        <zx-select-field
                            [label]="texts.locale"
                            [hint]="texts.localeHint"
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
            </ul>

            <div
                class="flex flex-col gap-gutter-xs rounded border border-outline-variant bg-surface-container-low p-gutter-md"
                role="status"
                aria-live="polite"
                data-testid="preferences-preview"
            >
                <span class="font-label text-label-md text-on-surface-variant">{{ texts.previewTitle }}</span>
                <span
                    class="font-title text-title-lg tabular-nums text-on-surface"
                    [zxValueFlash]="previewMoney()"
                    data-testid="preview-money"
                    >{{ previewMoney() }}</span
                >
                <span class="text-body-md text-on-surface" [zxValueFlash]="previewDate()" data-testid="preview-date">{{
                    previewDate()
                }}</span>
            </div>

            <div class="flex flex-col gap-gutter-xs">
                <div class="flex flex-wrap items-center gap-gutter-sm">
                    <button
                        zxButton
                        type="submit"
                        [blocked]="saveBlocked()"
                        [loading]="prefsForm().submitting()"
                        [loadingLabel]="texts.saving"
                    >
                        {{ texts.save }}
                    </button>
                    <button
                        zxButton
                        type="button"
                        variant="secondary"
                        [blocked]="resetBlocked()"
                        [loading]="resetting()"
                        [loadingLabel]="texts.saving"
                        aria-describedby="preferences-reset-hint"
                        (click)="onReset()"
                    >
                        {{ texts.reset }}
                    </button>
                </div>
                <span id="preferences-reset-hint" class="font-label text-label-md text-on-surface-variant">{{
                    texts.resetHint
                }}</span>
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
    private readonly timeZone = inject(TIME_ZONE);

    protected readonly texts = PREFERENCES_TEXTS;
    protected readonly formError = signal<string | null>(null);
    protected readonly resetting = signal(false);

    private readonly model = signal({
        currency: this.preferences.confirmed().currency,
        locale: this.preferences.confirmed().locale,
    });
    private seeded = this.preferences.confirmed();

    protected readonly prefsForm = form(this.model, (path) => {
        disabled(path.currency, { when: () => this.locked("currencies") });
        disabled(path.locale, { when: () => this.locked("locales") });
    });

    protected readonly dirty = computed(() => {
        const confirmed = this.preferences.confirmed();
        const { currency, locale } = this.model();
        return currency !== confirmed.currency || locale !== confirmed.locale;
    });
    protected readonly saveBlocked = computed(
        () =>
            !this.dirty() ||
            this.preferences.status() !== "ready" ||
            this.catalogs.currencies().status !== "ready" ||
            this.catalogs.locales().status !== "ready" ||
            this.preferences.saving() ||
            this.resetting(),
    );
    protected readonly resetBlocked = computed(() => {
        const { currency, locale, theme } = this.preferences.confirmed();
        return (
            (currency === DEFAULT_PREFERENCES.currency &&
                locale === DEFAULT_PREFERENCES.locale &&
                theme === DEFAULT_PREFERENCES.theme) ||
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
                { now: this.now(), timeZone: this.timeZone, locale: this.model().locale },
                "long",
            );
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
                const { currency, locale } = this.model();
                const wasDirty = currency !== this.seeded.currency || locale !== this.seeded.locale;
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

    private async attempt() {
        const confirmed = this.preferences.confirmed();
        const { currency, locale } = this.model();
        const changes: { currency?: string; locale?: string } = {};
        if (currency !== confirmed.currency) {
            changes.currency = currency;
        }
        if (locale !== confirmed.locale) {
            changes.locale = locale;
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
        const { currency, locale } = this.preferences.confirmed();
        this.prefsForm().reset({ currency, locale });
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
