// Kaynak adreslerine giden tek istek: yalnızca http ve https, yalnızca herkese açık IP adresleri. Yönlendirme izlenmez,
// gövde okunmaz; yanıttan yalnızca durum kodu ve Location alınır. Denetlenen IP, bağlanılan IP'nin kendisidir: ad
// çözümlemesi bağlantının içinde (lookup) yapılır, ayrıca sorulup yeniden çözülmez.
import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { BlockList, isIP } from 'node:net';
import { USER_AGENT } from '../lib/overpass-client.mjs';

const CLIENTS = new Map([
  ['http:', http],
  ['https:', https],
]);

// Gidilmeyen IPv4 aralıkları: özel, yerel, bağlantı yerel, paylaşılan, belge, ölçüm, çok noktaya yayın, ayrılmış.
const BLOCKED_IPV4 = [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  // İş akışının makinesi Azure'dadır; bu adres orada makinenin kendi hizmetidir.
  ['168.63.129.16', 32],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
];
// IPv6'da yalnızca genel adresler (2000::/3) açıktır; ::1, fc00::/7, fe80::/10, ff00::/8 ve 64:ff9b::/96 bunun dışında kalır.
// İçinden IPv4 taşıyan (Teredo, 6to4) ve belge aralıkları da çıkarılır.
const BLOCKED_IPV6 = [
  ['2001::', 32],
  ['2001:db8::', 32],
  ['2002::', 16],
];

const blocked = new BlockList();
for (const [address, prefix] of BLOCKED_IPV4) blocked.addSubnet(address, prefix, 'ipv4');
for (const [address, prefix] of BLOCKED_IPV6) blocked.addSubnet(address, prefix, 'ipv6');
const globalIpv6 = new BlockList();
globalIpv6.addSubnet('2000::', 3, 'ipv6');

// IPv4 eşlemeli IPv6 adresinin (::ffff:127.0.0.1 ya da ::ffff:7f00:1) içindeki IPv4; başka adreste null.
function mappedIpv4(address) {
  // URL, adresi tek biçime indirir: [::ffff:7f00:1]
  const [, high, low] = /^\[::ffff:([\da-f]+):([\da-f]+)\]$/.exec(new URL(`http://[${address}]/`).hostname) ?? [];
  if (high === undefined) return null;
  const [a, b] = [parseInt(high, 16), parseInt(low, 16)];
  return [a >> 8, a & 255, b >> 8, b & 255].join('.');
}

// Bu IP'ye bağlanılabilir mi? IP olmayan metin için false.
export function isPublicAddress(address) {
  const family = isIP(address);
  if (family === 4) return !blocked.check(address, 'ipv4');
  // Bölge ekli adres (fe80::1%eth0) yalnızca yerel ağda anlamlıdır.
  if (family !== 6 || address.includes('%')) return false;
  const ipv4 = mappedIpv4(address);
  if (ipv4 !== null) return isPublicAddress(ipv4);
  return globalIpv6.check(address, 'ipv6') && !blocked.check(address, 'ipv6');
}

// Adrese hiç bağlanılmadı: protokol http(s) değil ya da IP herkese açık değil.
export class ForbiddenAddressError extends Error {
  constructor() {
    super('bu adrese gidilmez');
    this.name = 'ForbiddenAddressError';
    this.code = 'ADDRESS_FORBIDDEN';
  }
}

/**
 * İsteği yapan işlevi kurar: ({ method, url, signal }) => Promise<{ status, location }>.
 * isAllowed ve lookup yalnızca testler için değiştirilir.
 */
export function createRequest({ isAllowed = isPublicAddress, lookup = dns.lookup } = {}) {
  // node:http bağlanacağı IP'yi buradan alır; izinsiz IP'ler elenir, hiçbiri kalmazsa bağlanılmaz.
  const guardedLookup = (hostname, options, callback) => {
    lookup(hostname, { ...options, all: true }, (error, addresses) => {
      if (error) {
        callback(error);
        return;
      }
      const allowed = addresses.filter(({ address }) => isAllowed(address));
      if (allowed.length === 0) callback(new ForbiddenAddressError());
      else if (options.all) callback(null, allowed);
      else callback(null, allowed[0].address, allowed[0].family);
    });
  };

  return ({ method, url, signal }) =>
    new Promise((resolve, reject) => {
      const { protocol, hostname, port, pathname, search } = new URL(url);
      const client = CLIENTS.get(protocol);
      const host = hostname.replace(/^\[(.*)\]$/, '$1');
      // Adres IP yazılıysa lookup çağrılmaz; burada denetlenir.
      if (client === undefined || (isIP(host) !== 0 && !isAllowed(host))) {
        reject(new ForbiddenAddressError());
        return;
      }
      const request = client.request({
        method,
        hostname: host,
        port: port === '' ? undefined : port,
        // Adresteki kullanıcı adı ve parola bilerek alınmaz.
        path: `${pathname}${search}`,
        headers: { 'User-Agent': USER_AGENT, Accept: '*/*' },
        lookup: guardedLookup,
        agent: false,
        signal,
      });
      request.on('response', (response) => {
        resolve({ status: response.statusCode, location: response.headers.location });
        // Gövde okunmadan bağlantı kapatılır.
        request.destroy();
      });
      // Yanıttan sonraki kapanma hatası da buraya düşer; söz o zaman çoktan tutulmuştur.
      request.on('error', reject);
      request.end();
    });
}
