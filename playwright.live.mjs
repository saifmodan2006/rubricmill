import base from "./playwright.config.mjs";
export default { ...base, webServer:undefined, testMatch:"**/live.smoke.mjs", timeout:60000, expect:{timeout:12000} };
