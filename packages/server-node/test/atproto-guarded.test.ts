import { describe, it, expect } from 'vitest';
import { Readable } from 'node:stream';
import { BlockedError, guardedGet, imageTypeOf, isPublicAddress, vet, type Lookup, type Transport } from '../src/index.js';
import { readCapped } from '../src/atproto/guarded.js';

describe('fetching from an address a stranger chose (11 MS-98)', () => {
  it('knows a public address from one only this server can reach', () => {
    for (const ip of ['8.8.8.8', '104.16.0.1', '172.15.255.255', '172.32.0.1', '192.167.1.1', '100.63.255.255', '100.128.0.1', '198.17.0.1', '2606:4700::1111', '2a00:1450:4001:81b::200e', '::ffff:8.8.8.8']) expect(isPublicAddress(ip), ip).toBe(true);
    for (const ip of [
      '0.0.0.0', '0.1.2.3', '10.0.0.1', '10.255.255.255', '127.0.0.1', '127.1.2.3', '169.254.169.254', '172.16.0.1', '172.31.255.255', '192.168.0.1', '100.64.0.1', '100.127.255.255',
      '192.0.0.1', '192.0.2.1', '192.88.99.1', '198.18.0.1', '198.19.255.255', '198.51.100.7', '203.0.113.9', '224.0.0.1', '239.255.255.255', '240.0.0.1', '255.255.255.255',
      '::', '::1', '::ffff:127.0.0.1', '::ffff:10.0.0.1', '::ffff:a9fe:a9fe', '64:ff9b::7f00:1', 'fc00::1', 'fd12:3456::1', 'fe80::1', 'fe80::1%eth0', 'ff02::1', '2001:db8::1', '2001::1', '2001:0:4136:e378::1', '2002:7f00:1::1', '100::1',
      'localhost', 'example.com', '', '1.2.3', '1.2.3.4.5', '999.1.1.1', ':::'
    ]) expect(isPublicAddress(ip), ip).toBe(false);
  });

  const names: Record<string, string[]> = { 'pds.example': ['203.0.114.10'], 'cdn.example': ['2606:4700::1111', '104.16.0.1'], 'inside.example': ['10.0.0.5'], 'mixed.example': ['104.16.0.1', '127.0.0.1'], 'meta.example': ['169.254.169.254'] };
  const lookup: Lookup = async (host) => { const a = names[host]; if (!a) throw new Error('ENOTFOUND'); return a.map((address) => ({ address, family: address.includes(':') ? 6 : 4 })); };

  it('vets a URL: https, the default port, no credentials, a host name whose every address is public', async () => {
    expect(await vet('https://pds.example/xrpc/x?y=1', lookup)).toMatchObject({ address: { address: '203.0.114.10', family: 4 } });
    expect((await vet('https://cdn.example:443/a', lookup)).address).toEqual({ address: '2606:4700::1111', family: 6 }); // the first address is the one connected to
    const refused = ['http://pds.example/', 'https://pds.example:8443/', 'https://user:pw@pds.example/', 'https://203.0.114.10/', 'https://[2606:4700::1111]/', 'https://localhost/', 'https://intranet/', 'https://pds.example./',
      'https://inside.example/', 'https://meta.example/latest/meta-data', 'https://mixed.example/', 'https://nowhere.example/', 'ftp://pds.example/', 'file:///etc/passwd', 'not a url'];
    for (const url of refused) await expect(vet(url, lookup), url).rejects.toBeInstanceOf(BlockedError);
  });

  /** A transport that answers from a table and records what it was asked to connect to. */
  const table = (answers: Record<string, { status: number; headers?: Record<string, string>; body?: string }>) => {
    const asked: Array<{ url: string; address: string }> = [];
    const transport: Transport = async (url, address) => {
      asked.push({ url: url.href, address: address.address });
      const a = answers[url.href] ?? { status: 404 };
      return { status: a.status, headers: a.headers ?? {}, body: Readable.from([Buffer.from(a.body ?? '')]) };
    };
    return { transport, asked };
  };

  it('follows a redirect by hand, vetting each hop and connecting to the address it checked', async () => {
    const { transport, asked } = table({
      'https://pds.example/blob': { status: 307, headers: { location: 'https://cdn.example/signed?x=1' } },
      'https://cdn.example/signed?x=1': { status: 200, headers: { 'content-type': 'image/jpeg' }, body: 'bytes' }
    });
    const res = await guardedGet('https://pds.example/blob', { lookup, transport });
    expect(res.status).toBe(200);
    expect(res.url.href).toBe('https://cdn.example/signed?x=1');
    expect((await readCapped(res.body, 100))!.toString()).toBe('bytes');
    expect(asked).toEqual([{ url: 'https://pds.example/blob', address: '203.0.114.10' }, { url: 'https://cdn.example/signed?x=1', address: '2606:4700::1111' }]);
  });

  it('refuses a redirect to somewhere it would not have gone, before going there', async () => {
    for (const location of ['https://inside.example/admin', 'http://cdn.example/plain', 'https://169.254.169.254/latest', 'https://meta.example/', 'https://cdn.example:8080/']) {
      const { transport, asked } = table({ 'https://pds.example/blob': { status: 302, headers: { location } } });
      await expect(guardedGet('https://pds.example/blob', { lookup, transport }), location).rejects.toBeInstanceOf(BlockedError);
      expect(asked.map((a) => a.url)).toEqual(['https://pds.example/blob']);
    }
    const loop = table({ 'https://pds.example/a': { status: 301, headers: { location: '/a' } } }); // a relative location is resolved against the hop
    await expect(guardedGet('https://pds.example/a', { lookup, transport: loop.transport })).rejects.toThrow('too many redirects');
    expect(loop.asked).toHaveLength(4); // the first and three redirects
    const bare = table({ 'https://pds.example/a': { status: 307 } });
    await expect(guardedGet('https://pds.example/a', { lookup, transport: bare.transport })).rejects.toBeInstanceOf(BlockedError);
  });

  it('reads a body up to a cap and no further', async () => {
    expect((await readCapped(Readable.from([Buffer.from('abc'), Buffer.from('def')]), 6))!.toString()).toBe('abcdef');
    let read = 0;
    const endless = new Readable({ read() { read++; this.push(Buffer.alloc(1024)); } });
    expect(await readCapped(endless, 4096)).toBeNull();
    expect(read).toBeLessThan(40); // it stopped reading
  });

  it('takes the picture type from the bytes, and takes nothing else for a picture', () => {
    const b = (...bytes: number[]) => Buffer.from(bytes);
    expect(imageTypeOf(b(0xff, 0xd8, 0xff, 0xe0, 0, 0))).toBe('image/jpeg');
    expect(imageTypeOf(b(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0))).toBe('image/png');
    expect(imageTypeOf(Buffer.from('GIF89a....'))).toBe('image/gif');
    expect(imageTypeOf(Buffer.from('RIFF\0\0\0\0WEBPVP8 '))).toBe('image/webp');
    expect(imageTypeOf(Buffer.concat([b(0, 0, 0, 0x1c), Buffer.from('ftypavif')]))).toBe('image/avif');
    for (const text of ['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', '<!doctype html><script>alert(1)</script>', '%PDF-1.7', '', 'RIFF\0\0\0\0WAVEfmt ', '\0\0\0\x1cftypisom']) expect(imageTypeOf(Buffer.from(text, 'latin1')), text).toBeNull();
  });
});
