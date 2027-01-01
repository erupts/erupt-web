import {Component, ElementRef, EventEmitter, Input, Output, ViewChild} from "@angular/core";
import {differenceInCalendarDays, parseISO} from "date-fns";
import {forkJoin, Observable, of} from "rxjs";
import {finalize, switchMap} from "rxjs/operators";
import {NzMessageService} from "ng-zorro-antd/message";
import {I18NService} from "@core";
import {Board, HOME_BOARD, Layout, tileId, USUAL_REFRESH} from "@shared/model/widget.model";
import {DataService} from "@shared/service/data.service";
import {InsightQuery, InsightSaved} from "../model/insight.model";
import {InsightApiService} from "../service/insight-api.service";
import {fill} from "./insight-rules";

// what a layout knows the tile of an analysis by, its id after it (InsightWidget.CODE)
const CODE = "insight.";

// what the user sees on a board; null while the home page is the welcome page, which a single tile would replace
const layoutOf = (board: Board): Layout | null => board.mine ?? board.shared ?? (everyones(board) ? {tiles: [], refresh: USUAL_REFRESH} : null);

// a workbench is the same for everyone, and its keeper's to change
const everyones = (board: Board): boolean => board.code !== HOME_BOARD;

const holds = (board: Board, code: string): boolean => !!layoutOf(board)?.tiles.some(it => it.code === code);

// the boards of the user the analysis is on
export const places = (id: number, boards: Board[]): Board[] => boards.filter(it => holds(it, CODE + id));

export const boardName = (board: Board, i18n: I18NService): string => board.name ?? i18n.fanyi("global.home");

export const listed = (names: string[], i18n: I18NService): string => new Intl.ListFormat(i18n.currentLang, {type: "unit"}).format(names);

// a range in as few words as it takes
export const days = (from: string, to: string): string => from === to ? from : `${from} – ${from.slice(0, 4) === to.slice(0, 4) ? to.slice(5) : to}`;

/**
 * Keeps the analysis on screen under a name, and puts it on workbenches.
 */
@Component({
    selector: "insight-keep",
    standalone: false,
    templateUrl: "./insight-keep.html",
    styleUrl: "./insight-keep.less"
})
export class InsightKeep {

    @Input() label: string;

    @Input() disabled = false;

    @Input() asked: InsightQuery;

    @Input() setup: InsightSaved["setup"];

    // the one to overwrite, null for a new one
    @Input() saved: InsightSaved = null;

    // the one it is made from, whose dates tell which are meant
    @Input() like: InsightSaved = null;

    // its id
    @Output() kept = new EventEmitter<number>();

    // the boards as they are now
    @Output() placed = new EventEmitter<Board[]>();

    fill = fill;

    days = days;

    everyones = everyones;

    open = false;

    name: string;

    // the last days up to whenever it is opened, rather than those on screen
    last: boolean;

    // those a tile can be put on, null until they are known
    boards: { board: Board, name: string, on: boolean }[];

    saving = false;

    @ViewChild("named") private set named(input: ElementRef<HTMLInputElement>) {
        input?.nativeElement.focus();
    }

    constructor(private api: InsightApiService, private dataService: DataService, private message: NzMessageService, private i18n: I18NService, private host: ElementRef<HTMLElement>) {
    }

    start(open: boolean) {
        this.open = open;
        if (!open) return;
        this.name = this.saved?.name ?? "";
        this.last = !this.like || !!this.like.days;
        this.boards = null;
        this.dataService.boards().subscribe(({data}) => this.boards = data.filter(it => layoutOf(it) && (it.keeper || !everyones(it)))
            .map(board => ({board, name: boardName(board, this.i18n), on: !!this.saved && holds(board, CODE + this.saved.id)})));
    }

    get length(): number {
        return differenceInCalendarDays(parseISO(this.asked.to), parseISO(this.asked.from)) + 1;
    }

    close() {
        this.open = false;
        this.host.nativeElement.querySelector("button").focus();
    }

    save() {
        if (!this.name.trim() || this.saving) return;
        this.saving = true;
        this.api.save(this.saved?.id ?? null, this.name.trim(), this.last ? this.length : null, this.asked, this.setup).pipe(finalize(() => this.saving = false)).subscribe(({data: id}) => {
            this.close();
            this.kept.emit(id);
            this.put(CODE + id);
        });
    }

    private put(code: string) {
        const moved = (this.boards ?? []).filter(({board, on}) => on !== holds(board, code)), on = moved.filter(it => it.on).map(it => it.name);
        (moved.length ? forkJoin(moved.map(it => this.move(it.board, code, it.on))) : of(null)).pipe(switchMap(() => this.dataService.boards())).subscribe(({data}) => {
            this.placed.emit(data);
            this.message.success(on.length ? fill(this.i18n.fanyi("insight.saved_on"), {name: listed(on, this.i18n)}) : this.i18n.fanyi("insight.saved_ok"));
        });
    }

    private move(board: Board, code: string, on: boolean): Observable<unknown> {
        const {tiles, refresh} = layoutOf(board);
        return this.dataService.boardSave(board.code, {tiles: [...tiles.filter(it => it.code !== code), ...on ? [{id: tileId(), code}] : []], refresh}, everyones(board));
    }

}
