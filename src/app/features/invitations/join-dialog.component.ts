import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import { DIALOG_DATA } from "@angular/cdk/dialog";
import { Router } from "@angular/router";
import { ModalFrameComponent } from "@app/shared/modal/modal-frame.component";
import type { ModalData } from "@app/shared/modal/modal-session";
import { InvitationFlowComponent } from "./invitation-flow.component";
import { INVITATION_TEXTS } from "./invitation-texts";

@Component({
    selector: "zx-join-dialog",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [InvitationFlowComponent, ModalFrameComponent],
    host: { class: "block" },
    template: `
        <zx-modal-frame [session]="session" [title]="title">
            <zx-invitation-flow
                [autoConsult]="false"
                [level]="3"
                (joined)="onJoined($event)"
                (dismissed)="session.requestClose()"
                (toGroups)="onGroups()"
            />
        </zx-modal-frame>
    `,
})
export class JoinDialogComponent {
    private readonly router = inject(Router);

    protected readonly session = inject<ModalData>(DIALOG_DATA).session;
    protected readonly title = INVITATION_TEXTS.joinTitle;

    protected async onJoined(groupId: string): Promise<void> {
        await this.session.complete();
        await this.router.navigate(["/grupo", groupId]);
    }

    protected async onGroups(): Promise<void> {
        await this.session.complete();
        await this.router.navigate(["/grupo"]);
    }
}
