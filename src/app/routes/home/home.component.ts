import {Component, ElementRef, HostListener, OnDestroy, OnInit, ViewChild} from '@angular/core';
import {SettingsService} from "@delon/theme";
import {ActivatedRoute, Router} from "@angular/router";
import {I18NService, setReuseTabTitle} from "@core";
import {ReuseTabService} from "@delon/abc/reuse-tab";
import {Gridster, GridsterConfig, GridsterItem, GridsterItemConfig} from "angular-gridster2";
import {NzModalService} from "ng-zorro-antd/modal";
import {NzMessageService} from "ng-zorro-antd/message";
import {finalize, of, Subscription, switchMap} from "rxjs";
import {DataService} from "@shared/service/data.service";
import {Board, fits, HOME_BOARD, hueAt, painted, Placed, ShellWidget, sizeOf, tall, tileId, wide, Widget} from "@shared/model/widget.model";
import {HomeShell} from "./home-shell.service";
import {WidgetLoader} from "./widget-loader.service";
import {Pick} from "./widget-gallery.component";

// a placed widget as the grid holds it
type Tile = Placed & GridsterItemConfig & { widget: Widget, auto?: string };

const COLS = 24, ROW = 44, GAP = 12;

// the menu value of the workbench list (EruptBoard in erupt-upms)
const BOARDS = "EruptBoard";

// on the address of a workbench opened from that list, to be arranged (EruptBoard.ARRANGE)
const ARRANGE = "arrange";

// a tile taken off can be put back for this long
const UNDO = 8000;

// what lies beside the page while it is arranged
enum Panel {
    ADD,
    SETTINGS
}

@Component({
    standalone: false,
    templateUrl: './home.component.html',
    styleUrls: ['./home.component.less'],
    providers: [HomeShell, WidgetLoader]
})
export class HomeComponent implements OnInit, OnDestroy {

    panels = Panel;

    greeting = ShellWidget.GREETING;

    // the board this page shows: the home page, or the workbench the route names
    code = HOME_BOARD;

    // its name, the user's layout of it and the one everyone starts from
    board = {keeper: false} as Board;

    // a workbench that is gone, switched off, or not the user's to open
    missing = false;

    // the classic welcome page, shown on the home page until it has a layout
    url: string;

    spin: boolean = true;

    // the widgets of the board; null while it shows the welcome page
    tiles: Tile[] | null = null;

    // every widget this user may place
    widgets: Widget[] = [];

    edit = false;

    // null while the page has the room to itself
    panel: Panel = null;

    // the tile being set up, and what takes the changes made to it
    picked: Tile;

    alter: (change: Partial<Placed>) => void;

    // the one just taken off, and the page as it was with it
    gone: { tile: Tile, before: Tile[] };

    private forget: number;

    @ViewChild(Gridster) private grid: Gridster;

    // the widget being dragged out of the list, as the tile it will be, and the page as it was without it
    dragged: Tile;

    before: Tile[];

    // the cell it was last over, null while it is not over the page
    private at: { x: number, y: number };

    saving = false;

    options: GridsterConfig = this.gridOptions();

    // the layout the edit started from
    private clean: string;

    private code$: Subscription;

    constructor(public settings: SettingsService,
                private router: Router,
                private route: ActivatedRoute,
                private reuseTab: ReuseTabService,
                private i18n: I18NService,
                private dataService: DataService,
                private shell: HomeShell,
                private loader: WidgetLoader,
                private modal: NzModalService,
                private msg: NzMessageService,
                private host: ElementRef<HTMLElement>) {

    }

    ngOnInit() {
        // one workbench opened after another is this same page under another code
        this.code$ = this.route.paramMap.subscribe(params => {
            this.code = params.get("code") || HOME_BOARD;
            const path = this.settings.user["indexPath"];
            // an index menu pointing at this page itself (the built-in $home menu is "/") must not
            // navigate: same-URL navigation is ignored, so the frame would never be created
            if (this.home && path && this.router.parseUrl(path).toString() !== "/") {
                this.router.navigateByUrl(path).then();
            } else {
                this.enter();
            }
        });
        setTimeout(() => {
            this.spin = false;
        }, 3000);
        // a frame in a tile: its load does not bubble, but passes here on its way down
        this.host.nativeElement.addEventListener("load", () => this.syncColorScheme(), true);
        // the settings drawer can flip the theme while this page is open
        this.schemeObserver = new MutationObserver(() => this.syncColorScheme());
        this.schemeObserver.observe(document.documentElement, {attributes: true, attributeFilter: ["class"]});
    }

