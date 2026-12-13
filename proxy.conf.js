/**
 * For more configuration, please refer to https://angular.io/guide/build#proxying-to-a-backend-server
 *
 * Note: The proxy is only valid for real requests, Mock does not actually generate requests, so the priority of Mock will be higher than the proxy
 */

const proxy = {
    target: "http://localhost:9999",
    secure: false,
    changeOrigin: true
};

module.exports = {
    '/erupt-api': proxy,
    '/magic': proxy,
    '/log': proxy,
    '/erupt-attachment': proxy,
    // Static assets referenced by AI-view generated pages, served from backend jars
    '/element-plus': proxy,
    // static files a backend jar or the app's own public/ serves: the erupt-tpl UI kits, notice images
    '/element': proxy,
    '/ant-design': proxy,
    '/notice': proxy,
    '/erupt-canvas-sdk.js': proxy,
    '/erupt-websocket': {
        ...proxy,
        ws: true
    },
    '/erupt-terminal': {
        ...proxy,
        ws: true
    },
    // erupt-k8s-dashboard: bundled xterm.js and the pod terminal socket
    '/erupt-k8s-dashboard': proxy,
    '/erupt-k8s-terminal': {
        ...proxy,
        ws: true
    },
    '/erupt-remote': {
        ...proxy,
        ws: true
    }
};
