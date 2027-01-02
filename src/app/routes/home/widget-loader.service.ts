import {Injectable} from "@angular/core";
import {defer, EMPTY, Observable, Subject} from "rxjs";
import {catchError, mergeMap, takeUntil, tap} from "rxjs/operators";
import {R} from "../../build/erupt/model/erupt-api.model";
import {DataService} from "@shared/service/data.service";

// tiles asked for at once: a board of twenty must not take every connection the browser has to the server
const LANES = 3;

/**
 * Asks for the data of tiles a few at a time. One given up while it waits is never asked for.
 */
@Injectable()
export class WidgetLoader {

    // signed out: the session dialog is up once, refreshing on would raise it again and again
    stopped = false;

    // the whole page asks again
    reload = new Subject<void>();

    private jobs = new Subject<Observable<unknown>>();

    constructor(private dataService: DataService) {
        this.jobs.pipe(mergeMap(it => it, LANES)).subscribe();
    }

    // given: the id of a tile of the home page that is not the user's to see elsewhere
    load(code: string, config: any, given: string = null): Observable<R<any>> {
        return new Observable(tile => {
            const gone = new Subject<void>();
            this.jobs.next(defer(() => tile.closed ? EMPTY : this.dataService.widgetData(code, config, given).pipe(
                tap({error: err => this.stopped ||= err?.status === 401}), tap(tile), takeUntil(gone), catchError(() => EMPTY))));
            return () => gone.next();
        });
    }

}
