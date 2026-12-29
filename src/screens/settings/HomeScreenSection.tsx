import { useEffect, useId, useRef, useState } from 'react';
import { JournalNotice } from '../../components/JournalNotice';
import { LabelLine } from '../../components/Screen';
import { SECONDARY_BUTTON } from '../../components/buttonClasses';
import { Status, type StatusLine } from '../../components/Status';
import { todayIso, type Journal } from '../../lib/journal/model';
import { useJournal, useReadableJournal } from '../../lib/journal/react';
import { appearanceOf, type ThemeChoice } from '../../lib/prefs/prefs';
import { usePrefs } from '../../lib/prefs/react';
import { loadWidgetWriter } from '../../lib/widget/loadWriter';
import { NO_WIDGET, platformWidgetApi } from '../../lib/widget/plugin';
import type { WidgetApi, WidgetStatus, WidgetWriter } from '../../lib/widget/types';
import { strings } from '../../strings';

const text = strings.settings.homeScreen;

// before: soru açılmadan önceki widget sayısı.
type Step = { kind: 'idle' | 'working' | 'failed' } | { kind: 'asked'; before: number };

const LINES: Record<Step['kind'], StatusLine> = {
  idle: null,
  working: { text: text.working, tone: 'info' },
  asked: { text: text.asked, tone: 'info' },
  failed: { text: text.failed, tone: 'error' },
};

interface HomeScreenSectionProps {
  // Widget eklentisi ve özet yazıcısı; testler taklidini verir. api null ise (tarayıcı) bölüm çizilmez.
  api?: WidgetApi | null;
  loadWriter?: () => Promise<WidgetWriter>;
}

// "ANA EKRAN": widget'ı telefonun ana ekranına ekleme. Android kullanıcının soruya ne dediğini bildirmez; bölüm hiçbir
// yerde "eklendi" demez, ekrandaki widget sayısını yeniden sorar.
export function HomeScreenSection({ api = platformWidgetApi(), loadWriter = loadWidgetWriter }: HomeScreenSectionProps) {
  return api === null ? null : <HomeScreen api={api} loadWriter={loadWriter} />;
}

function HomeScreen({ api, loadWriter }: { api: WidgetApi; loadWriter: () => Promise<WidgetWriter> }) {
  const loading = useJournal().status === 'loading';
  const journal = useReadableJournal();
  const { prefs } = usePrefs();
  // Sorulana kadar null.
  const [widget, setWidget] = useState<WidgetStatus | null>(null);
  const [step, setStep] = useState<Step>({ kind: 'idle' });
  // İkinci dokunuş ekran yeniden çizilmeden gelebilir; kilit bu yüzden durumda değildir.
  const busy = useRef(false);
  const onScreen = useRef(false);
  const reasonId = useId();

  // Durum açılışta ve ekrana her dönüşte sorulur. Android'in sorusu uygulamayı arkaya atmadan üstünde açılabilir; o zaman
  // görünürlük değişmez, yalnızca pencere odağını geri alır.
  useEffect(() => {
    onScreen.current = true;
    async function ask() {
      const next = await api.status().catch(() => null);
      if (!onScreen.current) {
        return;
      }
      if (next === null) {
        // Hiç sorulamadıysa elle ekleme tarifi kalır; sonradan sorulamadıysa bilinen durum geçerlidir.
        setWidget((known) => known ?? NO_WIDGET);
        return;
      }
      setWidget(next);
      setStep((current) => (current.kind === 'asked' && next.count > current.before ? { kind: 'idle' } : current));
    }
    const onReturn = () => {
      if (document.visibilityState === 'visible') {
        void ask();
      }
    };
    void ask();
    document.addEventListener('visibilitychange', onReturn);
    window.addEventListener('focus', onReturn);
    return () => {
      onScreen.current = false;
      document.removeEventListener('visibilitychange', onReturn);
      window.removeEventListener('focus', onReturn);
    };
  }, [api]);

  // Önce özet, sonra Android'in sorusu: widget dolu gelsin. Özet yazılamazsa soru açılmaz.
  async function add(current: Journal, theme: ThemeChoice, before: number) {
    if (busy.current) {
      return;
    }
    busy.current = true;
    setStep({ kind: 'working' });
    try {
      const writer = await loadWriter();
      await writer.write({ journal: current, theme, today: todayIso(new Date()) });
      // Bu arada ekrandan çıkıldıysa soru başka bir ekranın üstünde açılmaz.
      if (onScreen.current) {
        await api.pin();
        setStep({ kind: 'asked', before });
      }
    } catch {
      setStep({ kind: 'failed' });
    } finally {
      busy.current = false;
    }
  }

  const working = step.kind === 'working';
  // Defter, ayarlar ve durum okunana kadar açıklamanın altında bir şey yoktur.
  const ready = loading || prefs === null || widget === null ? null : { ...widget, theme: appearanceOf(prefs).theme };
  return (
    <section className="border-t border-divider pt-5 pb-6">
      <div className="flex flex-col gap-3 px-margin pb-3">
        <LabelLine heading>{text.label}</LabelLine>
        <p className="font-sans text-body text-ink">{text.intro}</p>
        {ready !== null && ready.count > 0 ? <p className="font-sans text-body text-ink">{text.added}</p> : null}
      </div>
      {ready !== null && journal === null ? (
        <div id={reasonId}>
          <JournalNotice />
        </div>
      ) : null}
      <div className="flex flex-col gap-3 px-margin">
        {ready === null ? null : ready.canPin ? (
          // İş sürerken disabled yazılmaz: disabled öğe, üstündeki odağı düşürürdü.
          <button
            type="button"
            disabled={journal === null}
            aria-disabled={working || undefined}
            aria-describedby={journal === null ? reasonId : undefined}
            onClick={() => {
              if (journal !== null) {
                void add(journal, ready.theme, ready.count);
              }
            }}
            className={`${SECONDARY_BUTTON} py-2 text-center ${working ? 'opacity-50' : ''}`.trim()}
          >
            {text.add}
          </button>
        ) : (
          <p className="font-sans text-body text-ink">{text.manual}</p>
        )}
        <Status line={LINES[step.kind]} />
      </div>
    </section>
  );
}