    private schemeObserver: MutationObserver;

    get home(): boolean {
        return this.code === HOME_BOARD;
    }

    // the tab was kept, and is shown again: a tile may have been put here since
    _onReuseInit() {
        this.tiles && !this.edit && this.enter();
    }

    private enter() {
        this.tiles && this.editing(false);
        this.tiles = this.url = null;
        this.loader.stopped = false;
        this.missing = false;
        this.dataService.board(this.code).subscribe({
            next: res => res.data ? this.start(this.board = res.data, true) : this.absent(),
            error: () => this.absent()
        });
    }

    // a backend without boards (the request is quiet: no 404 page) still gets its welcome page
    private absent() {
        this.home ? this.classic() : this.missing = true;
    }

    // The user's own layout, or the one everyone starts from. Without either the home page is the welcome
    // page and a workbench is empty. Opened by whoever looks after it, an empty workbench is ready to be
    // arranged, and so is any they open from the list
    private start(board = this.board, arrange = false) {
        setReuseTabTitle(this.reuseTab, this.route, board.name);
        const layout = board.mine || board.shared;
        arrange &&= board.keeper && (!layout || this.route.snapshot.queryParamMap.has(ARRANGE));
        layout || !this.home ? this.show(layout || [], arrange) : this.classic();
    }

    // holds the workbench list: told why a workbench does not open, where others are not
    get keeps(): boolean {
        return !!this.shell.of(BOARDS);
    }

    private classic() {
        this.tiles = null;
        this.url = this.shell.frameUrl("home.html");
    }

    // without a layout: every widget the user may see, arranged
    private show(layout: Placed[] | null, edit = false) {
        this.dataService.widgets().subscribe(res => {
            // a text is translated where its key lives: the module's sheet on the server, or the one here
            this.widgets = res.data.map(it => ({...it, name: this.i18n.fanyi(it.name), desc: this.i18n.fanyi(it.desc)}));
            // a widget the user may no longer see drops out of their page. In reading order: a phone stacks them as they come
            const placed = (layout || this.arrange()).slice().sort((a, b) => a.y - b.y || a.x - b.x);
            this.tiles = [];
            placed.filter(it => this.widget(it.code)).forEach(it => this.tiles.push(this.tile(it)));
            this.editing(edit);
        });
    }

    // The layout a user starts from: the widgets in their order, side by side while they are as
    // tall and still fit, each row then stretched to the full width, so a widget the user may
    // not see leaves no hole.
    private arrange(): Placed[] {
        const rows: Widget[][] = [];
        this.widgets.filter(it => it.preset).forEach(it => {
            const row = rows[rows.length - 1];
            row && row[0].size.rows === it.size.rows && row.reduce((cols, w) => cols + w.size.cols, it.size.cols) <= COLS
                ? row.push(it) : rows.push([it]);
        });
        let y = 0;
        return rows.flatMap(row => {
            const total = row.reduce((cols, w) => cols + w.size.cols, 0);
            let x = 0;
            const placed = row.map((w, i) => {
                const cols = i === row.length - 1 ? COLS - x : Math.round(w.size.cols * COLS / total);
                x += cols;
                return {id: tileId(), code: w.code, x: x - cols, y, cols, rows: w.size.rows};
            });
            y += row[0].size.rows;
            return placed;
        });
    }

    private widget(code: string): Widget {
        return this.widgets.find(it => it.code === code);
    }

    private tile(placed: Placed): Tile {
        const widget = this.widget(placed.code), {cols, rows, minCols, minRows, ...size} = sizeOf(widget, placed.config);
        const w = wide(size as Widget["size"]), h = tall(size as Widget["size"]);
        return {
            // newly added: the widget's own size, where the grid finds room
            cols, rows, ...placed,
            hue: placed.hue ?? (painted(widget, placed.config) ? hueAt((this.tiles ?? []).filter(it => it.hue).length) : null),
            // A height that cannot be dragged is the widget's own, whatever a layout says. Not so the width: a row of
            // the layout a user starts from is filled by widening its tiles
            ...(h ? {} : {rows}),
            minItemCols: minCols, minItemRows: minRows,
            resizeEnabled: w || h,
            resizableHandles: {n: h, s: h, e: w, w, ne: w && h, nw: w && h, se: w && h, sw: w && h},
            widget
        } as Tile;
    }

