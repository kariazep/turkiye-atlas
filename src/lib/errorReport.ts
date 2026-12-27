// Kurtarma ekranındaki "Hata ayrıntısı" metni. Yalnızca sürüm, hatanın adı ve iletisi, bileşen yığını ve son arka plan
// hatası yazılır; defter içeriği, not, kayıt adı ya da rota eklenmez.
import { strings } from '../strings';

export interface ErrorSummary {
  name: string;
  message: string;
}

// Fırlatılan değer Error olmayabilir (metin, null, düz nesne); metne çevrilemese de sonuç döner.
export function summarizeError(error: unknown): ErrorSummary {
  try {
    if (error instanceof Error) {
      return { name: String(error.name), message: String(error.message) };
    }
    return { name: typeof error, message: String(error) };
  } catch {
    return { name: typeof error, message: '' };
  }
}

// İletiler sınırsız uzayabilir (ör. okunamayan metni içinde taşıyan hata); rapora bu kadarı girer.
export const MAX_MESSAGE_LENGTH = 500;

const clip = (message: string) =>
  message.length > MAX_MESSAGE_LENGTH ? `${message.slice(0, MAX_MESSAGE_LENGTH)}…` : message;

export interface ErrorReportInput {
  version: string;
  error: unknown;
  componentStack: string;
  background: ErrorSummary | null;
}

export function formatErrorReport({ version, error, componentStack, background }: ErrorReportInput): string {
  const labels = strings.errorScreen.report;
  const { name, message } = summarizeError(error);
  const lines = [`${labels.version}: ${version}`, `${labels.name}: ${name}`, `${labels.message}: ${clip(message)}`];
  const stack = componentStack.trim();
  if (stack !== '') {
    lines.push(`${labels.componentStack}:`, stack);
  }
  if (background) {
    lines.push(`${labels.background}: ${background.name}: ${clip(background.message)}`);
  }
  return lines.join('\n');
}
