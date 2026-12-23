// Gerçek eklenti Proxy'siyle: yükleyici de sardığı yöntemler de askıda kalmaz. Node'da eklentinin web sürümü çalışır;
// depolama olmadığı için çağrılar reddedilir, önemli olan sonuçlanmalarıdır.
import { expect, it } from 'vitest';
import { loadCacheFiles } from './cacheFiles';

it('yükleyici düz nesne döndürür, yöntemleri sonuçlanır', async () => {
  const files = await loadCacheFiles();
  expect(Object.keys(files)).toEqual(['list', 'write', 'removeFolder', 'removeFile']);
  const settled = await Promise.allSettled([
    files.list(''),
    files.write('paylas/1/a.gpx', { kind: 'text', text: 'a', mimeType: 'application/gpx+xml' }),
    files.removeFolder('paylas/1'),
    files.removeFile('a.json'),
  ]);
  expect(settled).toHaveLength(4);
}, 2000);