    // a small tile leaves room for another beside it on a phone
    half(tile: Tile): boolean {
        return tile.rows <= 2 && tile.cols <= 8;
    }

    private gridOptions(): GridsterConfig {
        return {
            gridType: 'verticalFixed',
            // two rows and the gap between them make a number card 100 high
            fixedRowHeight: ROW,
            // a tile that makes way for another moves down in its own column
            compactType: 'compactUp',
            margin: GAP,
            minCols: COLS,
            maxCols: COLS,
            minRows: 1,
            mobileBreakpoint: 640,
            keepFixedHeightInMobile: true,
            pushItems: true,
            swap: true,
            // a tile is moved by its handle and sized by its edges, and only while editing
            draggable: {enabled: this.edit, ignoreContent: true, dragHandleClass: 'drag-handler', start: (_, moving) => this.swapEqual(moving)},
            resizable: {enabled: this.edit},
            // where a tile will land is shown by the grid's preview alone
            displayGrid: 'none',
            // the tiles are out of the flow, so the room under the last of them is made by the style sheet
            gridSizeChangedCallback: ({el, rows}) => el.style.setProperty("--foot", rows * (ROW + GAP) + "px")
        };
    }

    // A tile dragged onto one of its own size changes places with it; any other makes room by moving
    // down. The grid pushes before it tries to swap, so the push is held back over a tile of the same size.
    // shortcut: reaches into the grid's drag (angular-gridster2 21), without it tiles are pushed as before
    private swapEqual(moving: GridsterItem) {
        // the grid makes the push of a drag right after this callback
        setTimeout(() => {
            const push = moving.drag?.push, pushItems = push?.pushItems.bind(push);
            pushItems && (push.pushItems = (direction, disable) => {
                const under = moving.gridster.checkCollision(moving.$item()), mine = moving.$item();
                return !(typeof under === "object" && under.$item().cols === mine.cols && under.$item().rows === mine.rows) && pushItems(direction, disable);
            });
        });
    }

    private editing(edit: boolean) {
        this.edit = edit;
        this.options = this.gridOptions();
        // without room beside the page the list lies over it, and waits to be opened from the bar
        this.beside(edit && matchMedia("(min-width: 1131px)").matches ? Panel.ADD : null);
        this.undone();
        // once the grid has closed the gaps a vanished widget left: that is no change of the user's
        setTimeout(() => this.clean = JSON.stringify(this.tiles && this.placed()));
    }

    private dirty(): boolean {
        return this.edit && JSON.stringify(this.placed()) !== this.clean;
    }

    // leaving in the middle of an edit would drop it without a word
    mayLeave(): boolean | Promise<boolean> {
        return !this.dirty() || new Promise(resolve => this.modal.confirm({
            nzTitle: this.i18n.fanyi("home.widget.leave"),
            nzOkText: this.i18n.fanyi("cube.dashboard.unsaved.leave"),
            nzOkDanger: true,
            nzOnOk: () => resolve(true),
            nzOnCancel: () => resolve(false)
        }));
    }

    // a refresh or a closed tab asks the same, in the browser's own words
    @HostListener("window:beforeunload", ["$event"])
    unload(event: BeforeUnloadEvent) {
        this.dirty() && event.preventDefault();
    }

    private placed(): Placed[] {
        return this.tiles.map(({id, code, x, y, cols, rows, title, refresh, icon, hue, config}) => ({id, code, x, y, cols, rows, title, refresh, icon, hue, config}));
    }

    customize() {
        this.tiles ? this.editing(true) : this.show(null, true);
    }

    // set up from its own menu: the page is arranged from there on
    setup(tile: Tile) {
        this.edit || this.editing(true);
        this.pick(tile);
    }

    pick(tile: Tile) {
        this.picked = tile;
        // each change makes another tile of it. The last one may arrive after the next tile was picked
        this.alter = change => tile = this.altered(tile, change);
        this.beside(Panel.SETTINGS);
    }

    beside(panel: Panel) {
        this.panel = panel;
        if (panel !== Panel.SETTINGS) this.picked = null;
        this.fit();
    }

    // the grid measures itself only when the window changes size, not when the list opens beside it
    private fit() {
        setTimeout(() => this.grid?.onResize());
    }

