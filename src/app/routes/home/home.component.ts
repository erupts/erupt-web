import {ChangeDetectorRef, Component, ElementRef, HostListener, OnDestroy, OnInit, ViewChild} from '@angular/core';
import {SettingsService} from "@delon/theme";
import {ActivatedRoute, Router} from "@angular/router";
import {I18NService, setReuseTabTitle} from "@core";
import {ReuseTabService} from "@delon/abc/reuse-tab";
import {Gridster, GridsterConfig, GridsterItem, GridsterItemConfig} from "angular-gridster2";
import {NzModalService} from "ng-zorro-antd/modal";
import {finalize, Subscription, switchMap} from "rxjs";
import {DataService} from "@shared/service/data.service";
import {Board, fits, HOME_BOARD, hueAt, Layout, makeWay, painted, Placed, ShellWidget, sizeOf, tall, tileId, USUAL_REFRESH, wide, Widget} from "@shared/model/widget.model";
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

// what was done to a page can be undone for this long
const UNDO = 6000;

// px, of what lies beside the page while it is arranged (.home-panel)
const PANEL = 320;

// where it lies under the page instead
const PHONE = "(max-width: 640px)";

@Component({
    standalone: false,
    templateUrl: './home.component.html',
    styleUrls: ['./home.component.less'],
    providers: [HomeShell, WidgetLoader]
})
export class HomeComponent implements OnInit, OnDestroy {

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

    // what is arranged is the layout everyone is given, not the user's own home page
    everyone = false;

    // seconds between reloads of the page, 0 for none, and when it was last asked for
    refresh = USUAL_REFRESH;

    at: Date;

    private timer: number;

    // how small the page is drawn to leave room for the panel beside it
    scale = 1;

    // the tile being set up, null for the list of those to add, and what takes the changes made to it
    picked: Tile;

    alter: (change: Partial<Placed>) => void;

    // what was just done, and how to undo it
    said: { text: string, undo?: () => void };

    private forget: number;

    @ViewChild(Gridster) private grid: Gridster;

    private body: HTMLElement;

    @ViewChild("body") private set bodied(body: ElementRef<HTMLElement>) {
        if (body?.nativeElement === this.body) return;
        this.sizes.disconnect();
        (this.body = body?.nativeElement) && this.sizes.observe(this.body);
    }

    private sizes = new ResizeObserver(() => this.fit());

    // the widget being dragged out of the list, as the tile it will be, and the page as it was without it
    dragged: Tile;

    before: Tile[];

    // the cell it was last over, null while it is not over the page
    private cell: { x: number, y: number };

    saving = false;

    options: GridsterConfig = this.gridOptions();

    // the layout the edit started from
    private clean: string;

    private code$: Subscription;

