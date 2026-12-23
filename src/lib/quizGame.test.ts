// Oynanan tur: yanıt kilidi, soruya geçiş, soruyu geçme, sonuç ve en iyi sonucun aşılması.
import { describe, expect, it } from 'vitest';
import { atlasByPlate } from '../data/atlas/index';
import { QUIZ_LENGTH, skipQuestion } from './quiz';
import { answerQuestion, currentAnswer, currentQuestion, isComplete, nextQuestion, quizScore, skipCurrent, startGame } from './quizGame';
import { SAMPLE_ROUND, finishedGame, gameAtKind, optionFor, playedGame, sampleRandom } from './quizGame.testHelper';

const start = startGame(SAMPLE_ROUND);
const [RIGHT, WRONG] = [optionFor(SAMPLE_ROUND, 0, true), optionFor(SAMPLE_ROUND, 0, false)];

describe('yanıt', () => {
  it('ilk yanıt sayılır; aynı soruya ikinci yanıt, aynısı da olsa doğrusu da olsa, turu değiştirmez', () => {
    const answered = answerQuestion(start, 0, WRONG, undefined);
    expect(currentAnswer(answered)).toBe(WRONG);
    expect(quizScore(answered)).toBe(0);
    for (const plate of [RIGHT, WRONG]) {
      expect(answerQuestion(answered, 0, plate, undefined)).toBe(answered);
    }
    expect(start.answers).toEqual([]);
  });

  it('ekranda olmayan sorunun düğmesi ve seçeneklerde olmayan il sayılmaz', () => {
    const second = nextQuestion(answerQuestion(start, 0, RIGHT, undefined), 0);
    expect(answerQuestion(second, 0, WRONG, undefined)).toBe(second);
    expect(answerQuestion(start, 1, optionFor(SAMPLE_ROUND, 1, true), undefined)).toBe(start);
    const other = Array.from({ length: 81 }, (_, i) => i + 1).find((plate) => !SAMPLE_ROUND.questions[0].options.includes(plate)) as number;
    expect(answerQuestion(start, 0, other, undefined)).toBe(start);
  });
});

describe('sonraki soru', () => {
  it('yanıtlanmadan geçilmez; iki kez istenince tek soru ilerler', () => {
    expect(nextQuestion(start, 0)).toBe(start);
    const second = nextQuestion(answerQuestion(start, 0, RIGHT, undefined), 0);
    expect(second.index).toBe(1);
    expect(currentAnswer(second)).toBeUndefined();
    expect(nextQuestion(second, 0)).toBe(second);
  });

  it('onuncu yanıtla tur tamamlanır, bitişte soru yoktur ve sonuç durur', () => {
    const ninth = playedGame(Array<boolean>(9).fill(true));
    expect(isComplete(ninth)).toBe(false);
    const last = answerQuestion(ninth, 9, optionFor(SAMPLE_ROUND, 9, false), undefined);
    expect([isComplete(last), quizScore(last), currentQuestion(last)]).toEqual([true, 9, SAMPLE_ROUND.questions[9]]);
    const finish = nextQuestion(last, 9);
    expect([currentQuestion(finish), quizScore(finish)]).toEqual([undefined, 9]);
    expect(nextQuestion(finish, 10)).toBe(finish);
  });
});

describe('bu soruyu geç', () => {
  it('yerine başka türden soru gelir; sıra, sonuç ve soru sayısı aynı kalır', () => {
    const game = gameAtKind('il');
    const skipped = skipCurrent(game, game.index, (round) => skipQuestion(atlasByPlate, round, game.index, sampleRandom(3)));
    expect(currentQuestion(skipped)?.type).not.toBe('il');
    expect(skipped.round.questions).toHaveLength(QUIZ_LENGTH);
    expect([skipped.index, quizScore(skipped)]).toEqual([game.index, quizScore(game)]);
  });

  it('yanıtlanmış ya da ekrandan gitmiş soru geçilmez', () => {
    const game = gameAtKind('il');
    const never = () => {
      throw new Error('çağrılmamalı');
    };
    const answered = answerQuestion(game, game.index, optionFor(game.round, game.index, true), undefined);
    expect(skipCurrent(answered, game.index, never)).toBe(answered);
    expect(skipCurrent(game, game.index + 1, never)).toBe(game);
  });
});

describe('en iyi sonuç', () => {
  it('yalnızca aşılınca yenidir; ilk turda sıfır yeni en iyi sayılmaz', () => {
    const cases: [score: number, best: number | undefined, isNew: boolean][] = [
      [7, undefined, true],
      [7, 6, true],
      [7, 7, false],
      [7, 8, false],
      [0, undefined, false],
    ];
    expect(cases.map(([score, best]) => finishedGame(score, best).newBest)).toEqual(cases.map(([, , isNew]) => isNew));
    expect(playedGame([true, true], 0).newBest).toBe(false);
  });
});