    @HostListener("window:keydown.escape", ["$event"])
    escape(event: Event) {
        // a dropdown or a dialog over the page takes it first
        this.panel !== null && !document.querySelector(".cdk-overlay-pane:not(:empty)") && !event.defaultPrevented && this.beside(null);
    }

    drag({pick, event}: { pick: Pick, event: DragEvent }) {
        // Firefox starts no drag without data
        event.dataTransfer.setData("text/plain", pick.key);
        this.dragged = this.made(pick);
        this.before = this.copies(this.tiles);
        this.at = null;
    }

    // The page makes room while the widget is still in the air: what is seen is what a drop leaves
    over(event: DragEvent) {
        if (!this.dragged) return;
        const inside = this.grid.el.contains(event.target as Node);
        inside && event.preventDefault();
        // a phone stacks its tiles, there is no place to choose
        const at = inside && !this.grid.mobile ? this.landing(event) : null;
        if (at?.x === this.at?.x && at?.y === this.at?.y) return;
        this.at = at;
        this.tiles = this.copies(this.before);
        if (at) {
            this.tiles = this.tiles.map(it => it.y >= at.y ? {...it, y: it.y + this.dragged.rows} : it);
            this.tiles.push({...this.dragged, ...at});
        }
        // the grid closes gaps when a tile comes or goes, not when one is moved from outside
        this.fit();
    }

    // Over a tile the widget takes that tile's place, so it lines up with what is there; over free room it is
    // centred on the pointer. Asked of the page as it was: the tiles that make way must not change the answer
    private landing(event: DragEvent) {
        const {el, curColWidth, curRowHeight} = this.grid, {left, top} = el.getBoundingClientRect();
        const x = Math.floor((event.clientX - left - GAP) / curColWidth), over = Math.max(0, Math.floor((event.clientY - top + el.scrollTop - GAP) / curRowHeight));
        const under = this.before.find(it => it.x <= x && x < it.x + it.cols && it.y <= over && over < it.y + it.rows);
        // from the top of any tile lying across that row: everything below makes way
        let y = under ? under.y : over;
        for (let across: Tile; (across = this.before.find(it => it.y < y && it.y + it.rows > y));) y = across.y;
        return {x: Math.max(0, Math.min(under ? under.x : x - (this.dragged.cols >> 1), COLS - this.dragged.cols)), y};
    }

    drop(event: DragEvent) {
        if (!this.dragged) return;
        event.preventDefault();
        const tile = this.at ? this.tiles.find(it => it.id === this.dragged.id) : this.dragged;
        this.at || this.tiles.push(tile);
        this.dragged = this.before = null;
        this.settle(tile);
    }

    // let go elsewhere
    dragEnd() {
        if (this.before) this.tiles = this.before;
        this.dragged = this.before = null;
    }

    // the grid moves the tiles it holds
    private copies(tiles: Tile[]): Tile[] {
        return tiles.map(it => ({...it}));
    }

    private made({widget, config}: Pick): Tile {
        return this.tile({id: tileId(), code: widget.code, config: config && structuredClone(config)});
    }

    // the grid finds it the first free place
    add(pick: Pick) {
        this.put(this.made(pick));
    }

    private put(tile: Tile) {
        this.tiles.push(tile);
        this.settle(tile);
    }

    private settle(tile: Tile) {
        this.pick(tile);
        // the grid may put it below what the screen shows
        setTimeout(() => this.host.nativeElement.querySelector(".picked")?.scrollIntoView({behavior: "smooth", block: "nearest"}), 100);
    }

    copy({widget, code, title, refresh, icon, config, cols, rows}: Tile) {
        this.put(this.tile({id: tileId(), code, title, refresh, icon, cols, rows, config: config && structuredClone(config)}));
    }

    // what the settings change is on the page at once
    private altered(tile: Tile, change: Partial<Placed>): Tile {
        if (!this.tiles?.includes(tile)) return tile;
        const next = {...tile, ...change};
        if (change.config) {
            // a table that is gone was kept from everyone: what is set up in its place is another tile
            if (tile.config && "erupt" in tile.config && !tile.config.erupt) next.id = tileId();
            // shown as something else it may not be as large as it was
            const size = sizeOf(tile.widget, next.config);
            if (!fits(size, next.cols, next.rows)) Object.assign(next, {cols: size.cols, rows: size.rows});
        }
        const drawn = {...this.tile(next), auto: tile.auto};
        this.tiles = this.tiles.map(it => it === tile ? drawn : it);
        if (this.picked === tile) this.picked = drawn;
        return drawn;
    }

