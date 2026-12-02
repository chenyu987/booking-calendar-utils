// 浏览器测试连的地址。端口平时是 3100；推送前的钩子（.githooks/pre-push）会挑一个空端口塞进 E2E_PORT，
// 两个 worktree 同时推的时候不会撞上、更不会连到别人那个分支起的服务器上去。
// playwright.config.ts 和各个 spec 都从这儿取，别再写死 3100
export const E2E_PORT = Number(process.env.E2E_PORT) || 3100;
export const E2E_BASE = `http://127.0.0.1:${E2E_PORT}`;
