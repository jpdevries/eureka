#!/usr/bin/env node
// eureka-server --root ./media [--name filesystem] [--port 3000] [--base-path /] [--static ./public] [--render] [--enhance]
//               [--allow-origin https://app.example,https://other.example | *] [--public-url https://media.example.com]
// --allow-origin answers pages on those origins (CORS on every response, the file bytes included; 11 MS-09b);
// --public-url is how browsers reach this server, so entries carry absolute URLs (11 MS-09c).
//               [--s3-bucket media --s3-region us-east-1 --s3-endpoint https://… --s3-prefix lib --s3-public-url https://cdn… --s3-name bucket]
// --render serves the Level 0 page (and its stylesheet) at --base-path; --enhance adds the <eureka-browser> element bundle.
// An S3-compatible source (spec 11) reads its credentials from AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY (/ AWS_SESSION_TOKEN).
//               [--gdrive-folder <folderId|root> --gdrive-drive <sharedDriveId> --gdrive-name drive --gdrive-read-only]
//               [--webdav-url https://cloud.example.org/remote.php/dav/files/jp/Photos/ --webdav-name cloud --webdav-read-only]
// A WebDAV source (spec 11 §5) authenticates with WEBDAV_USERNAME + WEBDAV_PASSWORD (an app password) or WEBDAV_TOKEN.
// A Google Drive source (spec 11 §4) authenticates with GOOGLE_APPLICATION_CREDENTIALS (a service-account JSON file),
// GOOGLE_SERVICE_ACCOUNT_EMAIL + GOOGLE_PRIVATE_KEY, or GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET + GOOGLE_REFRESH_TOKEN.
//               [--youtube-channel <UC…|@handle> --youtube-name youtube --youtube-no-playlists]
//               [--atproto-repo <handle|did> --atproto-name atproto --atproto-pds https://pds.example --atproto-collections app.bsky.feed.post,app.bsky.actor.profile]
//               [--atproto-index https://index.example/records --atproto-index-collection app.bsky.feed.post --atproto-index-name feed --atproto-index-recent 200 --atproto-index-blobs]
// An AT Protocol index (spec 11 §4.3.1, read-only) lists one collection across repositories from an endpoint that answers like listRecords.
// A YouTube channel (spec 11 §4.2, read-only) needs YOUTUBE_API_KEY, a Data API v3 key; it never reaches the client.
// An AT Protocol repository (spec 11 §4.3, read-only) needs no key: public XRPC, the PDS discovered from the DID document.
import fs from 'node:fs';
import { createFilesystemSource, type MediaSource } from './fs-source.js';
import { createS3Source } from './s3-source.js';
import { createGoogleDriveSource } from './gdrive-source.js';
import { createWebDavSource } from './webdav-source.js';
import { createYouTubeSource } from './youtube-source.js';
import { createAtprotoSource } from './atproto-source.js';
import { createAtprotoIndexSource } from './atproto-index-source.js';
import { createServiceAccountToken, createRefreshTokenProvider, DRIVE_READONLY_SCOPE, DRIVE_SCOPE, type TokenProvider } from './google/auth.js';
import { startServer } from './server.js';
import { createDefaultRenderer, cssAssets, elementAssets, i18nAssets } from './render.js';
import { createNamedThumbnailer } from './thumbs/named.js';

