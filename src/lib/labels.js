/** Подписи ролей для UI */
export const ROLE_LABELS = {
  ADMIN: 'Администратор',
  STUDENT: 'Студент',
  RECRUITER: 'Рекрутер',
};

export const REQUEST_STATUS_LABELS = {
  CREATION: 'Создание',
  SYNC: 'Синхронизация',
  WAITING: 'Ожидание ответа',
  EXPECTATION: 'Ожидание',
  STUDENT_CONFIRMED: 'Студент принял',
  RECRUITER_CONFIRMED: 'Рекрутер подтвердил',
  SUCCESS: 'Успешно',
  REFUSAL: 'Отклонено',
};

export const TU_PHASE_LABELS = {
  NOT_APPLICABLE: 'Не применимо',
  WAITING_STUDENT: 'Ожидание студента',
  WAITING_RECRUITER: 'Ожидание рекрутёра',
  COMPLETED: 'ТУ завершено',
  REJECTED: 'ТУ отклонено',
};

export const CHAT_SYSTEM_EVENT_LABELS = {
  TU_STUDENT_CONFIRMED: 'Студент подтвердил ТУ',
  TU_RECRUITER_CONFIRMED: 'Рекрутер подтвердил ТУ',
  TU_CONFIRMED: 'ТУ подтверждено',
  TU_REJECTED: 'ТУ отклонено',
  REQUEST_SENT: 'Заявка отправлена',
  REQUEST_ACCEPTED: 'Заявка принята',
  REQUEST_REJECTED: 'Заявка отклонена',
};

export const WORK_FORMAT_LABELS = {
  REMOTE: 'Удалённо',
  OFFICE: 'В офисе',
  HYBRID: 'Гибрид',
};

export const EMPLOYMENT_TYPE_LABELS = {
  INTERNSHIP: 'Стажировка',
  PART_TIME: 'Частичная занятость',
  FULL_TIME: 'Полная занятость',
  PROJECT: 'Проект',
};

export const VACANCY_STATUS_LABELS = {
  PENDING_REVIEW: 'На модерации',
  PUBLISHED: 'Опубликована',
  REJECTED: 'Отклонена',
  DRAFT: 'Черновик',
  CLOSED: 'Закрыта',
  ARCHIVED: 'В архиве',
};

export const ACCOUNT_STATUS_LABELS = {
  PENDING_APPROVAL: 'На модерации',
  APPROVED: 'Одобрен',
  REJECTED: 'Отклонён',
  REGISTRATION: 'Регистрация',
  IN_REVISION: 'Доработка',
};

export const COOPERATION_FORMAT_LABELS = {
  SEMESTER_PROJECT: 'Проект на семестр',
  SUMMER_PRACTICE: 'Летняя практика',
  INTERNSHIP: 'Стажировка',
  VACANCY: 'Вакансия',
  OTHER: 'Другое',
};

export const RECRUITMENT_REQUEST_STATUS_LABELS = {
  OPEN: 'Открыта',
  CLOSED: 'Закрыта',
  ARCHIVED: 'В архиве',
};

export const RECRUITMENT_RESPONSE_STATUS_LABELS = {
  PENDING: 'Ждёт решения',
  ACCEPTED: 'Принят',
  REJECTED: 'Отказ',
};

export const RECRUITMENT_PAPERWORK_LABELS = {
  SELF_EMPLOYED: 'СМЗ / ИП',
  LABOR_CODE: 'ТК РФ',
  OTHER: 'Другое',
};

export const RECRUITMENT_ENGAGEMENT_LABELS = {
  FULL_TIME: 'Полная занятость',
  PART_TIME: 'Частичная занятость',
  PROJECT_WORK: 'Проектная работа',
  OTHER: 'Другое',
};

export const RECRUITMENT_WEEKLY_LOAD_LABELS = {
  UP_TO_10: 'До 10 часов',
  H10_TO_19: '10–19 часов',
  H20_TO_39: '20–39 часов',
  H40_PLUS: '40 часов и больше',
};

export const RECRUITMENT_PAY_PERIOD_LABELS = {
  HOUR: 'Час',
  DAY: 'День',
  MONTH: 'Месяц',
  PROJECT: 'Проект',
};

export const RECRUITMENT_SALARY_TAX_LABELS = {
  GROSS: 'До вычета налога',
  NET: 'На руки',
};

export const REGISTRATION_STATUS_LABELS = {
  PENDING: 'На рассмотрении',
  APPROVED: 'Одобрена',
  REJECTED: 'Отклонена',
};

export const COURSE_LABELS = {
  NEW: 'Новый (модерация)',
  FIRST: '1 курс',
  SECOND: '2 курс',
  THIRD: '3 курс',
  FOURTH: '4 курс',
  FIFTH: '5 курс',
  GRADUATE: 'Выпускник',
};

export const BUSyness_LABELS = {
  FREE: 'Свободен',
  PART_TIME: 'Частичная занятость',
  FULL_TIME: 'Полная занятость',
};

export const ANALYTICS_EVENT_LABELS = {
  PAGE_VIEW: 'Просмотр страницы',
  REGISTRATION_STARTED: 'Начало регистрации',
  REGISTRATION_COMPLETED: 'Регистрация завершена',
  ACCOUNT_APPROVED: 'Аккаунт одобрен',
  APPLICATION_SUBMITTED: 'Отклик на вакансию',
  REQUEST_SUBMITTED: 'Заявка на контакт',
  CHAT_MESSAGE_SENT: 'Сообщение в чате',
  CHAT_TU_CONFIRMED: 'ТУ подтверждено',
  CHAT_TU_REJECTED: 'ТУ отклонено',
  CHAT_SUCCESS: 'Успешный чат',
};

export const FUNNEL_EVENT_ORDER = [
  'PAGE_VIEW',
  'REGISTRATION_STARTED',
  'REGISTRATION_COMPLETED',
  'ACCOUNT_APPROVED',
  'APPLICATION_SUBMITTED',
  'REQUEST_SUBMITTED',
  'CHAT_MESSAGE_SENT',
  'CHAT_TU_CONFIRMED',
  'CHAT_TU_REJECTED',
  'CHAT_SUCCESS',
];

export const MAIL_SKIP_REASONS = {
  NO_EMAIL: 'Нет почты, письмо не отправляли',
  DUPLICATE: 'Такой адрес уже был в этой пачке',
  NOT_FOUND: 'Карточка не найдена',
};

export function labelOf(map, key, fallback = '—') {
  if (key == null || key === '') return fallback;
  return map[key] ?? key;
}
