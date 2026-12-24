// İsteğin kendisi gerçek bir yerel sunucuyla denenir; 127.0.0.1'e izin yalnızca testte verilir.
import http from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { realClock } from './clock.mjs';
import { checkLinks } from './links.mjs';
import { ForbiddenAddressError, createRequest, isPublicAddress } from './request.mjs';

const servers = [];
afterEach(() => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    server.close();
  }
});

async function listen(handler) {
  const seen = [];
  const server = http.createServer((request, response) => {
    seen.push({ method: request.method, url: request.url, headers: request.headers });
    handler(request, response);
  });
  servers.push(server);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { seen, port: server.address().port };
}

// Her adı verilen IP'ye çözen DNS.
function lookupTo(...addresses) {
  const asked = [];
  const lookup = (hostname, options, callback) => {
    asked.push(hostname);
    callback(null, addresses.map((address) => ({ address, family: address.includes(':') ? 6 : 4 })));
  };
  return { lookup, asked };
}

const signal = new AbortController().signal;
const allowAll = () => true;

describe('gidilebilen adresler', () => {
  it.each(['8.8.8.8', '172.15.0.1', '172.32.0.1', '192.167.1.1', '100.128.0.1', '2606:4700::1111', '::ffff:8.8.8.8'])('%s açıktır', (address) => {
    expect(isPublicAddress(address)).toBe(true);
  });

  it.each([
    '10.0.0.1',
    '172.16.0.1',
    '172.31.255.255',
    '192.168.1.1',
    '127.0.0.1',
    '169.254.169.254',
    '0.0.0.0',
    '100.64.0.1',
    '168.63.129.16',
    '198.18.0.1',
    '203.0.113.5',
    '224.0.0.1',
    '255.255.255.255',
    '::1',
    '::',
    'fc00::1',
    'fdff::1',
    'fe80::1',
    'fe80::1%eth0',
    'ff02::1',
    '::ffff:10.0.0.1',
    '::ffff:7f00:1',
    '0:0:0:0:0:ffff:c0a8:0101',
    '64:ff9b::a00:1',
    '2002:a00:1::',
    '2001:db8::1',
    'adres değil',
  ])('%s kapalıdır', (address) => {
    expect(isPublicAddress(address)).toBe(false);
  });
});

