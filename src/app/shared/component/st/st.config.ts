import type {STConfig} from "./st.interfaces";

export const ST_CONFIG: STConfig = {
    page: {
        front: true,
        position: "bottom",
        placement: "right",
        show: true,
        showSize: false,
        pageSizes: [10, 20, 30, 40, 50],
        showQuickJumper: false,
        total: true,
        toTop: true,
        toTopOffset: 100,
        simple: false
    },
    pop: {
        trigger: "click",
        placement: "top"
    },
    btnIcon: {
        theme: "outline",
        spin: false
    },
    widthMode: {
        type: "default",
        strictBehavior: "truncate"
    },
    iifBehavior: "hide",
    safeType: "safeHtml",
    dateFormat: "yyyy-MM-dd HH:mm"
};
