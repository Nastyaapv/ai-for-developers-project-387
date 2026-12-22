import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  archiveEventType,
  createEventType,
  listAdminBookings,
  listAdminEventTypes,
  updateEventType,
  type AdminBooking,
  type EventType,
} from '../client';
import { AdminPage } from './AdminPage';

vi.mock('../client', () => ({
  listAdminEventTypes: vi.fn(),
  createEventType: vi.fn(),
  updateEventType: vi.fn(),
  archiveEventType: vi.fn(),
  listAdminBookings: vi.fn(),
}));

const activeType: EventType = {
  id: 'active-1',
  title: 'Знакомство',
  description: 'Короткий звонок',
  durationMinutes: 15,
  archived: false,
};

const archivedType: EventType = {
  id: 'archived-1',
  title: 'Старый формат',
  description: 'Больше не используется',
  durationMinutes: 45,
  archived: true,
};

const adminBookings: AdminBooking[] = [
  {
    id: 'booking-1',
    eventTypeId: 'active-1',
    eventTypeTitle: 'Знакомство',
    guestName: 'Иван',
    guestEmail: 'ivan@example.com',
    guestComment: 'Вопрос по проекту',
    start: '2026-12-14T10:00:00+03:00',
    end: '2026-12-14T10:15:00+03:00',
    createdAt: '2026-12-13T08:00:00+03:00',
  },
  {
    id: 'booking-2',
    eventTypeId: 'archived-1',
    eventTypeTitle: 'Старый формат',
    guestName: 'Мария',
    guestEmail: 'maria@example.com',
    start: '2026-12-15T12:00:00+03:00',
    end: '2026-12-15T12:45:00+03:00',
    createdAt: '2026-12-13T09:00:00+03:00',
  },
];

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  vi.mocked(listAdminEventTypes).mockResolvedValue({
    data: [activeType, archivedType],
    error: undefined,
    response: new Response(),
  } as never);
  vi.mocked(createEventType).mockResolvedValue({
    data: activeType,
    error: undefined,
    response: new Response(),
  } as never);
  vi.mocked(updateEventType).mockResolvedValue({
    data: activeType,
    error: undefined,
    response: new Response(),
  } as never);
  vi.mocked(archiveEventType).mockResolvedValue({
    data: undefined,
    error: undefined,
    response: new Response(),
  } as never);
  vi.mocked(listAdminBookings).mockResolvedValue({
    data: adminBookings,
    error: undefined,
    response: new Response(),
  } as never);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function renderPage() {
  return render(
    <MantineProvider>
      <AdminPage />
    </MantineProvider>,
  );
}