    constructor(public settings: SettingsService,
                private cdr: ChangeDetectorRef,
                private router: Router,
                private route: ActivatedRoute,
                private reuseTab: ReuseTabService,
                private i18n: I18NService,
                private dataService: DataService,
                private shell: HomeShell,
                private loader: WidgetLoader,
                private modal: NzModalService,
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
        this.unsay();
        clearInterval(this.timer);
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

    // The user's own layout of the home page, or the one everyone is given. Without either the home page is the welcome
    // page and a workbench is empty. Opened by whoever looks after it, an empty workbench is ready to be
    // arranged, and so is any they open from the list
    private start(board = this.board, arrange = false) {
        setReuseTabTitle(this.reuseTab, this.route, board.name);
        const layout = board.mine || board.shared;
        this.everyone = !this.home;
        arrange &&= board.keeper && (!layout || this.route.snapshot.queryParamMap.has(ARRANGE));
        layout || !this.home ? this.show(layout || {tiles: [], refresh: USUAL_REFRESH}, arrange) : this.classic();
    }

    // holds the workbench list: told why a workbench does not open, where others are not
    get keeps(): boolean {
        return !!this.shell.of(BOARDS);
    }

    // who may arrange the page: everyone their own home page, a workbench its keeper
    get arranges(): boolean {
        return this.home || this.board.keeper;
    }

    private classic() {
        clearInterval(this.timer);
        this.tiles = null;
        this.url = this.shell.frameUrl("home.html");
    }

    // without a layout: every widget the user may see, arranged
    private show(layout: Layout | null, edit = false) {
        this.dataService.widgets().subscribe(res => {
            // a text is translated where its key lives: the module's sheet on the server, or the one here
            this.widgets = res.data.map(it => ({...it, name: this.i18n.fanyi(it.name), desc: this.i18n.fanyi(it.desc)}));
            // a widget the user may no longer see drops out of their page. In reading order: a phone stacks them as they come
            const placed = (layout?.tiles ?? this.arrange()).slice().sort((a, b) => a.y - b.y || a.x - b.x);
            this.tiles = [];
            placed.filter(it => this.widget(it.code)).forEach(it => this.tiles.push(this.tile(it)));
            this.refresh = layout?.refresh ?? USUAL_REFRESH;
            this.pace();
            this.editing(edit);
        });
    }

    // the tiles were just asked for, and will be again
    private pace() {
        clearInterval(this.timer);
        this.at = new Date();
        this.timer = this.refresh ? window.setInterval(() => this.late(), this.refresh * 1000) : null;
    }

    // not while nobody looks: that is made up for as soon as somebody does
    @HostListener("document:visibilitychange")
    late() {
        // a timer may be a little early
        this.tiles && this.refresh && !document.hidden && !this.loader.stopped && Date.now() - +this.at > this.refresh * 1000 - 1000 && this.reload();
    }

    reload() {
        this.at = new Date();
        this.loader.stopped = false;
        this.loader.reload.next();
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
            scale: this.scale === 1 ? undefined : this.scale,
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
        this.picked = null;
        this.options = this.gridOptions();
        this.fit();
        // once the grid has closed the gaps a vanished widget left: that is no change of the user's
        setTimeout(() => this.clean = JSON.stringify(this.tiles && this.layout()));
    }

    private dirty(): boolean {
        return this.edit && JSON.stringify(this.layout()) !== this.clean;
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

    private layout(): Layout {
        return {
            tiles: this.tiles.map(({id, code, x, y, cols, rows, title, icon, hue, config}) => ({id, code, x, y, cols, rows, title, icon, hue, config})),
            refresh: this.refresh
        };
    }

    customize() {
        this.unsay();
        this.everyone = !this.home;
        this.tiles ? this.editing(true) : this.show(null, true);
    }

    // the keeper of the home page arranges their own, or the one everyone is given
    turn(everyone: boolean) {
        if (everyone === this.everyone) return;
        if (this.dirty()) return this.say("home.board.unsaved", this.said?.undo);
        this.everyone = everyone;
        this.show(everyone ? this.board.shared : this.board.mine ?? this.board.shared, true);
    }

    // its settings are why a tile shows nothing: the page is arranged from there on
    setup(tile: Tile) {
        this.edit || this.customize();
        this.pick(tile);
    }

    // null: back to the list of what can be added
    pick(tile: Tile | null) {
        this.picked = tile;
        // each change makes another tile of it. The last one may arrive after the next tile was picked
        this.alter = change => tile = this.altered(tile, change);
        // a phone has half of the screen left for the page
        tile && setTimeout(() => this.host.nativeElement.querySelector(".picked")?.scrollIntoView({behavior: "smooth", block: "nearest"}), 100);
    }

    // beside a tile, on the page itself
    beside({target}: Event) {
        this.edit && !(target as Element).closest("gridster-item") && this.pick(null);
    }

    // The whole page gets smaller to make room for the panel, so that it is arranged as it will look. The grid
    // measures itself only when the window changes size
    private fit() {
        const width = this.body?.clientWidth, scale = this.edit && width && !matchMedia(PHONE).matches ? (width - PANEL) / width : 1;
        if (scale !== this.scale) {
            this.scale = scale;
            this.options = this.gridOptions();
        }
        setTimeout(() => this.grid?.onResize());
    }

    @HostListener("window:keydown.escape", ["$event"])
    escape(event: Event) {
        // a dropdown or a dialog over the page takes it first
        this.picked && !document.querySelector(".cdk-overlay-pane:not(:empty)") && !event.defaultPrevented && this.pick(null);
    }

    drag({pick, event}: { pick: Pick, event: DragEvent }) {
        // Firefox starts no drag without data
        event.dataTransfer.setData("text/plain", pick.key);
        this.dragged = this.made(pick);
        this.before = this.copies(this.tiles);
        this.cell = null;
    }

    // The page makes room while the widget is still in the air: what is seen is what a drop leaves
    over(event: DragEvent) {
        if (!this.dragged) return;
        const inside = this.grid.el.contains(event.target as Node);
        inside && event.preventDefault();
        // a phone stacks its tiles, there is no place to choose
        const at = inside && !this.grid.mobile ? this.landing(event) : null;
        if (at?.x === this.cell?.x && at?.y === this.cell?.y) return;
        this.cell = at;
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
        const x = Math.floor(((event.clientX - left) / this.scale - GAP) / curColWidth), over = Math.max(0, Math.floor(((event.clientY - top) / this.scale + el.scrollTop - GAP) / curRowHeight));
        const under = this.before.find(it => it.x <= x && x < it.x + it.cols && it.y <= over && over < it.y + it.rows);
        // from the top of any tile lying across that row: everything below makes way
        let y = under ? under.y : over;
        for (let across: Tile; (across = this.before.find(it => it.y < y && it.y + it.rows > y));) y = across.y;
        return {x: Math.max(0, Math.min(under ? under.x : x - (this.dragged.cols >> 1), COLS - this.dragged.cols)), y};
    }

    drop(event: DragEvent) {
        if (!this.dragged) return;
        event.preventDefault();
        const tile = this.cell ? this.tiles.find(it => it.id === this.dragged.id) : this.dragged;
        this.cell || this.tiles.push(tile);
        this.dragged = this.before = null;
        this.pick(tile);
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
        this.pick(tile);
    }

    copy({widget, code, title, icon, config, cols, rows}: Tile) {
        this.put(this.tile({id: tileId(), code, title, icon, cols, rows, config: config && structuredClone(config)}));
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
            if (!fits(size, next.cols, next.rows)) Object.assign(next, {cols: size.cols, rows: size.rows, x: Math.min(next.x, COLS - size.cols)});
        }
        const drawn = {...this.tile(next), auto: tile.auto};
        if (drawn.cols === tile.cols && drawn.rows === tile.rows) this.tiles = this.tiles.map(it => it === tile ? drawn : it);
        else {
            const placed = new Map(makeWay(drawn, this.tiles.filter(it => it !== tile)).map(it => [it.id, it]));
            this.bring(drawn, this.tiles.map(it => it === tile ? drawn : placed.get(it.id)));
            // the grid closes gaps when a tile comes or goes, not when one changes its size
            this.fit();
        }
        if (this.picked === tile) this.picked = drawn;
        return drawn;
    }

    remove(tile: Tile) {
        const before = this.copies(this.tiles);
        this.tiles = this.tiles.filter(it => it !== tile);
        this.pick(null);
        this.say("home.widget.removed", () => this.restore(tile, before), tile.title || tile.auto || tile.widget.name);
    }

    // back where it was, and so are those that moved up into its place
    private restore(tile: Tile, before: Tile[]) {
        const now = new Map(this.tiles.map(it => [it.id, it]));
        const back = before.filter(it => it.id === tile.id || now.has(it.id)).map(it => ({...(now.get(it.id) ?? it), x: it.x, y: it.y, cols: it.cols, rows: it.rows}));
        this.bring(tile, [...back, ...this.tiles.filter(it => !before.some(was => was.id === it.id))]);
    }

    // The grid finds another place for a tile that comes while its own is still taken, and closes the gap were the
    // others to make way first: it comes wherever there is room, then all go where they belong
    private bring({id}: Tile, tiles: Tile[]) {
        if (!this.tiles.some(it => it.id === id)) {
            this.tiles = this.copies(tiles);
            this.cdr.detectChanges();
        }
        this.tiles = tiles;
    }

    private say(key: string, undo?: () => void, name?: string) {
        this.unsay();
        this.said = {text: this.i18n.fanyi(key).replace("{name}", () => name), undo};
        this.forget = window.setTimeout(() => this.said = null, UNDO);
    }

    private unsay() {
        clearTimeout(this.forget);
        this.said = null;
    }

    undo() {
        const {undo} = this.said;
        this.unsay();
        undo();
    }

    save() {
        const layout = this.layout(), {everyone, home} = this;
        // a home page with nothing on it for everyone is none: back to the welcome page
        this.store(everyone && home && !layout.tiles.length ? null : layout, everyone, everyone ? home ? "home.board.saved_default" : "home.board.saved_board" : "home.board.saved_mine");
    }

    // there is a layout to go back to: the one everyone is given, or of a workbench the one its module brings
    get resets(): boolean {
        return this.home ? !!this.board.mine : this.board.keeper && this.board.kept && this.board.brought;
    }

    reset() {
        this.store(null, !this.home, this.home ? "home.board.reset_mine" : "home.board.reset_brought");
    }

    // null drops the layout. What was there before can be put back the same way
    private store(layout: Layout | null, everyone: boolean, said?: string) {
        const {code, board} = this, was = !everyone ? board.mine : board.kept ? board.shared : null;
        this.saving = true;
        this.dataService.boardSave(code, layout, everyone).pipe(switchMap(() => this.dataService.board(code)), finalize(() => this.saving = false)).subscribe(res => {
            // another workbench was opened meanwhile
            if (code !== this.code) return;
            this.board = res.data;
            this.tiles && this.editing(false);
            this.start();
            if (!said) return;
            this.say(said, () => this.store(was, everyone));
            layout && !this.home && this.next();
        });
    }

    // a workbench no menu opens yet is seen by nobody else: that is the step after its layout
    private next() {
        this.shell.leaves.some(it => it.link === this.router.url.split("?")[0]) || this.modal.success({
            nzTitle: this.i18n.fanyi("home.board.saved"),
            nzContent: this.i18n.fanyi("home.board.next_menu"),
            nzOkText: this.i18n.fanyi("home.board.to_list"),
            nzOnOk: () => this.router.navigateByUrl(this.shell.of(BOARDS).link)
        });
    }

    cancel() {
        this.unsay();
        this.editing(false);
        this.start();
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
        this.sizes.disconnect();
        clearInterval(this.timer);
        clearTimeout(this.forget);
    }

}
