import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

type EventType = {
  id: string;
  title: string;
};

type Slot = {
  start: string;
  end: string;
};

async function getFirstSlot(request: APIRequestContext, title: string): Promise<Slot> {
  const typesResponse = await request.get('/api/event-types');
  expect(typesResponse.ok()).toBeTruthy();
  const types = (await typesResponse.json()) as EventType[];
  const eventType = types.find((item) => item.title === title);
  expect(eventType, `тип встречи «${title}» должен быть в публичном списке`).toBeTruthy();

  const slotsResponse = await request.get(`/api/event-types/${eventType!.id}/slots`);
  expect(slotsResponse.ok()).toBeTruthy();
  const slots = (await slotsResponse.json()) as Slot[];
  expect(slots.length, 'должен быть хотя бы один свободный слот').toBeGreaterThan(0);
  const slot = slots[0];
  expect(slot).toBeTruthy();
  return slot;
}

async function bookViaUi(
  page: Page,
  request: APIRequestContext,
  title: string,
  guestName: string,
  email: string,
  comment?: string,
) {
  const slot = await getFirstSlot(request, title);
  const [datePart, timePart] = slot.start.split('T');
  const [year, month, day] = datePart.split('-');
  const dateLabel = `${day}.${month}.${year}`;
  const startTime = timePart.slice(0, 5);

  await page.goto('/booking');
  await expect(page.getByRole('heading', { name: 'Бронирование' })).toBeVisible();
  await page.getByRole('button', { name: `Выбрать тип «${title}»` }).click();
  await page.getByRole('button', { name: dateLabel }).click();
  await page.getByRole('button', { name: `Слот ${startTime}` }).click();

  await page.getByLabel(/Имя/).fill(guestName);
  await page.getByLabel(/Email/).fill(email);
  if (comment !== undefined) {
    await page.getByLabel(/Комментарий/).fill(comment);
  }
  await page.getByRole('button', { name: 'Забронировать' }).click();

  const confirmation = page.getByTestId('booking-confirmation');
  await expect(confirmation).toBeVisible();
  await expect(confirmation).toContainText('Вы забронировали звонок');
  await expect(confirmation).toContainText(title);
  await expect(confirmation).toContainText(startTime);
}

async function selectBookingFilter(page: Page, optionName: string) {
  await page.getByRole('combobox', { name: 'Тип встречи' }).click();
  await page.getByRole('option', { name: optionName, exact: true }).click();
}

test('владелец фильтрует встречи по типу, включая архивный, и возвращается ко всем типам', async ({
  page,
  request,
}) => {
  const unique = Date.now();
  const title = `E2E встреча ${unique}`;
  const email = `e2e-${unique}@example.com`;
  const secondEmail = `e2e-second-${unique}@example.com`;

  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'Календарь владельца' })).toBeVisible();

  await page.getByRole('button', { name: 'Создать тип встречи' }).click();
  await page.getByLabel(/Название/).fill(title);
  await page.getByLabel(/Описание/).fill('Сценарий фильтра из Playwright');
  await page.getByLabel(/Длительность, минут/).fill('30');
  await page.getByRole('button', { name: 'Сохранить' }).click();
  await expect(page.getByRole('cell', { name: title })).toBeVisible();

  await bookViaUi(page, request, title, 'Гость E2E', email, 'Комментарий E2E');
  await bookViaUi(page, request, 'Знакомство', 'Гость без комментария', secondEmail);

  await page.goto('/admin');
  await page.getByRole('tab', { name: 'Встречи' }).click();
  await expect(page.getByText('Гость E2E')).toBeVisible();
  await expect(page.getByText('Гость без комментария')).toBeVisible();
  await expect(page.getByText(email)).toBeVisible();
  await expect(page.getByText('Комментарий E2E')).toBeVisible();
  await expect(page.getByRole('cell', { name: title })).toBeVisible();

  // Основной сценарий: выбран активный тип — остаются только его встречи.
  await selectBookingFilter(page, title);
  await expect(page.getByText('Гость E2E')).toBeVisible();
  await expect(page.getByText('Гость без комментария')).toHaveCount(0);
  await expect(page.getByText('Комментарий E2E')).toBeVisible();

  // Соседний сценарий: другой тип показывает только свою встречу без комментария.
  await selectBookingFilter(page, 'Знакомство');
  await expect(page.getByText('Гость без комментария')).toBeVisible();
  await expect(page.getByText('Гость E2E')).toHaveCount(0);

  // Пустой отфильтрованный список отличается от ошибки и полного отсутствия встреч.
  await selectBookingFilter(page, 'Консультация');
  await expect(page.getByText('По выбранному типу предстоящих встреч нет')).toBeVisible();

  // Возврат к «Все типы» показывает все встречи, включая комментарий и другой тип.
  await selectBookingFilter(page, 'Все типы');
  await expect(page.getByText('Гость E2E')).toBeVisible();
  await expect(page.getByText('Гость без комментария')).toBeVisible();
  await expect(page.getByText('Комментарий E2E')).toBeVisible();

  // Архивируем тип с уже назначенной встречей и убеждаемся, что фильтр по нему работает.
  await page.getByRole('tab', { name: 'Типы встреч' }).click();
  const row = page.getByRole('row', { name: new RegExp(title) });
  await expect(row).toBeVisible();
  await row.getByRole('button', { name: 'Архивировать' }).click();
  await page.getByRole('button', { name: 'Архивировать тип' }).click();
  await expect(page.getByRole('button', { name: 'Архивировать тип' })).toBeHidden();

  await page.getByRole('tab', { name: 'Встречи' }).click();
  await selectBookingFilter(page, title);
  await expect(page.getByText('Гость E2E')).toBeVisible();
  await expect(page.getByText('Гость без комментария')).toHaveCount(0);
  await expect(page.getByText('Комментарий E2E')).toBeVisible();

  await selectBookingFilter(page, 'Все типы');
  await expect(page.getByText('Гость E2E')).toBeVisible();
  await expect(page.getByText('Гость без комментария')).toBeVisible();
});
