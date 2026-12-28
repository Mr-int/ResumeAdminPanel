import { useEffect, useMemo, useState } from 'react';
import { DateTimeField } from '../components/ui/DateTimeField.jsx';
import { LoadingBlock } from '../components/ui/LoadingBlock.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { AnalyticsEventList } from '../components/AnalyticsEventList.jsx';
import * as analyticsApi from '../api/analytics.js';
import { listRecruiterAccounts, listStudentAccounts } from '../api/accountApprovals.js';
import { isValidUuid } from '../utils/studentId.js';
import {
  EVENT_FILTERS,
  defaultAnalyticsPeriod,
  eventTypeLabel,
  toApiDateTime,
} from '../lib/analyticsEvents.js';

function periodBody(period) {
  const from = toApiDateTime(period.from);
  const to = toApiDateTime(period.to);
  if (!from || !to || from >= to) return null;
  return { from, to };
}

function optionalUuid(value, label) {
  const raw = String(value ?? '').trim();
  if (!raw) return undefined;
  if (!isValidUuid(raw)) {
    throw new Error(`Некорректный ${label}`);
  }
  return raw;
}

function personName(row) {
  const fio = [row.lastName, row.firstName, row.middleName].filter(Boolean).join(' ');
  return fio || row.name || row.username || 'Без имени';
}

function personLabel(row, roleLabel) {
  const name = personName(row);
  const login = row.username ? ` · ${row.username}` : '';
  return `${name}${login} · ${roleLabel}`;
}

