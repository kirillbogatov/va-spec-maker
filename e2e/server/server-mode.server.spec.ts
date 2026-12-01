import { readFile } from 'node:fs/promises';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { DEMO } from '../helpers';

// Серверный режим: у всех тестов один сервер и одна база, поэтому шаги идут по порядку в одном файле.
test.describe.configure({ mode: 'serial' });

const AUTH_TIMEOUT = { timeout: 20_000 };

/** Отдельный контекст браузера — как другой компьютер: своих данных в браузере нет, только сервер. */
async function freshPage(browser: Browser): Promise<Page> {
  return (await browser.newContext()).newPage();
}

const profile = (page: Page, login: string) => page.getByRole('button', { name: `Профиль: ${login}` }).first();

async function signIn(page: Page, login: string, password: string) {
  await page.getByRole('textbox', { name: 'Логин' }).fill(login);
  await page.getByRole('textbox', { name: 'Пароль' }).fill(password);
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(profile(page, login)).toBeVisible(AUTH_TIMEOUT);
}

async function openUsers(page: Page) {
  await profile(page, 'admin').click();
  await page.getByRole('menuitem', { name: 'Пользователи' }).click();
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'Пользователи' })).toBeVisible();
}

test('данные хранятся на сервере и видны с другого компьютера', async ({ browser }) => {
  const admin = await freshPage(browser);

  await test.step('первый запуск: администратор создаётся на сервере', async () => {
    await admin.goto('/#/');
    await expect(admin.getByText('Пользователи и проекты хранятся на сервере', { exact: false })).toBeVisible();
    await admin.getByLabel('Логин', { exact: true }).fill('admin');
    await admin.getByLabel('Пароль', { exact: true }).fill('admin-pass-1');
    await admin.getByLabel('Повторите пароль', { exact: true }).fill('admin-pass-1');
    await admin.getByRole('button', { name: 'Создать и войти' }).click();
    await expect(profile(admin, 'admin')).toBeVisible(AUTH_TIMEOUT);
    await expect(admin.getByRole('heading', { name: 'Проектов пока нет' })).toBeVisible();
  });

  await test.step('демо-проект добавляется в серверную базу', async () => {
    await admin.getByRole('button', { name: 'Добавить демо' }).click();
    await expect(admin.getByText(DEMO).first()).toBeVisible();
    await expect(admin.getByText('Проекты хранятся только в этом браузере')).toHaveCount(0);
  });

  await test.step('новый пользователь добавляется администратором', async () => {
    await openUsers(admin);
    const dialog = admin.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Добавить пользователя' }).click();
    await dialog.getByRole('textbox', { name: 'Логин' }).fill('anna');
    await dialog.getByRole('textbox', { name: 'Пароль (от 8 символов)' }).fill('anna-pass-1');
    await dialog.getByRole('button', { name: 'Сохранить' }).click();
    await expect(dialog.getByRole('listitem').filter({ hasText: 'anna' })).toBeVisible(AUTH_TIMEOUT);
    await admin.keyboard.press('Escape');
  });

  const anna = await freshPage(browser);
  await test.step('с другого компьютера: вход и тот же проект', async () => {
    await anna.goto('/#/');
    await expect(anna.getByRole('heading', { name: 'Вход', exact: true })).toBeVisible();
    await signIn(anna, 'anna', 'anna-pass-1');
    await expect(anna.getByText(DEMO).first()).toBeVisible();
  });

  await test.step('проект открывается, разделы читаются с сервера', async () => {
    await anna.getByText(DEMO).first().click();
    await anna.waitForURL(/#\/p\/\d+/);
    const nav = anna.getByRole('navigation', { name: 'Основная навигация' }).first();
    await expect(nav.getByRole('link', { name: 'Интенты', exact: true })).toContainText(/[1-9]\d*/);
  });

  await test.step('Word-спецификация скачивается файлом', async () => {
    await anna.goto('/#/');
    await anna.getByRole('button', { name: `Действия с проектом ${DEMO}` }).first().click();
    const download = anna.waitForEvent('download');
    await anna.getByRole('menuitem', { name: 'Скачать .docx' }).click();
    const bytes = await readFile(await (await download).path());
    expect([bytes[0], bytes[1]]).toEqual([0x50, 0x4b]);
  });

  await test.step('удалённый пользователь теряет доступ', async () => {
    await openUsers(admin);
    await admin.getByRole('button', { name: 'Действия с пользователем anna' }).click();
    await admin.getByRole('menuitem', { name: 'Удалить' }).click();
    await admin.getByRole('alertdialog').getByRole('button', { name: 'Удалить' }).click();
    await admin.keyboard.press('Escape');
    await anna.reload();
    await expect(anna.getByRole('heading', { name: 'Вход', exact: true })).toBeVisible(AUTH_TIMEOUT);
  });

  await test.step('выход и повторный вход администратора', async () => {
    await profile(admin, 'admin').click();
    await admin.getByRole('menuitem', { name: 'Выйти' }).click();
    await expect(admin.getByRole('heading', { name: 'Вход', exact: true })).toBeVisible();
    await signIn(admin, 'admin', 'admin-pass-1');
    await expect(admin.getByText(DEMO).first()).toBeVisible();
  });
});
