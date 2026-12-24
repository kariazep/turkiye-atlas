// Ana ekrandaki widget'ın uygulamadaki ucu: özetini güncel tutar ve widget'a dokununca ilgili ekranı açar. Hiçbir şey
// çizmez; tarayıcıda hiçbir şey yapmaz.
import { useEffect, useRef } from 'react';
import { useReadableJournal } from '../lib/journal/react';
import { useNavigation } from '../lib/navigation';
import { appearanceOf } from '../lib/prefs/prefs';
import { usePrefs } from '../lib/prefs/react';
import { registerWidgetTaps } from '../lib/widget/openFromWidget';
import { createWidgetSync, platformWidgetSyncDeps, type WidgetSync as Sync } from '../lib/widget/sync';

export function WidgetSync() {
  const journal = useReadableJournal();
  const { prefs } = usePrefs();
  const theme = prefs && appearanceOf(prefs).theme;
  const { navigate, peek } = useNavigation();
  const syncRef = useRef<Sync | null>(null);

  useEffect(() => registerWidgetTaps({ navigate, peek }), [navigate, peek]);

  useEffect(() => {
    const deps = platformWidgetSyncDeps();
    if (!deps) {
      return undefined;
    }
    const sync = createWidgetSync(deps);
    syncRef.current = sync;
    const onVisibilityChange = () => sync.setVisible(document.visibilityState === 'visible');
    onVisibilityChange();
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      sync.dispose();
      syncRef.current = null;
    };
  }, []);

  // Yukarıdakinden sonra çalışır.
  useEffect(() => syncRef.current?.update(journal, theme), [journal, theme]);

  return null;
}