const argv = process.argv.slice(2);
const args: Record<string, string | true> = {};
for (let i = 0; i < argv.length; i++) { const a = argv[i]!; if (a.startsWith('--')) { const v = argv[i + 1]; if (v && !v.startsWith('--')) { args[a.slice(2)] = v; i++; } else args[a.slice(2)] = true; } }
const otherSource = ['s3-bucket', 'gdrive-folder', 'webdav-url', 'youtube-channel', 'atproto-repo', 'atproto-index'].some((k) => args[k] !== undefined); // without --root, ./media is the default only when nothing else is served
const roots = args.root === undefined && otherSource ? [] : String(args.root ?? './media').split(',');
const names = String(args.name ?? roots.map((r) => r.split('/').filter(Boolean).pop() ?? 'media').join(',')).split(',');
const sources: MediaSource[] = roots.map((root, i) => createFilesystemSource({ id: i, name: names[i] ?? `source-${i}`, root }));
if (typeof args['s3-bucket'] === 'string') {
  const { AWS_ACCESS_KEY_ID: accessKeyId, AWS_SECRET_ACCESS_KEY: secretAccessKey, AWS_SESSION_TOKEN: sessionToken } = process.env;
  if (!accessKeyId || !secretAccessKey) { console.error('--s3-bucket needs AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY in the environment'); process.exit(2); }
  sources.push(createS3Source({
    id: sources.length, name: String(args['s3-name'] ?? args['s3-bucket']), bucket: args['s3-bucket'],
    credentials: { accessKeyId, secretAccessKey, ...(sessionToken ? { sessionToken } : {}) },
    ...(typeof args['s3-region'] === 'string' ? { region: args['s3-region'] } : process.env.AWS_REGION ? { region: process.env.AWS_REGION } : {}),
    ...(typeof args['s3-endpoint'] === 'string' ? { endpoint: args['s3-endpoint'] } : process.env.AWS_ENDPOINT_URL_S3 ? { endpoint: process.env.AWS_ENDPOINT_URL_S3 } : {}),
    ...(typeof args['s3-prefix'] === 'string' ? { prefix: args['s3-prefix'] } : {}),
    ...(typeof args['s3-public-url'] === 'string' ? { publicBaseUrl: args['s3-public-url'] } : {}),
    ...(args['s3-path-style'] ? { forcePathStyle: true } : {}),
    ...(args['s3-no-probe'] ? { probe: false } : {})
  }));
}
if (args['gdrive-folder'] || args['gdrive-drive']) {
  const readOnly = !!args['gdrive-read-only'];
  const getToken = googleTokenFromEnv(readOnly);
  if (!getToken) { console.error('--gdrive-folder needs GOOGLE_APPLICATION_CREDENTIALS, or GOOGLE_SERVICE_ACCOUNT_EMAIL + GOOGLE_PRIVATE_KEY, or GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET + GOOGLE_REFRESH_TOKEN'); process.exit(2); }
  sources.push(createGoogleDriveSource({
    id: sources.length, name: String(args['gdrive-name'] ?? 'drive'), getToken,
    ...(typeof args['gdrive-folder'] === 'string' ? { rootFolderId: args['gdrive-folder'] } : {}),
    ...(typeof args['gdrive-drive'] === 'string' ? { driveId: args['gdrive-drive'] } : {}),
    ...(readOnly ? { readOnly: true } : {}), ...(args['gdrive-no-probe'] ? { probe: false } : {})
  }));
}
if (typeof args['webdav-url'] === 'string') {
  const { WEBDAV_USERNAME: username, WEBDAV_PASSWORD: password, WEBDAV_TOKEN: token } = process.env;
  if (!token && username === undefined) console.error('--webdav-url without WEBDAV_USERNAME/WEBDAV_PASSWORD or WEBDAV_TOKEN: connecting anonymously');
  sources.push(createWebDavSource({
    id: sources.length, name: String(args['webdav-name'] ?? 'webdav'), url: args['webdav-url'],
    ...(username !== undefined ? { username } : {}), ...(password !== undefined ? { password } : {}), ...(token ? { token } : {}),
    ...(args['webdav-read-only'] ? { readOnly: true } : {}), ...(args['webdav-no-probe'] ? { probe: false } : {}), ...(args['webdav-no-previews'] ? { nextcloudPreviews: false } : {})
  }));
}
if (typeof args['youtube-channel'] === 'string') {
  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey) { console.error('--youtube-channel needs YOUTUBE_API_KEY in the environment'); process.exit(2); }
  sources.push(createYouTubeSource({ id: sources.length, name: String(args['youtube-name'] ?? 'youtube'), channelId: args['youtube-channel'], apiKey, ...(args['youtube-no-playlists'] ? { playlists: false } : {}) }));
}
if (typeof args['atproto-repo'] === 'string') { // one AT Protocol repository, public and read-only (spec 11 §4.3): no key, no login
  const collections = typeof args['atproto-collections'] === 'string' ? args['atproto-collections'].split(',').map((s) => s.trim()).filter(Boolean) : undefined;
  sources.push(createAtprotoSource({ id: sources.length, name: String(args['atproto-name'] ?? 'atproto'), identifier: args['atproto-repo'], ...(typeof args['atproto-pds'] === 'string' ? { pds: args['atproto-pds'] } : {}), ...(collections?.length ? { collections } : {}) }));
}
if (typeof args['atproto-index'] === 'string') { // one collection across repositories, from an index the host names (spec 11 §4.3.1)
  if (typeof args['atproto-index-collection'] !== 'string') { console.error('--atproto-index needs --atproto-index-collection, the NSID to list'); process.exit(2); }
  const recent = typeof args['atproto-index-recent'] === 'string' ? Number(args['atproto-index-recent']) : NaN;
  sources.push(createAtprotoIndexSource({ id: sources.length, name: String(args['atproto-index-name'] ?? 'atproto-index'), index: args['atproto-index'], collection: args['atproto-index-collection'], ...(Number.isFinite(recent) && recent >= 0 ? { recent } : {}), ...(args['atproto-index-blobs'] === true ? { blobs: true } : {}), log: (l) => console.error(l) })); // --atproto-index-blobs: serve the pictures records reference, fetched from each repository's server under the guards of 11 MS-98
}
if (!sources.length) { console.error('nothing to serve: pass --root, --s3-bucket, --gdrive-folder, --webdav-url, --youtube-channel, --atproto-repo and/or --atproto-index'); process.exit(2); }

