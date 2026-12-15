import { ChangeDetectionStrategy, Component, computed, inject, input, output } from "@angular/core";
import { MemberDirectory } from "@app/core/groups";
import {
    AlertComponent,
    ButtonComponent,
    SelectFieldComponent,
    SkeletonComponent,
    type SelectOption,
} from "@app/shared";
import { GROUP_TEXTS } from "./groups-texts";

export interface PickedUser {
    id: string;
    name: string;
}

@Component({
    selector: "zx-user-picker",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AlertComponent, ButtonComponent, SelectFieldComponent, SkeletonComponent],
    host: { class: "flex flex-col gap-gutter-sm" },
    template: `
        @if (directory.usersStatus() === "error") {
            <zx-alert variant="warning">
                {{ texts.usersFailed }}
                <button type="button" class="ml-gutter-sm min-h-11 underline" (click)="refresh()">
                    {{ texts.retry }}
                </button>
            </zx-alert>
        } @else if (
            directory.usersStatus() === "idle" || (directory.usersStatus() === "loading" && options().length === 1)
        ) {
            <zx-skeleton kind="list" [rows]="1" />
        } @else {
            <zx-select-field
                [label]="texts.personPick"
                [options]="options()"
                [value]="selected()"
                (valueChange)="pick($event)"
            />
            <div class="flex flex-wrap items-center gap-gutter-sm">
                @if (directory.hasMoreUsers()) {
                    <button
                        zxButton
                        type="button"
                        variant="secondary"
                        [loading]="directory.usersStatus() === 'loading'"
                        [loadingLabel]="texts.loadMoreUsers"
                        (click)="loadMore()"
                    >
                        {{ texts.loadMoreUsers }}
                    </button>
                }
                <button zxButton type="button" variant="secondary" (click)="refresh()">
                    {{ texts.refreshUsers }}
                </button>
            </div>
        }
    `,
})
export class UserPickerComponent {
    protected readonly directory = inject(MemberDirectory);
    protected readonly texts = GROUP_TEXTS;

    readonly memberIds = input<ReadonlySet<string>>(new Set());
    readonly value = input("");
    readonly picked = output<PickedUser | null>();

    protected readonly options = computed<SelectOption[]>(() => [
        { value: "", label: GROUP_TEXTS.personPickEmpty },
        ...this.directory
            .users()
            .filter((user) => !this.memberIds().has(user.id))
            .map((user) => ({ value: user.id, label: `${user.name} · ${user.email}` })),
    ]);
    protected readonly selected = computed(() =>
        this.options().some((option) => option.value === this.value()) ? this.value() : "",
    );

    constructor() {
        void this.directory.loadUsers();
    }

    protected pick(id: string): void {
        const user = this.directory.users().find((item) => item.id === id);
        this.picked.emit(user ? { id: user.id, name: user.name } : null);
    }

    protected refresh(): void {
        void this.directory.loadUsers(true);
    }

    protected loadMore(): void {
        void this.directory.loadMoreUsers();
    }
}
