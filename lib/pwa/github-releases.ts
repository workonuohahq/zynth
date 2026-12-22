const GITHUB_API = "https://api.github.com/repos/workonuohahq/zynth";

export type GithubReleaseAsset = {
  name: string;
  size: number;
  browser_download_url: string;
};

export type GithubReleaseRecord = {
  id: number;
  tag_name: string;
  name: string;
  html_url: string;
  published_at: string | null;
  draft: boolean;
  prerelease: boolean;
  assets: GithubReleaseAsset[];
};

export type AndroidReleaseRecord = {
  id: number;
  tagName: string;
  name: string;
  version: string;
  buildNumber: number;
  versionCode: number;
  publishedAt: string | null;
  releaseUrl: string;
  apk: GithubReleaseAsset;
  checksum: GithubReleaseAsset | null;
  isLatest: boolean;
};

async function githubGet<T>(path: string): Promise<T> {
  const response = await fetch(`${GITHUB_API}${path}`, {
    headers: {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      ...(process.env.GITHUB_RELEASE_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_RELEASE_TOKEN}` } : {}),
    },
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`GitHub Releases request failed (${response.status}).`);
  return response.json() as Promise<T>;
}

function parseVersion(tag: string, name: string) {
  const match = tag.match(/^android-v(.+?)-build-(\d+)$/i);
  return {
    isAndroidRelease: Boolean(match),
    version: match?.[1] || name || tag,
    buildNumber: match ? Number(match[2]) : 0,
  };
}

function mapRelease(release: GithubReleaseRecord, latestTag: string): AndroidReleaseRecord | null {
  if (release.draft || release.prerelease) return null;
  const parsed = parseVersion(release.tag_name, release.name || release.tag_name);
  if (!parsed.isAndroidRelease || !Number.isSafeInteger(parsed.buildNumber) || parsed.buildNumber < 1) return null;
  const expectedApkName = `zynth-android-${parsed.version}-build-${parsed.buildNumber}.apk`.toLowerCase();
  const apk = release.assets?.find((asset) => asset.name.toLowerCase() === expectedApkName);
  if (!apk) return null;
  const checksum = release.assets?.find((asset) =>
    asset.name.toLowerCase() === `${expectedApkName}.sha256`
  ) || null;
  return {
    id: release.id,
    tagName: release.tag_name,
    name: release.name || `ZYNTH Android ${parsed.version}`,
    version: parsed.version,
    buildNumber: parsed.buildNumber,
    versionCode: parsed.buildNumber,
    publishedAt: release.published_at,
    releaseUrl: release.html_url,
    apk,
    checksum,
    isLatest: release.tag_name === latestTag,
  };
}

export async function getAndroidGithubReleases() {
  const all = await githubGet<GithubReleaseRecord[]>("/releases?per_page=100");
  const mapped = all
    .map((release) => mapRelease(release, ""))
    .filter((release): release is AndroidReleaseRecord => Boolean(release))
    .sort((a, b) => b.buildNumber - a.buildNumber || (b.publishedAt || "").localeCompare(a.publishedAt || ""));
  // Release tags contain the monotonically increasing GitHub Actions run
  // number, which is also the Android versionCode. This is the authoritative
  // ordering for the Android app even if other release types are added later.
  const latestTag = mapped[0]?.tagName || "";
  const releases = mapped.map((release) => ({ ...release, isLatest: release.tagName === latestTag }));
  return { releases, latestTag };
}

export async function getLatestAndroidGithubRelease() {
  const { releases } = await getAndroidGithubReleases();
  return releases.find((release) => release.isLatest) || releases[0] || null;
}