    remove(tile: Tile) {
        this.gone = {tile, before: this.tiles.map(it => ({...it}))};
        this.tiles = this.tiles.filter(it => it !== tile);
        this.beside(null);
        clearTimeout(this.forget);
        this.forget = window.setTimeout(() => this.gone = null, UNDO);
    }

    // back where it was, and so are those that moved up into its place
    undo() {
        const {tile, before} = this.gone, now = new Map(this.tiles.map(it => [it.id, it]));
        const back = before.filter(it => it.id === tile.id || now.has(it.id)).map(it => ({...(now.get(it.id) ?? it), x: it.x, y: it.y, cols: it.cols, rows: it.rows}));
        this.tiles = [...back, ...this.tiles.filter(it => !before.some(was => was.id === it.id))];
        this.undone();
    }

    private undone() {
        clearTimeout(this.forget);
        this.gone = null;
    }

    // everyone: as the layout the board's users start from, which is then the keeper's as well: a layout
    // of their own lying over it would hide from them what the others see
    save(everyone = false) {
        this.saving = true;
        const layout = this.placed();
        this.dataService.boardSave(this.code, layout, everyone).pipe(
            switchMap(() => everyone && this.board.mine ? this.dataService.boardSave(this.code, null) : of(null)),
            finalize(() => this.saving = false)
        ).subscribe(() => {
            Object.assign(this.board, everyone ? {shared: layout, mine: null} : {mine: layout});
            this.editing(false);
            everyone && this.shared();
        });
    }

    share() {
        this.modal.confirm({
            nzTitle: this.i18n.fanyi("home.board.share_hint"),
            nzContent: this.i18n.fanyi("home.board.share_desc"),
            nzOnOk: () => this.save(true)
        });
    }

    // a workbench no menu opens yet is seen by nobody else: that is the step after its layout
    private shared() {
        const listed = this.home || this.shell.leaves.some(it => it.link === this.router.url.split("?")[0]);
        listed ? this.msg.success(this.i18n.fanyi("home.board.shared_ok")) : this.modal.success({
            nzTitle: this.i18n.fanyi("home.board.shared_ok"),
            nzContent: this.i18n.fanyi("home.board.next_menu"),
            nzOkText: this.i18n.fanyi("home.board.to_list"),
            nzOnOk: () => this.router.navigateByUrl(this.shell.of(BOARDS).link)
        });
    }

    cancel() {
        this.editing(false);
        this.start();
    }

    // drops a layout: the user's own, back to the one everyone starts from, or that one for everyone
    reset(everyone = false) {
        this.modal.confirm({
            nzTitle: this.i18n.fanyi(everyone ? "home.board.unshare_hint" : "home.widget.reset_hint"),
            nzOkDanger: true,
            // a workbench a module brings goes back to the layout it came with, which the server knows
            nzOnOk: () => this.dataService.boardSave(this.code, null, everyone).pipe(switchMap(() => this.dataService.board(this.code))).subscribe(res => {
                this.board = res.data;
                // the keeper's own layout stays on the page while the one of everyone goes
                if (!this.board.mine) {
                    this.editing(false);
                    this.start();
                }
            })
        });
    }


    // The welcome frame draws no background of its own so the shell's surface
    // shows through. A browser only renders an iframe's canvas transparent
    // while the frame's used color-scheme MATCHES the embedder's; mismatched,
    // it paints an opaque Canvas color instead — which is why a dark shell got
    // a white sheet. The frame stays theme-free; the host just hands it the
    // one property that decides this.
    private syncColorScheme(): void {
        this.host.nativeElement.querySelectorAll("iframe").forEach(frame => {
            let root: HTMLElement;
            try {
                // an iframe still loading has a document without a root element yet
                root = frame.contentDocument?.documentElement;
            } catch (e) {
                // a widget's frame from another site is not ours to touch
            }
            if (root) {
                root.style.colorScheme =
                    document.documentElement.classList.contains("dark") ? "dark" : "light";
            }
        });
    }

    ngOnDestroy(): void {
        this.schemeObserver?.disconnect();
        this.code$?.unsubscribe();
        clearTimeout(this.forget);
    }

}
