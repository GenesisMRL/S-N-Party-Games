import { expect, test, type Browser, type Page } from '@playwright/test';

async function openTv(browser: Browser) {
  const tv = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
  await tv.goto('/tv');
  const code = (await tv.locator('.room-code strong').textContent({ timeout: 20_000 }))?.trim() ?? '';
  expect(code).toMatch(/^[A-Z0-9]{4}$/);
  return { tv, code };
}

async function joinPhone(browser: Browser, code: string, name: string) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const phone = await context.newPage();
  const scripts: string[] = [];
  phone.on('request', (request) => { if (request.resourceType() === 'script') scripts.push(request.url()); });
  await phone.goto(`/join/${code}`);
  await phone.locator('input.input').fill(name);
  await phone.getByRole('button', { name: 'Join game' }).click();
  await expect(phone.locator('.player-list .me')).toHaveText(name);
  return { phone, scripts };
}

async function startAndReturn(tv: Page, phones: Page[], gameId: string, tvSelector: string) {
  await tv.locator(`.game-card--${gameId}`).click();
  if (gameId === 'deadshift') await tv.locator('.tv.lobby input.input').fill('Smoke Squad');
  await expect(tv.locator('.btn.start')).toBeEnabled();
  await tv.locator('.btn.start').click();
  await expect(tv.locator('main.tv-playing')).toBeVisible();
  await expect(tv.locator(tvSelector).first()).toBeVisible({ timeout: 20_000 });
  for (const phone of phones) await expect(phone.getByText(/You're in,/)).toHaveCount(0);
  await tv.locator('.back-to-lobby').click();
  await expect(tv.locator('main.tv.lobby')).toBeVisible();
  for (const phone of phones) await expect(phone.getByText(/You're in,/)).toBeVisible();
}

test('a TV and phones can open a room, play every small-group game and return to the lobby', async ({ browser }) => {
  const { tv, code } = await openTv(browser);
  const first = await joinPhone(browser, code, 'Smoke One');
  const second = await joinPhone(browser, code, 'Smoke Two');
  await expect(tv.locator('.lobby-main .player-list li')).toHaveCount(2);
  const phones = [first.phone, second.phone];

  await startAndReturn(tv, phones, 'reaction-race', '.rr-tv');
  await startAndReturn(tv, phones, 'trivia-royale', '.trivia');
  await startAndReturn(tv, phones, 'tower-blasters', '.tb-tv');
  await startAndReturn(tv, phones, 'gunrunners', '.gr-tv');
  await startAndReturn(tv, phones, 'deadshift', '.ds-tv');

  const third = await joinPhone(browser, code, 'Smoke Three');
  await startAndReturn(tv, [...phones, third.phone], 'doodle-duel', '.dd');

  // Phones stay light: the 3D engine only ships to the TV.
  expect(first.scripts.filter((url) => /three/i.test(url))).toEqual([]);
});

test('theme, language and large text changes reach the right screens', async ({ browser }) => {
  const { tv, code } = await openTv(browser);
  const { phone } = await joinPhone(browser, code, 'Theme Tester');

  await tv.getByRole('button', { name: /Island night/ }).click();
  await expect(tv.locator('html')).toHaveAttribute('data-theme', 'night');
  await expect(phone.locator('html')).toHaveAttribute('data-theme', 'night');

  await tv.getByRole('button', { name: 'Português' }).click();
  await expect(phone.getByText(/jogador\(es\) na sala/).first()).toBeVisible();

  await tv.getByRole('button', { name: /Texto grande/ }).click();
  await expect(tv.locator('html')).toHaveAttribute('data-text-size', 'large');
  await expect(phone.locator('html')).not.toHaveAttribute('data-text-size', 'large');
  await tv.getByRole('button', { name: /Texto grande/ }).click();
  await expect(tv.locator('html')).not.toHaveAttribute('data-text-size', 'large');
});
