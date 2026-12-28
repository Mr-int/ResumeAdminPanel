import { useEffect, useState } from 'react';
import { getPublishedSnapshot } from '../api/studentsAdmin.js';
import { getEducation } from '../api/education.js';
import { DetailGrid } from './ui/DetailGrid.jsx';
import { ApiPhoto } from './ui/ApiPhoto.jsx';
import { LoadingBlock } from './ui/LoadingBlock.jsx';
import { COURSE_LABELS, labelOf } from '../lib/labels.js';
import { contactFieldsFromStudentDto } from '../utils/studentContact.js';

const BUSYNESS_LABELS = {
  FREE: 'Свободен',
  FREELANCE: 'Парт-тайм',
  EMPLOYED: 'Фулл-тайм',
  PROJECT_WORK: 'Проектная работа',
};

const JOB_SEARCH_LABELS = {
  LOOKING: 'Ищет работу',
  CONSIDERING: 'Рассматривает предложения',
  NOT_LOOKING: 'Не ищет',
};

const GENDER_LABELS = {
  MALE: 'Мужской',
  FEMALE: 'Женский',
};

const EXPERIENCE_TYPE_LABELS = {
  WORK: 'Работа',
  PROJECT: 'Проект',
};

const EDUCATION_TYPE_LABELS = {
  STATE: 'Вуз',
  COURSE: 'Курс',
};

function dash(value) {
  if (value == null || String(value).trim() === '') return '—';
  return String(value);
}

function nested(item, key) {
  const inner = item?.[key];
  return inner && typeof inner === 'object' ? inner : item ?? {};
}

function companyTitle(companyId, companies) {
  if (companyId == null || companyId === '' || Number(companyId) === 0) return '';
  const found = (companies ?? []).find((item) => String(item.id) === String(companyId));
  return found?.name || '';
}

function skillNames(skills) {
  return (skills ?? []).map((item) => item?.name).filter(Boolean).join(', ');
}

function cardItems(card) {
  const contact = contactFieldsFromStudentDto(card);
  return [
    { label: 'Имя', value: dash(card?.firstName) },
    { label: 'Фамилия', value: dash(card?.lastName) },
    { label: 'Отчество', value: dash(card?.middleName) },
    { label: 'Город', value: dash(card?.city) },
    { label: 'Дата рождения', value: dash(card?.birthDate) },
    { label: 'Пол', value: labelOf(GENDER_LABELS, card?.gender) },
    { label: 'Курс', value: labelOf(COURSE_LABELS, card?.course) },
    { label: 'Специальность', value: dash(card?.speciality) },
    { label: 'Занятость', value: labelOf(BUSYNESS_LABELS, card?.busyness) },
    { label: 'Желаемый формат', value: labelOf(BUSYNESS_LABELS, card?.desiredBusyness) },
    { label: 'Статус поиска', value: labelOf(JOB_SEARCH_LABELS, card?.jobSearchStatus) },
    { label: 'Почта', value: dash(contact.email) },
    { label: 'Телефон', value: dash(contact.phoneNumber) },
    { label: 'Telegram', value: dash(contact.telegramUsername) },
    { label: 'Ссылка', value: dash(card?.hhLink) },
    { label: 'Навыки', value: dash(skillNames(card?.skills)) },
    { label: 'Описание', value: dash(card?.bio) },
  ];
}

async function loadSchoolNames(education) {
  const ids = [...new Set((education ?? []).map((item) => item?.educationId).filter((id) => id != null))];
  const entries = await Promise.all(ids.map(async (schoolId) => {
    try {
      const { data } = await getEducation(schoolId);
      return [String(schoolId), data?.institution || ''];
    } catch {
      return [String(schoolId), ''];
    }
  }));
  return new Map(entries);
}

