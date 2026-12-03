import {STPage} from "@shared/component/st";

export class BuildConfig {
    public static pi = "pageIndex";

    public static ps = "pageSize";


    public stConfig = {
        stPage: <STPage>{
            placement: "center",
            pageSizes: [10, 20, 30, 50, 100, 300, 500],
            showSize: true,
            showQuickJumper: true,
            total: true,
            toTop: false,
            front: false,
        }
    };
}
