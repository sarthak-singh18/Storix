import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export function createVercelConfig(
  apiOrigin,
  publicOrigin = "https://storixsarthak.vercel.app",
) {
  if (!apiOrigin)
    throw new Error(
      "Set STORIX_API_ORIGIN to the public HTTPS origin of the Java control plane before deploying.",
    );
  let upstream;
  try {
    upstream = new URL(apiOrigin);
  } catch {
    throw new Error("STORIX_API_ORIGIN must be an absolute HTTPS origin.");
  }
  const host = upstream.hostname.toLowerCase();
  if (
    upstream.protocol !== "https:" ||
    upstream.username ||
    upstream.password ||
    upstream.search ||
    upstream.hash ||
    !["", "/"].includes(upstream.pathname)
  ) {
    throw new Error(
      "STORIX_API_ORIGIN must use HTTPS, with no credentials, path, query, or fragment.",
    );
  }
  if (
    host === "localhost" ||
    host === "[::1]" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    /^(0\.|10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(
      host,
    )
  ) {
    throw new Error(
      "Vercel requires a publicly reachable HTTPS backend, not a local or private-network address.",
    );
  }
  if (host === new URL(publicOrigin).hostname.toLowerCase()) {
    throw new Error(
      "The API origin must differ from the Vercel frontend to avoid a proxy loop.",
    );
  }
  return {
    version: 3,
    routes: [
      {
        src: "/api(/.*)?",
        dest: `${upstream.origin}/api$1`,
        headers: { "Cache-Control": "private, no-store" },
      },
      { src: "/internal(/.*)?", status: 404, dest: "/404.html" },
      {
        src: "/assets/(.*)",
        headers: { "Cache-Control": "public, max-age=31536000, immutable" },
        continue: true,
      },
      {
        src: "/(.*)",
        headers: {
          "X-Content-Type-Options": "nosniff",
          "X-Frame-Options": "DENY",
          "Referrer-Policy": "strict-origin-when-cross-origin",
        },
        continue: true,
      },
      { handle: "filesystem" },
      { src: "/(.*)", dest: "/index.html" },
    ],
  };
}

async function build() {
  const config = createVercelConfig(
    process.env.STORIX_API_ORIGIN,
    process.env.STORIX_PUBLIC_ORIGIN,
  );
  const frontend = resolve(projectRoot, "frontend/dist");
  await readFile(resolve(frontend, "index.html"));
  const output = resolve(projectRoot, ".vercel/output");
  await mkdir(output, { recursive: true });
  await cp(frontend, resolve(output, "static"), { recursive: true });
  await writeFile(
    resolve(output, "static/404.html"),
    "<!doctype html><title>Not found</title><h1>Not found</h1>",
  );
  await writeFile(
    resolve(output, "config.json"),
    JSON.stringify(config, null, 2) + "\n",
  );
  console.log(
    "Prepared Vercel frontend with same-origin API forwarding to the configured Java control plane.",
  );
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  build().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
