import { shuffle } from './random.js';
import type { BilingualRow } from './trivia-bank/types.js';
import { rows as animals } from './trivia-bank/animals.js';
import { rows as food } from './trivia-bank/food-drink.js';
import { rows as geography } from './trivia-bank/geography.js';
import { rows as history } from './trivia-bank/history.js';
import { rows as movies } from './trivia-bank/movies.js';
import { rows as music } from './trivia-bank/music.js';
import { rows as science } from './trivia-bank/science.js';
import { rows as sports } from './trivia-bank/sports.js';
import { rows as technology } from './trivia-bank/technology.js';
import { rows as videoGames } from './trivia-bank/video-games.js';

export type TriviaLanguage = 'en' | 'pt';

export interface TriviaQuestion {
  theme: string;
  text: string;
  choices: string[];
  correctIndex: number;
}

interface ThemeBank {
  theme: Record<TriviaLanguage, string>;
  rows: readonly BilingualRow[];
}

const THEMES: ThemeBank[] = [
  { theme: { en: 'Science', pt: 'Ciência' }, rows: science },
  { theme: { en: 'History', pt: 'História' }, rows: history },
  { theme: { en: 'Geography', pt: 'Geografia' }, rows: geography },
  { theme: { en: 'Movies', pt: 'Cinema' }, rows: movies },
  { theme: { en: 'Music', pt: 'Música' }, rows: music },
  { theme: { en: 'Sports', pt: 'Desporto' }, rows: sports },
  { theme: { en: 'Food & Drink', pt: 'Comida e Bebida' }, rows: food },
  { theme: { en: 'Animals', pt: 'Animais' }, rows: animals },
  { theme: { en: 'Video Games', pt: 'Videojogos' }, rows: videoGames },
  { theme: { en: 'Technology', pt: 'Tecnologia' }, rows: technology },
];

/** Offset of each language's fields within a bilingual row. */
const FIELD_OFFSET: Record<TriviaLanguage, number> = { en: 0, pt: 5 };

/**
 * Builds the question pool for one language. Answer order is shuffled on every call,
 * so each game sees the choices in a different order.
 */
export function buildTriviaBank(language: TriviaLanguage): { questions: TriviaQuestion[]; themes: string[] } {
  const offset = FIELD_OFFSET[language];
  const questions = THEMES.flatMap(({ theme, rows }) =>
    rows.map((row) => {
      const [text, correct, ...wrong] = row.slice(offset, offset + 5);
      const choices = shuffle([correct, ...wrong]);
      return { theme: theme[language], text, choices, correctIndex: choices.indexOf(correct) };
    }),
  );
  return { questions, themes: THEMES.map((entry) => entry.theme[language]) };
}
