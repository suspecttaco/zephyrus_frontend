import { ChangeDetectionStrategy, Component, computed, inject, input, output } from "@angular/core";
import { MemberDirectory, fallbackName } from "@app/core/groups";
import {
    ChipGroupComponent,
    DateFieldComponent,
    SelectFieldComponent,
    buttonClasses,
    type ChipOption,
    type SelectOption,
} from "@app/shared";
import { ADMIN_TEXTS } from "../admin-texts";
import { shortId } from "./audit-model";
import { hasActiveFilters, isUuid, type AuditFilters, type AuditPeriod } from "./audit-params";
import { ACTION_GROUPS, AUDIT_ENTITY_LABELS, AUDIT_OUTCOME_LABELS, isAction, isEntity, isOutcome } from "./audit-texts";

const ALL = "";
const OUTCOME_ALL = "todos";

@Component({
    selector: "zx-audit-filters",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ChipGroupComponent, DateFieldComponent, SelectFieldComponent],
    host: { class: "flex flex-col gap-gutter-md", role: "search", "[attr.aria-label]": "texts.region" },
    template: `
        <div class="grid gap-gutter-md sm:grid-cols-2 lg:grid-cols-3">
            <div class="flex flex-col gap-gutter-xs">
                <zx-select-field
                    data-testid="filter-actor"
                    [label]="texts.actor"
                    [options]="actorOptions()"
                    [value]="filters().actor ?? ''"
                    (valueChange)="apply({ actor: isUuid($event) ? $event : null })"
                />
                @if (directory.hasMoreUsers()) {
                    <button
                        type="button"
                        data-testid="more-actors"
                        [class]="secondary"
                        [disabled]="directory.usersStatus() === 'loading'"
                        (click)="loadMore()"
                    >
                        {{ texts.loadMoreActors }}
                    </button>
                }
            </div>
            <zx-select-field
                data-testid="filter-action"
                [label]="texts.action"
                [options]="actionOptions"
                [value]="filters().action ?? ''"
                (valueChange)="apply({ action: isAction($event) ? $event : null })"
            />
            <zx-select-field
                data-testid="filter-entity"
                [label]="texts.entity"
                [options]="entityOptions"
                [value]="filters().entity ?? ''"
                (valueChange)="apply({ entity: isEntity($event) ? $event : null })"
            />
        </div>
        <zx-chip-group
            data-testid="filter-outcome"
            [label]="texts.outcome"
            [options]="outcomeChips"
            [value]="filters().outcome ?? 'todos'"
            (valueChange)="apply({ outcome: isOutcome($event) ? $event : null })"
        />
        <zx-chip-group
            data-testid="filter-period"
            [label]="texts.period"
            [options]="periodChips"
            [value]="filters().period"
            (valueChange)="changePeriod($event)"
        />
        @if (filters().period === "rango") {
            <div class="zx-pane zx-pane-in-forward grid gap-gutter-md sm:grid-cols-2" data-testid="range-fields">
                <zx-date-field
                    data-testid="filter-from"
                    [label]="texts.from"
                    [value]="filters().from"
                    [invalid]="rangeError() !== null"
                    [touched]="rangeError() !== null"
                    [errors]="rangeErrors()"
                    (valueChange)="apply({ from: $event })"
                />
                <zx-date-field
                    data-testid="filter-to"
                    [label]="texts.to"
                    [value]="filters().to"
                    (valueChange)="apply({ to: $event })"
                />
            </div>
        }
        @if (filters().entityId; as recordId) {
            <div class="flex flex-wrap items-center gap-gutter-sm">
                <span
                    class="inline-flex min-h-11 items-center gap-gutter-xs rounded-full border border-outline-variant bg-surface-container-low pl-gutter-md font-label text-label-lg text-on-surface"
                    data-testid="entity-id-tag"
                >
                    {{ texts.entityId(short(recordId)) }}
                    <button
                        type="button"
                        class="inline-flex h-11 w-11 items-center justify-center rounded-full hover:bg-surface-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        data-testid="remove-entity-id"
                        [attr.aria-label]="texts.removeEntityId"
                        (click)="apply({ entityId: null })"
                    >
                        <span class="material-symbols-outlined text-title-md" aria-hidden="true">close</span>
                    </button>
                </span>
            </div>
        }
        @if (active()) {
            <div>
                <button type="button" data-testid="clear-filters" [class]="secondary" (click)="clear.emit()">
                    {{ audit.clearFilters }}
                </button>
            </div>
        }
    `,
})
export class AuditFiltersComponent {
    protected readonly directory = inject(MemberDirectory);

    readonly filters = input.required<AuditFilters>();
    readonly rangeError = input<string | null>(null);
    readonly filtersChange = output<Partial<AuditFilters>>();
    readonly clear = output();

    protected readonly texts = ADMIN_TEXTS.filters;
    protected readonly audit = ADMIN_TEXTS.audit;
    protected readonly secondary = buttonClasses("secondary");
    protected readonly isUuid = isUuid;
    protected readonly isAction = isAction;
    protected readonly isEntity = isEntity;
    protected readonly isOutcome = isOutcome;
    protected readonly short = shortId;

    protected readonly actionOptions: readonly SelectOption[] = [
        { value: ALL, label: ADMIN_TEXTS.filters.actionAll },
        ...ACTION_GROUPS.flatMap((group) =>
            group.actions.map((action) => ({ value: action.value, label: `${group.label} · ${action.label}` })),
        ),
    ];
    protected readonly entityOptions: readonly SelectOption[] = [
        { value: ALL, label: ADMIN_TEXTS.filters.entityAll },
        ...(Object.keys(AUDIT_ENTITY_LABELS) as (keyof typeof AUDIT_ENTITY_LABELS)[]).map((value) => ({
            value,
            label: AUDIT_ENTITY_LABELS[value],
        })),
    ];
    protected readonly outcomeChips: readonly ChipOption[] = [
        { value: OUTCOME_ALL, label: ADMIN_TEXTS.filters.outcomeAll },
        ...(Object.keys(AUDIT_OUTCOME_LABELS) as (keyof typeof AUDIT_OUTCOME_LABELS)[]).map((value) => ({
            value,
            label: AUDIT_OUTCOME_LABELS[value],
        })),
    ];
    protected readonly periodChips: readonly ChipOption[] = (
        Object.keys(ADMIN_TEXTS.filters.periodOptions) as AuditPeriod[]
    ).map((value) => ({ value, label: ADMIN_TEXTS.filters.periodOptions[value] }));

    protected readonly active = computed(() => hasActiveFilters(this.filters()));
    protected readonly rangeErrors = computed(() => {
        const message = this.rangeError();
        return message === null ? [] : [{ kind: "range", message }];
    });
    protected readonly actorOptions = computed<SelectOption[]>(() => {
        const people = this.directory.users().map((person) => ({
            value: person.id,
            label: `${person.name} · ${person.email}`,
        }));
        const current = this.filters().actor;
        const known = current === null || people.some((person) => person.value === current);
        return [
            { value: ALL, label: ADMIN_TEXTS.filters.actorAll },
            ...(known ? [] : [{ value: current, label: fallbackName(current) }]),
            ...people,
        ];
    });

    protected apply(patch: Partial<AuditFilters>): void {
        this.filtersChange.emit(patch);
    }

    protected changePeriod(value: string): void {
        const period = value as AuditPeriod;
        this.filtersChange.emit(period === "rango" ? { period } : { period, from: "", to: "" });
    }

    protected loadMore(): void {
        void this.directory.loadMoreUsers();
    }
}
