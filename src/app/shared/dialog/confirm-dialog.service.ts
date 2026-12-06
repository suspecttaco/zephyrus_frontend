import { Dialog, DialogConfig, type DialogRef } from "@angular/cdk/dialog";
import { Injectable, inject } from "@angular/core";
import { Router } from "@angular/router";
import { firstValueFrom } from "rxjs";
import { nextFieldId } from "../form-field/field-ids";
import { closeOnRouterNavigation } from "../overlay/close-on-navigation";
import { ConfirmDialogComponent, type ConfirmDialogData, type ConfirmDialogOptions } from "./confirm-dialog.component";

@Injectable({ providedIn: "root" })
export class ConfirmDialogService {
    private readonly dialog = inject(Dialog);
    private readonly router = inject(Router);

    async confirm(options: ConfirmDialogOptions): Promise<boolean> {
        const id = nextFieldId();
        const data: ConfirmDialogData = { ...options, titleId: `${id}-title`, messageId: `${id}-message` };
        const config = Object.assign(
            new DialogConfig<ConfirmDialogData, DialogRef<boolean, ConfirmDialogComponent>>(),
            {
                data,
                role: options.destructive ? "alertdialog" : "dialog",
                ariaModal: true,
                ariaLabelledBy: data.titleId,
                ariaDescribedBy: data.messageId,
                autoFocus: "[data-autofocus]",
                restoreFocus: true,
                hasBackdrop: true,
                backdropClass: "zx-scrim",
                disableClose: true,
                closeOnNavigation: true,
                closeOnDestroy: true,
            },
        );
        const ref = this.dialog.open<boolean, ConfirmDialogData, ConfirmDialogComponent>(
            ConfirmDialogComponent,
            config,
        );
        closeOnRouterNavigation(ref, this.router);
        return (await firstValueFrom(ref.closed, { defaultValue: undefined })) === true;
    }
}
