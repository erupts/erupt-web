import {Subject} from "rxjs";

export interface FieldError {
    // the field the message belongs to: a name, or a dotted path into a COMBINE / sub-table row
    field: string;
    message: string;
}

export interface FieldErrorsEvent {
    // the model the refused request was about (its `erupt` header)
    erupt: string;
    // every refused field, in form order
    errors: FieldError[];
}

/**
 * Carries a server refusal that names form fields from the HTTP layer to the edit form showing them,
 * so every save path (table, tree, tab, share form ...) marks the fields without handling it itself.
 */
export class FieldErrors {

    static readonly changes = new Subject<FieldErrorsEvent>();

}
