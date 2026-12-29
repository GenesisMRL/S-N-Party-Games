/**
 * One trivia question in both languages, as a flat tuple:
 *   [0] English question
 *   [1] English correct answer
 *   [2..4] English wrong answers
 *   [5] Portuguese question
 *   [6] Portuguese correct answer
 *   [7..9] Portuguese wrong answers
 */
export type BilingualRow = readonly [
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
];
