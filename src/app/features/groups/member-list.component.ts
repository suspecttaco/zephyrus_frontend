import { ChangeDetectionStrategy, Component, input, output, type AnimationCallbackEvent } from "@angular/core";
import type { Member } from "@app/core/groups";
import { leaveItem } from "@app/shared";
import { GROUP_TEXTS } from "./groups-texts";
import { MemberRowComponent } from "./member-row.component";

const MAX_STAGGER = 8;

@Component({
    selector: "zx-member-list",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [MemberRowComponent],
    host: { class: "block" },
    template: `
        <ul class="m-0 flex list-none flex-col gap-gutter-sm p-0" [attr.aria-label]="texts.membersRegion">
            @for (member of members(); track member.userId; let index = $index) {
                <li class="zx-item-in" [style.--zx-index]="stagger(index)" (animate.leave)="leave($event)">
                    <zx-member-row
                        [groupId]="groupId()"
                        [member]="member"
                        [members]="members()"
                        [canManage]="canManage()"
                        [isSelf]="member.userId === myId()"
                        (updated)="updated.emit($event)"
                        (removed)="removed.emit($event)"
                        (refresh)="refresh.emit()"
                    />
                </li>
            }
        </ul>
    `,
})
export class MemberListComponent {
    readonly groupId = input.required<string>();
    readonly members = input.required<readonly Member[]>();
    readonly canManage = input(false);
    readonly myId = input<string | null>(null);

    readonly updated = output<Member>();
    readonly removed = output<string>();
    readonly refresh = output();

    protected readonly texts = GROUP_TEXTS;

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }

    protected leave(event: AnimationCallbackEvent): void {
        leaveItem(event);
    }
}
