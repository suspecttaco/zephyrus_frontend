export interface HasUnsavedChanges {
    hasUnsavedChanges(): boolean;
}

export interface UnsavedChangesTexts {
    discardTitle: string;
    discardMessage: string;
    discardConfirm: string;
    discardCancel: string;
}
