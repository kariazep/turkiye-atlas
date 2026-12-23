// Yalnızca testlerin kullandığı örnek turlar: gerçek atlastan, her çalıştırmada aynı sorularla.
import { atlasByPlate } from '../data/atlas/index';
import { createRound, type QuizKind, type QuizRound, type Random } from './quiz';
import { answerQuestion, nextQuestion, startGame, type QuizGame } from './quizGame';

// Tekrarlanabilir rastgele sayı üreteci (Lehmer).
export function sampleRandom(seed = 7): Random {
  let state = seed;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}

function build(): QuizRound {
  const round = createRound(atlasByPlate, null, sampleRandom());
  if (!round) {
    throw new Error('Örnek tur kurulamadı');
  }
  return round;
}

export const SAMPLE_ROUND: QuizRound = build();

// Sorunun doğru yanıtı ya da ilk yanlış seçeneği.
export function optionFor(round: QuizRound, index: number, correct: boolean): number {
  const { plate, options } = round.questions[index];
  return correct ? plate : (options.find((option) => option !== plate) as number);
}

// İlk soruları verilen sonuçlarla yanıtlanmış ve geçilmiş tur; sıradaki soru yanıtsızdır.
export function playedGame(results: readonly boolean[], best?: number, round = SAMPLE_ROUND): QuizGame {
  return results.reduce(
    (game, correct, index) => nextQuestion(answerQuestion(game, index, optionFor(round, index, correct), best), index),
    startGame(round),
  );
}

// Örnek turun o türden ilk sorusunda duran tur; önceki sorular doğru yanıtlanmıştır.
export function gameAtKind(kind: QuizKind): QuizGame {
  const index = SAMPLE_ROUND.questions.findIndex(({ type }) => type === kind);
  return playedGame(Array<boolean>(index).fill(true));
}

// İlk doğru sayıda doğru, kalanı yanlış yanıtlı bitmiş tur.
export function finishedGame(score: number, best?: number): QuizGame {
  return playedGame(SAMPLE_ROUND.questions.map((_, index) => index < score), best);
}
