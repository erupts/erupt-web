# CLAUDE.md — `flow` module

Guidance for the workflow-builder **flow** feature module. Inherits everything in the repo-root `CLAUDE.md`; this file only adds module-specific notes.

## Backend location

The flow backend lives in the directory `erupt-flow`, a sibling of the `erupt-web` repo root (absolute: `/Users/yp.li/code/erupt-flow`; relative to this file: `../../../../../erupt-flow`) — a single-module Maven project, **not** part of the core `erupt` backend. Java package root: `xyz.erupt.flow`. Notable areas:

- `controller/` — `FlowController` (base `/erupt-api/flow`), plus `FlowInstanceController`, `FlowGroupController`, `FlowFlexController`, `FlowUpmsController`, `FlowInstanceCommentController`.
- `annotation/` — `@EruptFlow`, `@EruptFlowProcess`, `@EruptFlowManager`, `FlowProxy`.
- `context/`, `util/` (`NodeUtil`, `FlowUtil`), `scheduler/FlowScheduler`, `cube/` (flow instance cubes for BI).

When a frontend flow model mirrors a backend DTO, the source of truth is `/Users/yp.li/code/erupt-flow`.

## API surface

All endpoints are under `RestPath.erupt` (`/erupt-api`). Frontend services in `service/` call `/flow/*`:

- `/flow/group/*` — flow group CRUD (`list`, `add`, `edit`, ...).
- `/flow/upms/*` — org/role/post/user pickers backing the `upms-select` components.
- `/flow/...` — flow definition, instances, approvals, comments.

## Module shape

- `node/` — one folder per node type the flow graph supports: `start`, `end`, `appoval` (approval), `assignee`, `cc`, `gateway`, `gateway-join`, `flex`, `sub`, `base`. Each renders + configures that node.
- `components/` — reusable pieces: `erupt-flow` (the graph canvas), `erupt-flow-form`, `form-access`, `review-user`, `upms-select(-view)`, `icon-color-picker`.
- `view/` — top-level pages: `flow-management`, `flow-dashboard`, `flow-approval`, `flow-approval-detail`.
- `model/`, `service/`, `util/` — flow DSL types, HTTP services, graph helpers.

The flow graph is a tree of typed nodes; the canvas in `components/erupt-flow` walks that tree, and each `node/<type>` component owns its own rendering and config panel.

## Simulation

`view/flow-management/flow-simulate` dry-runs the rule on the designer's canvas, published or not
(`POST /flow/simulate`; the backend writes nothing). The designer opens it from step 3 as a bottom drawer with
three panes: the initiator and the form (its own `erupt-flow-form`, so typed values never touch the designer's
build), a read-only `erupt-flow` that takes the result as `progress` (the same input an instance's progress
uses), and the steps with who each node goes to.

## Approval page

`view/flow-approval` and `view/flow-approval-detail` are drawn in the app's own manner, the one the AI chat and
the file center use: a 44px strip on top of each pane (`@head`), white panes divided by hairlines, dense 13px
rows, quiet 28px icon tools (`.tool()`); no cards, no shadows, no canvas. Keep to it when adding to either.

The inbox on the left (its width is dragged by the right edge and kept in `localStorage`) has the views as tabs
with the number each holds (asked for with a one-row page; `loadCounts()`), the flow filter as a dropdown, and a
row per instance: the facts are the flow's subtitle fields, named by the field titles of the model's form
(`loadTitles()`, once per model). The first row opens by itself. On the right is `flow-approval-detail`: the
strip (icon, title, status, number, tools), the facts band and the form, a side rail with three tabs (records as
a timeline, comments, data changes; `onTabChange()` loads what a tab shows, `loadForm()` the form) and the strip
of actions, drawn only when it holds a button (`:has(button)`). The detail measures its own width with a
container query: under 760px the rail goes below the form and the body scrolls as one, which is also how it
looks in the phone drawer and on the standalone route `/fill/flow/approval-detail/:no`.

The two views share `style/approval.less` (imported by reference): the theme tokens, the flow icon tile tinted
by `--flow-color`, and `.tone()`, which maps what `getStatusColor()` returns to `--tone`. The timeline is built
by `groupTasks()` (`util/flow.util.ts`, with a spec), one step per node.
