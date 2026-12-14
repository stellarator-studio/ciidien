/** package.json version, set by vite.config.ts */
declare const __APP_VERSION__: string;
/** short commit hash of the build (「+」 = uncommitted changes), or "" outside git; set by vite.config.ts */
declare const __APP_COMMIT__: string;
/** this build's ID (version, commit, time), also in version.json; set by vite.config.ts */
declare const __APP_BUILD__: string;
/** the newest releases of CHANGELOG.md, for 關於; set by vite.config.ts */
declare const __RELEASES__: import("./changelog.ts").Release[];