describe('istek', () => {
  it('yalnızca durum kodunu ve yönlendirme adresini döndürür; kişisel bilgi taşımaz', async () => {
    const { seen, port } = await listen((_, response) => response.writeHead(302, { Location: '/yeni', 'Set-Cookie': 'a=1' }).end('gövde'));
    const request = createRequest({ isAllowed: allowAll });
    expect(await request({ method: 'HEAD', url: `http://ad:parola@127.0.0.1:${port}/eski?x=1`, signal })).toEqual({ status: 302, location: '/yeni' });
    expect(seen).toEqual([
      { method: 'HEAD', url: '/eski?x=1', headers: { host: `127.0.0.1:${port}`, 'user-agent': 'turkiye-atlasi-veri/0.1', accept: '*/*', connection: 'close' } },
    ]);
  });

  it('GET yanıtının gövdesi okunmadan bağlantı kapatılır', async () => {
    let closed;
    const closing = new Promise((resolve) => {
      closed = resolve;
    });
    // Hiç bitmeyen gövde: istemci kapatmazsa söz tutulmaz.
    const { port } = await listen((_, response) => {
      response.writeHead(200);
      const timer = setInterval(() => response.write('x'.repeat(1000)), 5);
      response.on('close', () => {
        clearInterval(timer);
        closed(true);
      });
    });
    const request = createRequest({ isAllowed: allowAll });
    expect(await request({ method: 'GET', url: `http://127.0.0.1:${port}/`, signal })).toEqual({ status: 200, location: undefined });
    expect(await closing).toBe(true);
  });

  it('IP yazılı adres ad çözümlemesine sorulmadan denetlenir ve bağlanılmaz', async () => {
    const { seen, port } = await listen((_, response) => response.end());
    const { lookup, asked } = lookupTo('8.8.8.8');
    const request = createRequest({ lookup });
    // Onluk ve onaltılık yazılmış IP'yi URL tek biçime indirir.
    for (const host of ['127.0.0.1', '2130706433', '0x7f.1', '[::ffff:127.0.0.1]', '[::1]', '10.0.0.1', '169.254.169.254']) {
      await expect(request({ method: 'HEAD', url: `http://${host}:${port}/`, signal })).rejects.toThrow(ForbiddenAddressError);
    }
    expect(asked).toEqual([]);
    expect(seen).toEqual([]);
  });

  it.each(['127.0.0.1', '::ffff:127.0.0.1', '192.168.1.1', '::1', 'fe80::1'])('özel IP’ye (%s) çözülen ada bağlanılmaz', async (address) => {
    const { seen, port } = await listen((_, response) => response.end());
    const { lookup, asked } = lookupTo(address);
    const request = createRequest({ lookup });
    await expect(request({ method: 'HEAD', url: `http://site.example:${port}/`, signal })).rejects.toThrow(ForbiddenAddressError);
    expect(asked).toEqual(['site.example']);
    expect(seen).toEqual([]);
  });

  it('bağlanılan IP denetlenen IP’nin kendisidir: ad bir kez çözülür, izinsiz IP’ler elenir', async () => {
    const { seen, port } = await listen((_, response) => response.end());
    const { lookup, asked } = lookupTo('10.0.0.1', '127.0.0.1');
    const request = createRequest({ lookup, isAllowed: (address) => address === '127.0.0.1' });
    expect(await request({ method: 'HEAD', url: `http://site.example:${port}/`, signal })).toMatchObject({ status: 200 });
    expect(asked).toEqual(['site.example']);
    expect(seen).toHaveLength(1);
  });

  it.each(['ftp://127.0.0.1/', 'file:///etc/passwd', 'data:text/plain,x'])('http ve https dışındaki adrese (%s) gidilmez', async (url) => {
    await expect(createRequest({ isAllowed: allowAll })({ method: 'HEAD', url, signal })).rejects.toThrow(ForbiddenAddressError);
  });

  it('adı bulunamayan sunucunun hata kodu olduğu gibi gelir', async () => {
    const lookup = (hostname, options, callback) => callback(Object.assign(new Error('yok'), { code: 'ENOTFOUND' }));
    await expect(createRequest({ lookup })({ method: 'HEAD', url: 'https://yok.example/', signal })).rejects.toMatchObject({ code: 'ENOTFOUND' });
  });
});

describe('gerçek sunucuyla denetim', () => {
  it.each(['http://10.0.0.1/', 'http://[::ffff:a00:1]/', 'file:///etc/passwd', 'http://ic.example/'])('yönlendirme %s adresine götürse de gidilmez', async (location) => {
    const { seen, port } = await listen((_, response) => response.writeHead(302, { Location: location }).end());
    const request = createRequest({
      isAllowed: (address) => address === '127.0.0.1' || isPublicAddress(address),
      lookup: lookupTo('192.168.0.10').lookup,
    });
    const url = `http://127.0.0.1:${port}/`;
    const { outcomes } = await checkLinks({ urls: [url], clock: realClock, request });
    expect(outcomes.get(url)).toEqual({ outcome: 'unreachable', kind: 'forbidden' });
    expect(seen).toHaveLength(1);
  });

  it('HEAD 405 verirse GET ile okunur', async () => {
    const { seen, port } = await listen((request, response) => response.writeHead(request.method === 'HEAD' ? 405 : 200).end('sayfa'));
    const url = `http://127.0.0.1:${port}/`;
    const { outcomes } = await checkLinks({ urls: [url], clock: realClock, request: createRequest({ isAllowed: allowAll }) });
    expect(outcomes.get(url)).toEqual({ outcome: 'ok' });
    expect(seen.map(({ method }) => method)).toEqual(['HEAD', 'GET']);
  });
});