export function PublishedStudentProfile({ studentId, companies }) {
  const [state, setState] = useState({ mode: 'loading' });

  useEffect(() => {
    let cancelled = false;
    setState({ mode: 'loading' });
    (async () => {
      try {
        const { data } = await getPublishedSnapshot(studentId);
        const schools = await loadSchoolNames(data?.education);
        if (!cancelled) setState({ mode: 'ready', snapshot: data, schools });
      } catch (error) {
        if (cancelled) return;
        if (error.status === 404) {
          setState({ mode: 'missing' });
          return;
        }
        setState({ mode: 'error', text: error.message });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [studentId]);

  if (state.mode === 'loading') {
    return (
      <div className="panel">
        <h2 className="panel__title">Прошлая анкета</h2>
        <LoadingBlock text="Загрузка прошлой анкеты…" />
      </div>
    );
  }

  if (state.mode === 'missing') {
    return (
      <div className="panel">
        <h2 className="panel__title">Прошлая анкета</h2>
        <p className="page__lead" style={{ margin: 0 }}>Прошлой одобренной анкеты ещё нет.</p>
      </div>
    );
  }

  if (state.mode === 'error') {
    return (
      <div className="panel">
        <h2 className="panel__title">Прошлая анкета</h2>
        <div className="alert alert--error">{state.text}</div>
      </div>
    );
  }

  const card = state.snapshot?.card ?? {};
  const experience = state.snapshot?.experience ?? [];
  const education = state.snapshot?.education ?? [];
  const portfolio = state.snapshot?.portfolio ?? [];

  return (
    <div className="panel">
      <h2 className="panel__title">Прошлая анкета</h2>
      <p className="page__lead" style={{ marginTop: 0 }}>
        Последняя одобренная версия. Сейчас студент правит черновик ниже.
      </p>
      <div className="profile-edit-layout">
        <div className="profile-edit-layout__photo">
          <div className="student-photo-block">
            <p className="student-photo-block__title">Фото</p>
            <div className="student-photo-block__preview">
              {card.imagePath ? (
                <ApiPhoto imagePath={card.imagePath} className="student-photo-block__img" alt="" />
              ) : (
                <div className="student-photo-block__placeholder">
                  <span className="student-photo-block__placeholder-text">Нет фото</span>
                </div>
              )}
            </div>
          </div>
        </div>
        <div className="profile-edit-layout__form">
          <DetailGrid items={cardItems(card)} />
        </div>
      </div>

      <h3 className="panel__title panel__title--small" style={{ marginTop: '1.25rem' }}>Опыт</h3>
      {experience.length ? (
        <div className="published-records">
          {experience.map((item) => {
            const inner = nested(item, 'experience');
            const company = companyTitle(item?.companyId, companies);
            return (
              <article className="published-record" key={inner.id ?? `${inner.position}-${item.companyId}`}>
                <p className="published-record__title">
                  {[inner.position, company].filter(Boolean).join(', ') || 'Опыт'}
                </p>
                <DetailGrid
                  items={[
                    { label: 'Должность', value: dash(inner.position) },
                    { label: 'Компания', value: dash(company) },
                    { label: 'Тип', value: labelOf(EXPERIENCE_TYPE_LABELS, inner.experienceType) },
                    { label: 'Начало', value: dash(inner.startDate) },
                    { label: 'Конец', value: dash(inner.endDate) },
                    { label: 'Описание', value: dash(inner.additionalInfo) },
                  ]}
                />
              </article>
            );
          })}
        </div>
      ) : (
        <p className="page__lead" style={{ margin: 0 }}>Записей нет.</p>
      )}

      <h3 className="panel__title panel__title--small" style={{ marginTop: '1.25rem' }}>Учёба</h3>
      {education.length ? (
        <div className="published-records">
          {education.map((item) => {
            const inner = nested(item, 'institution');
            const school = state.schools?.get(String(item.educationId)) || '';
            return (
              <article className="published-record" key={inner.id ?? `${item.educationId}-${inner.startYear}`}>
                <p className="published-record__title">
                  {[school, inner.startYear && inner.endYear ? `${inner.startYear}–${inner.endYear}` : '']
                    .filter(Boolean)
                    .join(', ') || 'Учёба'}
                </p>
                <DetailGrid
                  items={[
                    { label: 'Заведение', value: dash(school) },
                    { label: 'Тип', value: labelOf(EDUCATION_TYPE_LABELS, inner.educationType) },
                    { label: 'Начало', value: dash(inner.startYear) },
                    { label: 'Конец', value: dash(inner.endYear) },
                    { label: 'Направление', value: dash(inner.direction) },
                    { label: 'Уровень', value: dash(inner.educationLevel) },
                  ]}
                />
              </article>
            );
          })}
        </div>
      ) : (
        <p className="page__lead" style={{ margin: 0 }}>Записей нет.</p>
      )}

      <h3 className="panel__title panel__title--small" style={{ marginTop: '1.25rem' }}>Портфолио</h3>
      {portfolio.length ? (
        <div className="published-records">
          {portfolio.map((item) => (
            <article className="published-record" key={item.id ?? item.name}>
              <p className="published-record__title">{item.name || 'Портфолио'}</p>
              <DetailGrid
                items={[
                  { label: 'Название', value: dash(item.name) },
                  {
                    label: 'Ссылка',
                    value: item.link ? (
                      <a href={item.link} target="_blank" rel="noreferrer">{item.link}</a>
                    ) : '—',
                  },
                  { label: 'Описание', value: dash(item.additionalInfo) },
                ]}
              />
            </article>
          ))}
        </div>
      ) : (
        <p className="page__lead" style={{ margin: 0 }}>Записей нет.</p>
      )}
    </div>
  );
}
