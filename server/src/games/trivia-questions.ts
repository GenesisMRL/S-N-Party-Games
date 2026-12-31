import { shuffle } from './random.js';
import type { BilingualRow } from './trivia-bank/types.js';
import { rows as animals } from './trivia-bank/animals.js';
import { rows as food } from './trivia-bank/food-drink.js';
import { rows as generalKnowledge } from './trivia-bank/general-knowledge.js';
import { rows as geography } from './trivia-bank/geography.js';
import { rows as history } from './trivia-bank/history.js';
import { rows as movies } from './trivia-bank/movies.js';
import { rows as music } from './trivia-bank/music.js';
import { rows as science } from './trivia-bank/science.js';
import { rows as sports } from './trivia-bank/sports.js';
import { rows as technology } from './trivia-bank/technology.js';
import { rows as videoGames } from './trivia-bank/video-games.js';

export type TriviaLanguage = 'en' | 'pt';

const LANGUAGES: TriviaLanguage[] = ['en', 'pt'];

/** A question in both languages. Choices share one order, so `correctIndex` is valid for each. */
export interface TriviaQuestion {
  themeId: string;
  text: Record<TriviaLanguage, string>;
  choices: Record<TriviaLanguage, string[]>;
  correctIndex: number;
}

export interface TriviaTheme {
  id: string;
  name: Record<TriviaLanguage, string>;
}

interface ThemeBank extends TriviaTheme {
  rows: readonly BilingualRow[];
}

/** Easy, broad questions. The game offers and draws these more often. */
export const GENERAL_THEME_ID = 'general';

const THEMES: ThemeBank[] = [
  { id: GENERAL_THEME_ID, name: { en: 'General Knowledge', pt: 'Cultura Geral' }, rows: generalKnowledge },
  { id: 'science', name: { en: 'Science', pt: 'Ciência' }, rows: science },
  { id: 'history', name: { en: 'History', pt: 'História' }, rows: history },
  { id: 'geography', name: { en: 'Geography', pt: 'Geografia' }, rows: geography },
  { id: 'movies', name: { en: 'Movies', pt: 'Cinema' }, rows: movies },
  { id: 'music', name: { en: 'Music', pt: 'Música' }, rows: music },
  { id: 'sports', name: { en: 'Sports', pt: 'Desporto' }, rows: sports },
  { id: 'food', name: { en: 'Food & Drink', pt: 'Comida e Bebida' }, rows: food },
  { id: 'animals', name: { en: 'Animals', pt: 'Animais' }, rows: animals },
  { id: 'video-games', name: { en: 'Video Games', pt: 'Videojogos' }, rows: videoGames },
  { id: 'technology', name: { en: 'Technology', pt: 'Tecnologia' }, rows: technology },
];

/** Offset of each language's fields within a bilingual row. */
const FIELD_OFFSET: Record<TriviaLanguage, number> = { en: 0, pt: 5 };

/**
 * Builds the bilingual question pool. Answer order is shuffled on every call (identically
 * for both languages), so each game sees the choices in a different order.
 */
export function buildTriviaBank(): { questions: TriviaQuestion[]; themes: TriviaTheme[] } {
  const questions = THEMES.flatMap(({ id, rows }) =>
    rows.map((row) => {
      const order = shuffle([0, 1, 2, 3]);
      const field = (language: TriviaLanguage) => row.slice(FIELD_OFFSET[language], FIELD_OFFSET[language] + 5);
      const text = Object.fromEntries(LANGUAGES.map((language) => [language, field(language)[0]])) as Record<TriviaLanguage, string>;
      const choices = Object.fromEntries(LANGUAGES.map((language) => {
        const answers = field(language).slice(1);
        return [language, order.map((index) => answers[index])];
      })) as Record<TriviaLanguage, string[]>;
      return { themeId: id, text, choices, correctIndex: order.indexOf(0) };
    }),
  );
  return { questions, themes: THEMES.map(({ id, name }) => ({ id, name })) };
}
