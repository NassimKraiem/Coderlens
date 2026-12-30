export type RemoteProvider = "github" | "gitlab";

export interface RemoteWebLink {
  url: string;
  provider: RemoteProvider;
}

const PROVIDERS: Record<string, RemoteProvider> = {
  "github.com": "github",
  "www.github.com": "github",
  "gitlab.com": "gitlab",
  "www.gitlab.com": "gitlab",
};

export function remoteWebLink(remoteUrl: string): RemoteWebLink | null {
  const parsed = parseRemote(remoteUrl.trim());
  if (!parsed) return null;

  const host = parsed.host.toLowerCase().replace(/^www\./, "");
  const provider = PROVIDERS[host];
  if (!provider) return null;

  const segments = parsed.path.split("/").filter(Boolean);
  if (segments.length < 2) return null;

  const lastIndex = segments.length - 1;
  segments[lastIndex] = (segments[lastIndex] ?? "").replace(/\.git$/i, "");
  if (!segments[lastIndex]) return null;

  return { url: `https://${host}/${segments.join("/")}`, provider };
}

function parseRemote(url: string): { host: string; path: string } | null {
  if (!url) return null;

  if (!url.includes("://")) {
    const scpLike = /^(?:[^@/\s]+@)?([A-Za-z0-9.-]+):(.+)$/.exec(url);
    if (!scpLike) return null;
    return { host: scpLike[1] ?? "", path: scpLike[2] ?? "" };
  }

  try {
    const parsed = new URL(url);
    if (!["http:", "https:", "ssh:", "git:"].includes(parsed.protocol)) {
      return null;
    }
    return { host: parsed.hostname, path: parsed.pathname };
  } catch {
    return null;
  }
}
