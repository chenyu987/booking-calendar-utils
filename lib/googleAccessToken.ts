import { execFile } from "node:child_process";

// 服务端拿一个能读 Google Doc 的访问令牌（持有人信息文档用，见 lib/holderDoc.ts）。
//
// 身份只有一个：Cloud Run 的运行身份（默认计算服务账号）。文档共享给它「查看者」，
// 不建新密钥、不往 GitHub 或镜像里放任何东西。
//   - 线上（Cloud Run，有 K_SERVICE）：问元数据服务器要，带上 drive.readonly 范围
//   - 本地：`gcloud auth print-access-token --impersonate-service-account` 冒充同一个账号，
//     要求本机登录的那个人对它有 Service Account Token Creator。用自己的 Google 账号直接读不行：
//     gcloud 自带的 OAuth 客户端要不到 Drive 的范围
//
// 令牌本身不是客人的信息，可以在内存里留到快过期。

export const DOC_READER_SA = "30392880661-compute@developer.gserviceaccount.com";
// drive.readonly 不比 documents.readonly 宽多少：服务账号只看得见明确共享给它的文件
const SCOPE = "https://www.googleapis.com/auth/drive.readonly";

let cached: { token: string; until: number } | null = null;

export async function googleDocsToken(): Promise<string> {
  if (cached && Date.now() < cached.until) return cached.token;
  if (process.env.K_SERVICE) {
    const r = await fetch(
      `http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token?scopes=${encodeURIComponent(SCOPE)}`,
      { headers: { "Metadata-Flavor": "Google" }, cache: "no-store" },
    );
    if (!r.ok) throw new Error(`拿不到 Google 令牌（元数据服务器 ${r.status}）`);
    const j = (await r.json()) as { access_token: string; expires_in: number };
    cached = { token: j.access_token, until: Date.now() + (j.expires_in - 120) * 1000 };
    return j.access_token;
  }
  const token = await new Promise<string>((resolve, reject) => {
    execFile(
      "gcloud",
      ["auth", "print-access-token", `--impersonate-service-account=${DOC_READER_SA}`, `--scopes=${SCOPE}`],
      { timeout: 20_000 },
      (err, stdout, stderr) => {
        if (err) reject(new Error(`本地拿不到 Google 令牌：${(stderr || err.message).trim().split("\n").pop()}`));
        else resolve(stdout.trim());
      },
    );
  });
  // gcloud 给的令牌一小时，留 10 分钟余量
  cached = { token, until: Date.now() + 50 * 60 * 1000 };
  return token;
}
