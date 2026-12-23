// Oynanan tur (saf işlevler): sıradaki soru, verilen yanıtlar ve sonuç. Turun kendisi quiz.ts'ten gelir. Geçersiz ya da
// yinelenen işlem aynı nesneyi döndürür: çift dokunuşun ikincisi hiçbir şeyi değiştirmez.
import { QUIZ_LENGTH, type QuizQuestion, type QuizRound } from './quiz';

export interface QuizGame {
  readonly round: QuizRound;
  // Ekrandaki sorunun sırası (0 – 9); QUIZ_LENGTH: bitiş.
  readonly index: number;
  // Verilen yanıtlar (plaka), soru sırasıyla. Ekrandaki soru yanıtlandıysa sıradan bir fazla öğe vardır.
  readonly answers: readonly number[];
  // Son yanıt verildiğinde önceki en iyi sonuç aşıldı mı.
  readonly newBest: boolean;
}

export function startGame(round: QuizRound): QuizGame {
  return { round, index: 0, answers: [], newBest: false };
}

// Ekrandaki soru; bitişte undefined.
export function currentQuestion({ round, index }: QuizGame): QuizQuestion | undefined {
  return round.questions[index];
}

// Ekrandaki sorunun yanıtı; verilmediyse undefined.
export function currentAnswer({ index, answers }: QuizGame): number | undefined {
  return answers[index];
}

// Doğru yanıt sayısı.
export function quizScore({ round, answers }: QuizGame): number {
  return answers.filter((answer, index) => answer === round.questions[index].plate).length;
}

// On soru da yanıtlandı mı (son sorunun yanıtı hâlâ ekranda olabilir).
export function isComplete({ answers }: QuizGame): boolean {
  return answers.length === QUIZ_LENGTH;
}

// index: dokunulan düğmenin sorusu. Yanıtlanmış ya da ekrandan gitmiş soruya yanıt sayılmaz.
// best: turdan önceki en iyi sonuç; hiç oynanmadıysa undefined.
export function answerQuestion(game: QuizGame, index: number, plate: number, best: number | undefined): QuizGame {
  if (index !== game.index || game.answers.length !== index || !currentQuestion(game)?.options.includes(plate)) {
    return game;
  }
  const next = { ...game, answers: [...game.answers, plate] };
  return isComplete(next) ? { ...next, newBest: quizScore(next) > (best ?? 0) } : next;
}

// "Sonraki soru"; son sorudan sonra bitiş gelir. Yanıtlanmamış sorudan geçilmez.
export function nextQuestion(game: QuizGame, index: number): QuizGame {
  return index === game.index && currentAnswer(game) !== undefined ? { ...game, index: index + 1 } : game;
}

// "Bu soruyu geç": skip, turun o sırasına yeni soru koyar (quiz.ts, skipQuestion). Yanıtlanmış soru geçilmez.
export function skipCurrent(game: QuizGame, index: number, skip: (round: QuizRound) => QuizRound): QuizGame {
  if (index !== game.index || currentAnswer(game) !== undefined) {
    return game;
  }
  const round = skip(game.round);
  return round === game.round ? game : { ...game, round };
}
