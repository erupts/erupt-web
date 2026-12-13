export interface EruptApiModel {
    status: Status;
    success: boolean;
    message: string;
    data: any;
    promptWay: PromptWay;
    // the fields a validation refused, in form order; message repeats the first as the prompt
    errors?: { field: string, message: string }[];
}

export interface R<T> {
    status: Status;
    success: boolean;
    message: string;
    data: T;
    promptWay: PromptWay;
    errors?: { field: string, message: string }[];
}

export enum PromptWay {
    DIALOG = "DIALOG",
    MESSAGE = "MESSAGE",
    NOTIFY = "NOTIFY",
    NONE = "NONE"
}

export enum Status {
    INFO = "INFO",
    SUCCESS = "SUCCESS",
    WARNING = "WARNING",
    ERROR = "ERROR",
}