/** A Google token provider from the environment, or undefined when nothing is configured. */
export function googleTokenFromEnv(readOnly: boolean, env: NodeJS.ProcessEnv = process.env): TokenProvider | undefined {
  const scopes = [readOnly ? DRIVE_READONLY_SCOPE : DRIVE_SCOPE];
  if (env.GOOGLE_APPLICATION_CREDENTIALS) {
    const sa = JSON.parse(fs.readFileSync(env.GOOGLE_APPLICATION_CREDENTIALS, 'utf8')) as { client_email: string; private_key: string };
    return createServiceAccountToken({ clientEmail: sa.client_email, privateKey: sa.private_key, scopes, ...(env.GOOGLE_IMPERSONATE ? { subject: env.GOOGLE_IMPERSONATE } : {}) });
  }
  if (env.GOOGLE_SERVICE_ACCOUNT_EMAIL && env.GOOGLE_PRIVATE_KEY) return createServiceAccountToken({ clientEmail: env.GOOGLE_SERVICE_ACCOUNT_EMAIL, privateKey: env.GOOGLE_PRIVATE_KEY, scopes, ...(env.GOOGLE_IMPERSONATE ? { subject: env.GOOGLE_IMPERSONATE } : {}) });
  if (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.GOOGLE_REFRESH_TOKEN) return createRefreshTokenProvider({ clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET, refreshToken: env.GOOGLE_REFRESH_TOKEN });
  return undefined;
}
// --thumbnails sharp | magick | sharp,magick: previews for files no source pictures, rendered into --thumbnail-cache (11 MS-70, MS-75, MS-78)
const thumbnails = typeof args.thumbnails === 'string' || args.thumbnails === true ? {
  thumbnailer: await createNamedThumbnailer(args.thumbnails === true ? 'sharp' : args.thumbnails),
  ...(typeof args['thumbnail-cache'] === 'string' ? { cacheDir: args['thumbnail-cache'] } : {}),
  ...(typeof args['thumbnail-max-mb'] === 'string' ? { maxSourceBytes: Number(args['thumbnail-max-mb']) * 1024 * 1024 } : {}),
  ...(typeof args['thumbnail-min-kb'] === 'string' ? { minSourceBytes: Number(args['thumbnail-min-kb']) * 1024 } : {})
} : undefined;
const { port } = await startServer({
  sources,
  ...(thumbnails ? { thumbnails } : {}),
  port: Number(args.port ?? process.env.PORT ?? 3000),
  host: String(args.host ?? '127.0.0.1'),
  basePath: String(args['base-path'] ?? '/'),
  ...(typeof args.static === 'string' ? { staticDir: args.static } : {}),
  ...(typeof args['allow-origin'] === 'string' ? { allowOrigin: args['allow-origin'] } : {}),
  ...(typeof args['public-url'] === 'string' ? { publicUrl: args['public-url'] } : {}),
  ...(args.render || args.enhance ? { renderPage: createDefaultRenderer({ enhance: !!args.enhance }), assetFiles: { ...cssAssets(), ...i18nAssets(), ...(args.enhance ? elementAssets() : {}) } } : {}),
  log: (l) => console.error(l)
});
console.log(`eureka reference server on http://127.0.0.1:${port}  sources: ${sources.map((s) => `${s.id}=${s.name}`).join(', ')}`);