describe('админка: типы встреч', () => {
  it('показывает активные и архивные типы', async () => {
    renderPage();

    expect(await screen.findByText('Знакомство')).toBeInTheDocument();
    expect(screen.getByText('15 мин')).toBeInTheDocument();
    expect(screen.getByText('Старый формат')).toBeInTheDocument();
    expect(screen.getByText('45 мин')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Встречи' })).toBeInTheDocument();
  });

  it('создаёт тип встречи через модальное окно', async () => {
    renderPage();
    await screen.findByText('Знакомство');

    fireEvent.click(screen.getByRole('button', { name: 'Создать тип встречи' }));
    fireEvent.change(await screen.findByLabelText(/Название/), { target: { value: 'Новый тип' } });
    fireEvent.change(screen.getByLabelText(/Описание/), { target: { value: 'Описание' } });
    fireEvent.change(screen.getByLabelText(/Длительность, минут/), { target: { value: '40' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => {
      expect(createEventType).toHaveBeenCalledWith({
        body: { title: 'Новый тип', description: 'Описание', durationMinutes: 40 },
      });
    });
    await waitFor(() => {
      expect(listAdminEventTypes).toHaveBeenCalledTimes(2);
    });
  });

  it('редактирует тип встречи', async () => {
    renderPage();
    await screen.findByText('Знакомство');

    fireEvent.click(screen.getByRole('button', { name: 'Редактировать' }));
    fireEvent.change(await screen.findByLabelText(/Название/), {
      target: { value: 'Обновлённое название' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => {
      expect(updateEventType).toHaveBeenCalledWith({
        path: { id: 'active-1' },
        body: {
          title: 'Обновлённое название',
          description: 'Короткий звонок',
          durationMinutes: 15,
        },
      });
    });
  });

  it('показывает ошибку валидации в модальном окне', async () => {
    vi.mocked(createEventType).mockResolvedValue({
      error: {
        type: 'validation_failed',
        title: 'Ошибка валидации',
        status: 422,
        detail: 'Проверьте заполнение полей.',
        errors: [{ field: 'title', message: 'название обязательно' }],
      },
      response: new Response(),
    } as never);
    renderPage();
    await screen.findByText('Знакомство');

    fireEvent.click(screen.getByRole('button', { name: 'Создать тип встречи' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Сохранить' }));

    expect(await screen.findByText('Проверьте заполнение полей.')).toBeInTheDocument();
    expect(screen.getByText('title: название обязательно')).toBeInTheDocument();
  });

  it('архивирует тип после подтверждения', async () => {
    renderPage();
    await screen.findByText('Знакомство');

    fireEvent.click(screen.getByRole('button', { name: 'Архивировать' }));
    expect(
      await screen.findByText(/Тип «Знакомство» перестанет показываться гостям/),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Архивировать тип' }));

    await waitFor(() => {
      expect(archiveEventType).toHaveBeenCalledWith({ path: { id: 'active-1' } });
    });
  });
});

describe('админка: встречи', () => {
  it('показывает предстоящие встречи всех типов', async () => {
    renderPage();
    await screen.findByText('Знакомство');

    fireEvent.click(screen.getByRole('tab', { name: 'Встречи' }));

    expect(await screen.findByText('Иван')).toBeInTheDocument();
    expect(screen.getByText('ivan@example.com')).toBeInTheDocument();
    expect(screen.getByText('Вопрос по проекту')).toBeInTheDocument();
    expect(screen.getByText('Мария')).toBeInTheDocument();
    expect(screen.getByText('maria@example.com')).toBeInTheDocument();
    expect(screen.getAllByText('Старый формат').length).toBeGreaterThan(0);
    expect(screen.getByText('14.12.2026 10:00–10:15')).toBeInTheDocument();
    expect(screen.getByText('15.12.2026 12:00–12:45')).toBeInTheDocument();
  });

  it('показывает пустое состояние списка встреч', async () => {
    vi.mocked(listAdminBookings).mockResolvedValue({
      data: [],
      error: undefined,
      response: new Response(),
    } as never);
    renderPage();
    await screen.findByText('Знакомство');

    fireEvent.click(screen.getByRole('tab', { name: 'Встречи' }));

    expect(await screen.findByText('Предстоящих встреч нет.')).toBeInTheDocument();
  });

  it('показывает ошибку загрузки встреч и повторяет запрос', async () => {
    vi.mocked(listAdminBookings)
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({
        data: adminBookings,
        error: undefined,
        response: new Response(),
      } as never);
    renderPage();
    await screen.findByText('Знакомство');

    fireEvent.click(screen.getByRole('tab', { name: 'Встречи' }));
    expect(await screen.findByText('Не удалось загрузить встречи')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(await screen.findByText('Иван')).toBeInTheDocument();
  });

  it('по умолчанию выбирает все типы, показывает архивные и фильтрует список', async () => {
    vi.mocked(listAdminBookings).mockImplementation((options) => {
      const eventTypeId = options?.query?.eventTypeId;
      const data = eventTypeId
        ? adminBookings.filter((item) => item.eventTypeId === eventTypeId)
        : adminBookings;
      return Promise.resolve({
        data,
        error: undefined,
        response: new Response(),
      }) as never;
    });
    renderPage();
    await screen.findByText('Знакомство');

    fireEvent.click(screen.getByRole('tab', { name: 'Встречи' }));
    expect(await screen.findByText('Иван')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Все типы')).toBeInTheDocument();
    expect(listAdminBookings).toHaveBeenCalledWith();

    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Тип встречи' }));
    expect(
      await screen.findByRole('option', { name: 'Все типы', hidden: true }),
    ).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Старый формат', hidden: true })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('option', { name: 'Старый формат', hidden: true }));

    await waitFor(() => {
      expect(listAdminBookings).toHaveBeenCalledWith({ query: { eventTypeId: 'archived-1' } });
    });
    expect(await screen.findByText('Мария')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByText('Иван')).not.toBeInTheDocument();
    });

    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Тип встречи' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Все типы', hidden: true }));
    expect(await screen.findByText('Иван')).toBeInTheDocument();
    expect(screen.getByText('Мария')).toBeInTheDocument();
  });

  it('показывает отдельное сообщение для пустого результата выбранного типа', async () => {
    vi.mocked(listAdminBookings).mockImplementation((options) => {
      const data = options?.query?.eventTypeId ? [] : adminBookings;
      return Promise.resolve({
        data,
        error: undefined,
        response: new Response(),
      }) as never;
    });
    renderPage();
    await screen.findByText('Знакомство');

    fireEvent.click(screen.getByRole('tab', { name: 'Встречи' }));
    expect(await screen.findByText('Иван')).toBeInTheDocument();
    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Тип встречи' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Старый формат', hidden: true }));

    expect(
      await screen.findByText('По выбранному типу предстоящих встреч нет'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Предстоящих встреч нет.')).not.toBeInTheDocument();
  });

  it('повторяет запрос с выбранным фильтром после ошибки', async () => {
    let attempts = 0;
    vi.mocked(listAdminBookings).mockImplementation((options) => {
      if (options?.query?.eventTypeId) {
        attempts += 1;
        if (attempts === 1) {
          return Promise.reject(new Error('network')) as never;
        }
        return Promise.resolve({
          data: [adminBookings[1]],
          error: undefined,
          response: new Response(),
        }) as never;
      }
      return Promise.resolve({
        data: adminBookings,
        error: undefined,
        response: new Response(),
      }) as never;
    });
    renderPage();
    await screen.findByText('Знакомство');

    fireEvent.click(screen.getByRole('tab', { name: 'Встречи' }));
    expect(await screen.findByText('Иван')).toBeInTheDocument();
    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Тип встречи' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Старый формат', hidden: true }));
    expect(await screen.findByText('Не удалось загрузить встречи')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(await screen.findByText('Мария')).toBeInTheDocument();
    expect(listAdminBookings).toHaveBeenLastCalledWith({ query: { eventTypeId: 'archived-1' } });
  });

  it('показывает ошибку из SDK-ответа для выбранного типа и повторяет запрос', async () => {
    let attempts = 0;
    vi.mocked(listAdminBookings).mockImplementation((options) => {
      if (options?.query?.eventTypeId === 'archived-1') {
        attempts += 1;
        if (attempts === 1) {
          return Promise.resolve({
            error: {
              type: 'invalid_event_type',
              status: 400,
              title: 'Некорректный тип встречи',
              detail: 'Выбранный тип встречи не поддерживается.',
            },
            data: undefined,
            response: new Response(),
          }) as never;
        }
        return Promise.resolve({
          data: [adminBookings[1]],
          error: undefined,
          response: new Response(),
        }) as never;
      }
      return Promise.resolve({
        data: adminBookings,
        error: undefined,
        response: new Response(),
      }) as never;
    });
    renderPage();
    await screen.findByText('Знакомство');

    fireEvent.click(screen.getByRole('tab', { name: 'Встречи' }));
    expect(await screen.findByText('Иван')).toBeInTheDocument();
    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Тип встречи' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Старый формат', hidden: true }));

    expect(await screen.findByText('Не удалось загрузить встречи')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Повторить' })).toBeInTheDocument();
    expect(screen.queryByText('По выбранному типу предстоящих встреч нет')).not.toBeInTheDocument();
    expect(screen.queryByText('Мария')).not.toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(listAdminBookings).toHaveBeenLastCalledWith({ query: { eventTypeId: 'archived-1' } });

    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(await screen.findByText('Мария')).toBeInTheDocument();
    expect(listAdminBookings).toHaveBeenLastCalledWith({ query: { eventTypeId: 'archived-1' } });
    expect(listAdminBookings).toHaveBeenCalledTimes(3);
  });

  it('не перезаписывает актуальный список устаревшим ответом', async () => {
    let resolveAll: (value: unknown) => void = () => {};
    let resolveArchived: (value: unknown) => void = () => {};
    const allPromise = new Promise<unknown>((resolve) => {
      resolveAll = resolve;
    });
    const archivedPromise = new Promise<unknown>((resolve) => {
      resolveArchived = resolve;
    });
    vi.mocked(listAdminBookings).mockImplementation((options) => {
      const promise = options?.query?.eventTypeId ? archivedPromise : allPromise;
      return promise as never;
    });
    renderPage();
    await screen.findByText('Знакомство');

    fireEvent.click(screen.getByRole('tab', { name: 'Встречи' }));
    await waitFor(() => {
      expect(listAdminBookings).toHaveBeenCalledTimes(1);
    });
    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Тип встречи' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Старый формат', hidden: true }));
    await waitFor(() => {
      expect(listAdminBookings).toHaveBeenCalledWith({ query: { eventTypeId: 'archived-1' } });
    });

    resolveArchived({
      data: [adminBookings[1]],
      error: undefined,
      response: new Response(),
    });
    expect(await screen.findByText('Мария')).toBeInTheDocument();

    await act(async () => {
      resolveAll({
        data: adminBookings,
        error: undefined,
        response: new Response(),
      });
    });
    expect(screen.queryByText('Иван')).not.toBeInTheDocument();
    expect(screen.getByText('Мария')).toBeInTheDocument();
  });
});
