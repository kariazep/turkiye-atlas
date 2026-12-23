import { LabelLine } from '../../components/Screen';
import { toUpperTr } from '../../lib/turkish';
import { strings } from '../../strings';

// Dışa aktarma ekranının üst etiketi ve başlığı; ekranın kodu yüklenirken de görünür (App.tsx).
export function ExportTitle() {
  return (
    <>
      <LabelLine>{toUpperTr(strings.settings.title)}</LabelLine>
      <h1 className="font-serif text-title font-semibold text-ink">{strings.exports.title}</h1>
    </>
  );
}