function personSearch(row) {
  return [row.lastName, row.firstName, row.middleName, row.name, row.username, row.email, row.companyName]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

async function loadPagedAccounts(fetchPage) {
  const rows = [];
  let page = 0;
  for (;;) {
    const { data } = await fetchPage(page, 100);
    const chunk = data?.data ?? [];
    rows.push(...chunk);
    const totalPages = data?.totalPages ?? 1;
    if (page + 1 >= totalPages || !chunk.length) break;
    page += 1;
    if (page > 500) break;
  }
  return rows;
}

async function loadPeople() {
  const [students, recruiters] = await Promise.all([
    loadPagedAccounts((page, size) => listStudentAccounts(page, size)),
    loadPagedAccounts((page, size) => listRecruiterAccounts({ page, size })),
  ]);
  const people = [];
  for (const row of students) {
    if (row?.id == null) continue;
    people.push({
      userId: String(row.id),
      label: personLabel(row, 'студент'),
      search: personSearch(row),
    });
  }
  for (const row of recruiters) {
    if (row?.id == null) continue;
    people.push({
      userId: String(row.id),
      label: personLabel(row, 'работодатель'),
      search: personSearch(row),
    });
  }
  people.sort((a, b) => a.label.localeCompare(b.label, 'ru'));
  return people;
}

export function Analytics() {
  const [period, setPeriod] = useState(defaultAnalyticsPeriod);
  const [eventType, setEventType] = useState('');
  const [userId, setUserId] = useState('');
  const [userQuery, setUserQuery] = useState('');
  const [sessionId, setSessionId] = useState('');
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [population, setPopulation] = useState(null);
  const [funnel, setFunnel] = useState([]);
  const [paths, setPaths] = useState([]);
  const [eventsPage, setEventsPage] = useState(null);
  const [people, setPeople] = useState([]);

  const peopleById = useMemo(() => {
    const map = new Map();
    for (const person of people) map.set(person.userId, person);
    return map;
  }, [people]);

  const visiblePeople = useMemo(() => {
    const query = userQuery.trim().toLowerCase();
    return people.filter((person) => (
      !query || person.search.includes(query) || person.userId === userId
    ));
  }, [people, userQuery, userId]);

  function resolveUserId(nextUserId = userId, nextQuery = userQuery) {
    const selected = String(nextUserId ?? '').trim();
    if (selected) return selected;
    const query = String(nextQuery ?? '').trim().toLowerCase();
    if (!query) return '';
    const matches = people.filter((person) => person.search.includes(query));
    if (matches.length === 1) return matches[0].userId;
    if (!matches.length) throw new Error('Пользователь не найден');
    throw new Error('Уточните пользователя: найдено несколько');
  }

  async function load(nextPage = 0, nextType = eventType, nextUserId = userId, nextSessionId = sessionId, nextQuery = userQuery) {
    const windowRange = periodBody(period);
    if (!windowRange) {
      setError('Конец периода должен быть позже начала.');
      return;
    }
    let filterUserId;
    let filterSessionId;
    try {
      filterUserId = resolveUserId(nextUserId, nextQuery) || undefined;
      filterSessionId = optionalUuid(nextSessionId, 'ID сессии');
    } catch (e) {
      setError(e.message);
      return;
    }
    if (filterUserId && filterUserId !== userId) {
      setUserId(filterUserId);
      const person = peopleById.get(filterUserId);
      if (person) setUserQuery(person.label);
    }
    setLoading(true);
    setError(null);
    try {
      const [populationRes, funnelRes, summaryRes, eventsRes] = await Promise.all([
        analyticsApi.entityPopulation(windowRange),
        analyticsApi.analyticsFunnel(windowRange),
        analyticsApi.analyticsSummary(windowRange),
        analyticsApi.listEvents({
          ...windowRange,
          eventType: nextType || undefined,
          userId: filterUserId,
          sessionId: filterSessionId,
          page: nextPage,
          size: 20,
        }),
      ]);
      setPopulation(populationRes.data);
      setFunnel(funnelRes.data?.byEventType ?? []);
      setPaths(summaryRes.data?.byPath ?? []);
      setEventsPage(eventsRes.data);
      setPage(nextPage);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load(0, '');
    loadPeople().then(setPeople).catch(() => setPeople([]));
    // Первая загрузка только для периода по умолчанию.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function pickUser(nextUserId) {
    setUserId(nextUserId);
    const person = peopleById.get(nextUserId);
    setUserQuery(person ? person.label : '');
  }

  function filterByUser(nextUserId) {
    pickUser(nextUserId);
    load(0, eventType, nextUserId, sessionId, peopleById.get(nextUserId)?.label ?? '');
  }

  function filterBySession(nextSessionId) {
    setSessionId(nextSessionId);
    load(0, eventType, userId, nextSessionId, userQuery);
  }

  const maxCount = funnel.reduce((max, row) => Math.max(max, row.count || 0), 0);
  const totalPages = eventsPage?.totalPages ?? 0;
  const events = eventsPage?.data ?? [];
  const userNames = useMemo(() => {
    const map = new Map();
    for (const person of people) map.set(person.userId, person.label);
    return map;
  }, [people]);

  return (
    <div className="page">
      <PageHeader
        title="Аналитика"
        lead="Сводка сайта и журнал событий за выбранный период."
      />

      <form
        className="panel"
        onSubmit={(event) => {
          event.preventDefault();
          load(0, eventType, userId, sessionId, userQuery);
        }}
      >
        <div className="form-row">
          <DateTimeField
            id="analytics-from"
            label="С"
            value={period.from}
            onChange={(from) => setPeriod((prev) => ({ ...prev, from }))}
          />
          <DateTimeField
            id="analytics-to"
            label="По"
            value={period.to}
            onChange={(to) => setPeriod((prev) => ({ ...prev, to }))}
          />
          <div className="field">
            <label htmlFor="analytics-type">Тип события</label>
            <select
              id="analytics-type"
              value={eventType}
              onChange={(event) => setEventType(event.target.value)}
            >
              {EVENT_FILTERS.map((item) => (
                <option key={item.id || 'all'} value={item.id}>{item.label}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="analytics-user-find">Пользователь</label>
            <input
              id="analytics-user-find"
              value={userQuery}
              onChange={(event) => {
                setUserQuery(event.target.value);
                if (userId) setUserId('');
              }}
              placeholder="ФИО или логин"
            />
            <select
              id="analytics-user"
              value={userId}
              onChange={(event) => pickUser(event.target.value)}
            >
              <option value="">Все</option>
              {visiblePeople.map((person) => (
                <option key={person.userId} value={person.userId}>{person.label}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="analytics-session">Сессия</label>
            <input
              id="analytics-session"
              value={sessionId}
              onChange={(event) => setSessionId(event.target.value)}
              placeholder="UUID сессии"
            />
          </div>
          <button type="submit" className="btn btn--primary" disabled={loading}>
            Показать
          </button>
        </div>
      </form>

      {error ? <div className="alert alert--error">{error}</div> : null}

      <div className="stats-grid" style={{ marginBottom: '1.25rem' }}>
        <div className="stat-card">
          <p className="stat-card__label">Пользователи</p>
          <p className="stat-card__value">{population?.totalUsers ?? '…'}</p>
        </div>
        <div className="stat-card">
          <p className="stat-card__label">Роль: студенты</p>
          <p className="stat-card__value">{population?.usersStudent ?? '…'}</p>
        </div>
        <div className="stat-card">
          <p className="stat-card__label">Роль: работодатели</p>
          <p className="stat-card__value">{population?.usersRecruiter ?? '…'}</p>
        </div>
        <div className="stat-card">
          <p className="stat-card__label">Роль: админы</p>
          <p className="stat-card__value">{population?.usersAdmin ?? '…'}</p>
        </div>
        <div className="stat-card">
          <p className="stat-card__label">Карточки студентов</p>
          <p className="stat-card__value">{population?.totalStudents ?? '…'}</p>
        </div>
        <div className="stat-card">
          <p className="stat-card__label">Карточки работодателей</p>
          <p className="stat-card__value">{population?.totalRecruiters ?? '…'}</p>
        </div>
        <div className="stat-card">
          <p className="stat-card__label">Новые за период</p>
          <p className="stat-card__value" style={{ fontSize: '1.15rem' }}>
            {population == null
              ? '…'
              : `${population.newStudentsInWindow ?? 0} / ${population.newRecruitersInWindow ?? 0}`}
          </p>
          <p className="stat-card__hint">Студенты и работодатели</p>
        </div>
      </div>

      <div className="analytics-split">
        <section className="panel">
          <h2 className="panel__title">События по типам</h2>
          {funnel.length ? (
            <div className="funnel">
              {funnel.map((row) => {
                const width = maxCount ? Math.max(4, Math.round((row.count / maxCount) * 100)) : 0;
                return (
                  <div className="funnel-row" key={row.eventType}>
                    <span className="funnel-row__label">{eventTypeLabel(row.eventType)}</span>
                    <span className="funnel-row__track">
                      <span className="funnel-row__fill" style={{ width: `${width}%` }} />
                    </span>
                    <span className="funnel-row__count">{row.count}</span>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="page__lead" style={{ margin: 0 }}>За период событий нет.</p>
          )}
        </section>
        <section className="panel">
          <h2 className="panel__title">Пути</h2>
          {paths.length ? (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Путь</th>
                    <th>События</th>
                  </tr>
                </thead>
                <tbody>
                  {paths.map((row) => (
                    <tr key={row.path}>
                      <td>{row.path || '—'}</td>
                      <td>{row.events}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="page__lead" style={{ margin: 0 }}>За период событий нет.</p>
          )}
        </section>
      </div>

      <section className="panel">
        <h2 className="panel__title">Журнал</h2>
        {loading ? <LoadingBlock text="Загрузка журнала…" /> : (
          <AnalyticsEventList
            events={events}
            showStudentLink
            userNames={userNames}
            onFilterUser={filterByUser}
            onFilterSession={filterBySession}
          />
        )}
        <div className="pager">
          <span>
            Стр. {eventsPage ? eventsPage.page + 1 : 1} из {Math.max(totalPages, 1)} · всего{' '}
            {eventsPage?.totalElements ?? 0}
          </span>
          <div className="pager__btns">
            <button
              type="button"
              className="btn btn--ghost"
              disabled={loading || page <= 0}
              onClick={() => load(page - 1, eventType, userId, sessionId, userQuery)}
            >
              Назад
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              disabled={loading || !totalPages || page >= totalPages - 1}
              onClick={() => load(page + 1, eventType, userId, sessionId, userQuery)}
            >
              Вперёд
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
