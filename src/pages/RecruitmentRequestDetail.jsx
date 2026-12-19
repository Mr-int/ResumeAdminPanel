import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import * as recruitmentApi from '../api/recruitmentRequests.js';
import { getRecruiter } from '../api/recruiters.js';
import { getStudent } from '../api/students.js';
import { listAllCities } from '../api/cities.js';
import { getSkillsOptions, getSpecialityOptions } from '../lib/referenceCache.js';
import { formFromRequest, payloadFromForm } from '../lib/recruitmentRequestForm.js';
import { externalHref, mailHref, telHref, telegramHref } from '../lib/contactLinks.js';
import { contactFieldsFromStudentDto } from '../utils/studentContact.js';
import {
  COOPERATION_FORMAT_LABELS,
  RECRUITMENT_ENGAGEMENT_LABELS,
  RECRUITMENT_PAPERWORK_LABELS,
  RECRUITMENT_PAY_PERIOD_LABELS,
  RECRUITMENT_REQUEST_STATUS_LABELS,
  RECRUITMENT_RESPONSE_STATUS_LABELS,
  RECRUITMENT_SALARY_TAX_LABELS,
  RECRUITMENT_WEEKLY_LOAD_LABELS,
  labelOf,
} from '../lib/labels.js';
import { isValidUuid } from '../utils/studentId.js';
import { fromApiDateTime } from '../utils/dateTimeApi.js';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { DetailGrid } from '../components/ui/DetailGrid.jsx';
import { LoadingBlock } from '../components/ui/LoadingBlock.jsx';
import { FlashMessages } from '../components/ui/FlashMessages.jsx';
import {
  StatusBadge,
  recruitmentRequestStatusVariant,
  recruitmentResponseStatusVariant,
} from '../components/ui/StatusBadge.jsx';
import { RecruitmentRequestForm } from '../components/RecruitmentRequestForm.jsx';

function readyLabel(value) {
  if (value === true) return 'Да';
  if (value === false) return 'Нет';
  return 'Не указано';
}

function namesOf(ids, options) {
  const byId = new Map((options ?? []).map((item) => [Number(item.id), item.name]));
  const names = (ids ?? []).map((id) => byId.get(Number(id)) || String(id));
  return names.length ? names.join(', ') : '—';
}

function textValue(value) {
  return <span style={{ whiteSpace: 'pre-wrap' }}>{value || '—'}</span>;
}

function windowLabel(from, to) {
  const start = fromApiDateTime(from) || 'без ограничения';
  const end = fromApiDateTime(to) || 'без ограничения';
  return `${start} — ${end}`;
}

function dash(value) {
  if (value == null || value === '') return '—';
  return value;
}

function ContactLink({ href, children, external }) {
  if (!href || children == null || children === '') return '—';
  return (
    <a href={href} target={external ? '_blank' : undefined} rel={external ? 'noreferrer' : undefined}>
      {children}
    </a>
  );
}

function phoneValue(phone) {
  return <ContactLink href={telHref(phone)}>{phone}</ContactLink>;
}

function emailValue(email) {
  return <ContactLink href={mailHref(email)}>{email}</ContactLink>;
}

function telegramValue(username) {
  const raw = String(username ?? '')
    .trim()
    .replace(/^@/, '');
  if (!raw) return '—';
  return (
    <ContactLink href={telegramHref(raw)} external>
      @{raw}
    </ContactLink>
  );
}

function hhValue(url) {
  const raw = String(url ?? '').trim();
  if (!raw) return '—';
  return (
    <ContactLink href={externalHref(raw)} external>
      {raw}
    </ContactLink>
  );
}

function salaryLabel(request) {
  if (request?.paid !== true) return 'Нет';
  if (request.salary == null || request.salary === '') return 'Да';
  return `Да, ${request.salary} ₽`;
}

function requestFieldItems(request, specialities, cities, skills) {
  return [
    { label: 'Компания', value: dash(request.companyName) },
    { label: 'Задачи', value: textValue(request.tasks) },
    { label: 'Требования', value: textValue(request.qualificationRequirements) },
    { label: 'Условия', value: textValue(request.workConditions) },
    { label: 'Студентов', value: dash(request.studentCount) },
    { label: 'Формат сотрудничества', value: labelOf(COOPERATION_FORMAT_LABELS, request.cooperationFormat) },
    { label: 'Готовы запросить студентов', value: readyLabel(request.readyToRequestStudents) },
    { label: 'Специальности', value: namesOf(request.specialityIds, specialities) },
    {
      label: 'Города',
      value: request.cityDoesNotMatter ? 'Город не важен' : namesOf(request.cityIds, cities),
    },
    { label: 'Навыки', value: namesOf(request.skillIds, skills) },
    { label: 'Оплата', value: salaryLabel(request) },
    { label: 'Период оплаты', value: labelOf(RECRUITMENT_PAY_PERIOD_LABELS, request.payPeriod) },
    { label: 'Налог', value: labelOf(RECRUITMENT_SALARY_TAX_LABELS, request.salaryTax) },
    { label: 'Оформление', value: labelOf(RECRUITMENT_PAPERWORK_LABELS, request.paperwork) },
    { label: 'Занятость', value: labelOf(RECRUITMENT_ENGAGEMENT_LABELS, request.engagement) },
    { label: 'Нагрузка в неделю', value: labelOf(RECRUITMENT_WEEKLY_LOAD_LABELS, request.weeklyLoad) },
    { label: 'Сроки', value: textValue(request.scheduleNote) },
    { label: 'Прочее', value: textValue(request.extraInfo) },
    { label: 'Публикация', value: windowLabel(request.publishedFrom, request.publishedTo) },
  ];
}

async function loadStudentCards(responses) {
  const ids = [...new Set((responses ?? []).map((row) => row.studentId).filter(Boolean))];
  const entries = await Promise.all(
    ids.map(async (studentId) => {
      try {
        const { data } = await getStudent(studentId);
        return [String(studentId), data];
      } catch {
        return [String(studentId), null];
      }
    })
  );
  return Object.fromEntries(entries);
}

export function RecruitmentRequestDetail() {
  const { id } = useParams();
  const [request, setRequest] = useState(null);
  const [form, setForm] = useState(null);
  const [responses, setResponses] = useState([]);
  const [studentsById, setStudentsById] = useState({});
  const [employer, setEmployer] = useState(null);
  const [specialities, setSpecialities] = useState([]);
  const [cities, setCities] = useState([]);
  const [skills, setSkills] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [msg, setMsg] = useState(null);
  const [saving, setSaving] = useState(false);
  const [actionId, setActionId] = useState(null);

  const load = useCallback(async () => {
    if (!isValidUuid(id)) {
      setError('Некорректный ID заявки');
      setRequest(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [{ data: row }, { data: responseRows }, specialityOptions, cityOptions, skillOptions] =
        await Promise.all([
          recruitmentApi.getRecruitmentRequest(id),
          recruitmentApi.listRecruitmentResponses(id),
          getSpecialityOptions(),
          listAllCities(),
          getSkillsOptions(),
        ]);
      const nextResponses = Array.isArray(responseRows) ? responseRows : [];
      let nextEmployer = null;
      if (row?.recruiterId) {
        try {
          const { data } = await getRecruiter(row.recruiterId);
          nextEmployer = data;
        } catch {
          nextEmployer = null;
        }
      }
      const nextStudents = await loadStudentCards(nextResponses);
      setRequest(row);
      setForm(formFromRequest(row));
      setResponses(nextResponses);
      setEmployer(nextEmployer);
      setStudentsById(nextStudents);
      setSpecialities(specialityOptions ?? []);
      setCities(cityOptions ?? []);
      setSkills(skillOptions ?? []);
    } catch (e) {
      setError(e.message);
      setRequest(null);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleSave(e) {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    setMsg(null);
    try {
      const { data } = await recruitmentApi.updateRecruitmentRequest(id, payloadFromForm(form, request));
      setRequest(data);
      setForm(formFromRequest(data));
      setMsg({ type: 'ok', text: 'Заявка сохранена' });
    } catch (err) {
      setMsg({ type: 'err', text: err.message });
    } finally {
      setSaving(false);
    }
  }

  async function handleClose() {
    if (!window.confirm('Закрыть заявку? Новые отклики больше не принимаются.')) return;
    setMsg(null);
    setSaving(true);
    try {
      await recruitmentApi.closeRecruitmentRequest(id);
      setMsg({ type: 'ok', text: 'Заявка закрыта' });
      await load();
    } catch (err) {
      setMsg({ type: 'err', text: err.message });
    } finally {
      setSaving(false);
    }
  }

  async function handleArchive() {
    if (!window.confirm('Отправить заявку в архив? После этого её нельзя править.')) return;
    setMsg(null);
    setSaving(true);
    try {
      await recruitmentApi.archiveRecruitmentRequest(id);
      setMsg({ type: 'ok', text: 'Заявка в архиве' });
      await load();
    } catch (err) {
      setMsg({ type: 'err', text: err.message });
    } finally {
      setSaving(false);
    }
  }

  async function handleDecision(responseId, accept) {
    setActionId(responseId);
    setMsg(null);
    try {
      const { data } = accept
        ? await recruitmentApi.acceptRecruitmentResponse(id, responseId)
        : await recruitmentApi.rejectRecruitmentResponse(id, responseId);
      setResponses((rows) => rows.map((row) => (row.id === data.id ? data : row)));
      setMsg({ type: 'ok', text: accept ? 'Отклик принят' : 'Отклик отклонён' });
    } catch (err) {
      setMsg({ type: 'err', text: err.message });
    } finally {
      setActionId(null);
    }
  }

  if (loading) {
    return (
      <div className="page">
        <LoadingBlock text="Загрузка заявки…" />
      </div>
    );
  }

  if (!request || !form) {
    return (
      <div className="page">
        <div className="alert alert--error">{error ?? 'Заявка не найдена'}</div>
        <Link to="/recruitment-requests" className="btn btn--ghost">
          ← К списку
        </Link>
      </div>
    );
  }

  const archived = request.status === 'ARCHIVED';
  const accepted = responses.filter((row) => row.status === 'ACCEPTED').length;
  const companyHint = request.recruiterId
    ? 'В списке имя компании берётся из карточки работодателя. Название всё равно нужно указать при сохранении.'
    : null;
  const employerName = employer
    ? [employer.lastName, employer.firstName, employer.middleName].filter(Boolean).join(' ')
    : '';

  return (
    <div className="page">
      <p style={{ margin: '0 0 1rem' }}>
        <Link to="/recruitment-requests" className="btn btn--ghost" style={{ textDecoration: 'none' }}>
          ← Заявки
        </Link>
      </p>
      <PageHeader
        title={request.companyName || 'Заявка'}
        lead={request.recruiterId == null ? 'Своя заявка администратора' : 'Заявка работодателя'}
      />

      <FlashMessages
        success={msg?.type === 'ok' ? msg.text : null}
        error={msg?.type === 'err' ? msg.text : error}
      />

      <div className="panel">
        <div className="projects-admin__panel-head">
          <h2 className="panel__title">
            <StatusBadge variant={recruitmentRequestStatusVariant(request.status)}>
              {labelOf(RECRUITMENT_REQUEST_STATUS_LABELS, request.status)}
            </StatusBadge>
          </h2>
          <div className="table-actions">
            {request.status === 'OPEN' ? (
              <button type="button" className="btn btn--ghost" disabled={saving} onClick={handleClose}>
                Закрыть
              </button>
            ) : null}
            {request.status === 'OPEN' || request.status === 'CLOSED' ? (
              <button type="button" className="btn btn--danger" disabled={saving} onClick={handleArchive}>
                В архив
              </button>
            ) : null}
          </div>
        </div>
        <p className="page__lead" style={{ marginTop: 0 }}>
          Нужно {request.studentCount}. Принято {accepted}. Окно публикации:{' '}
          {windowLabel(request.publishedFrom, request.publishedTo)}. Формат:{' '}
          {labelOf(COOPERATION_FORMAT_LABELS, request.cooperationFormat, 'не указан')}. Готовы запросить:{' '}
          {readyLabel(request.readyToRequestStudents)}.
        </p>
      </div>

      <div className="panel">
        <h2 className="panel__title">Работодатель</h2>
        {request.recruiterId == null ? (
          <p className="page__lead" style={{ margin: 0 }}>
            Своя заявка администратора. Карточки работодателя нет.
          </p>
        ) : employer ? (
          <>
            <DetailGrid
              items={[
                { label: 'ФИО', value: dash(employerName) },
                { label: 'Компания', value: dash(employer.companyName) },
                { label: 'Город', value: dash(employer.city) },
                { label: 'Телефон', value: phoneValue(employer.phoneNumber) },
                { label: 'Telegram', value: telegramValue(employer.telegramUsername) },
                { label: 'Почта', value: emailValue(employer.email) },
              ]}
            />
            <p style={{ margin: '0.75rem 0 0' }}>
              <Link to={`/employers/${request.recruiterId}`}>Открыть карточку работодателя</Link>
            </p>
          </>
        ) : (
          <p className="page__lead" style={{ margin: 0 }}>
            Карточка работодателя не загрузилась.{' '}
            <Link to={`/employers/${request.recruiterId}`}>Открыть карточку работодателя</Link>
          </p>
        )}
      </div>

      <div className="panel">
        <h2 className="panel__title">Поля заявки</h2>
        <DetailGrid items={requestFieldItems(request, specialities, cities, skills)} />
      </div>

      <div className="panel">
        <h2 className="panel__title">{archived ? 'Заявка' : 'Правка'}</h2>
        {archived ? (
          <p className="page__lead" style={{ margin: 0 }}>
            Архивную заявку нельзя править.
          </p>
        ) : (
          <form onSubmit={handleSave}>
            <RecruitmentRequestForm
              form={form}
              onChange={setForm}
              specialities={specialities}
              cities={cities}
              companyHint={companyHint}
              idPrefix="rr-edit"
              disabled={saving}
            />
            <button type="submit" className="btn btn--primary" disabled={saving} style={{ marginTop: '0.75rem' }}>
              {saving ? 'Сохранение…' : 'Сохранить'}
            </button>
          </form>
        )}
      </div>

      <div className="panel">
        <h2 className="panel__title">Отклики · принято {accepted}</h2>
        {responses.length === 0 ? (
          <p className="page__lead" style={{ margin: 0 }}>Откликов нет.</p>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Студент</th>
                  <th>Специальность</th>
                  <th>Телефон</th>
                  <th>Telegram</th>
                  <th>Почта</th>
                  <th>HH</th>
                  <th>Статус</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {responses.map((row) => {
                  const busy = actionId === row.id;
                  const student = row.studentId ? studentsById[String(row.studentId)] : null;
                  const contacts = contactFieldsFromStudentDto(student);
                  const name =
                    [student?.lastName, student?.firstName, student?.middleName].filter(Boolean).join(' ') ||
                    `${row.firstName ?? ''} ${row.lastName ?? ''}`.trim() ||
                    'Студент';
                  return (
                    <tr key={row.id}>
                      <td>
                        {row.studentId ? (
                          <Link to={`/students/${row.studentId}`}>{name}</Link>
                        ) : (
                          name
                        )}
                      </td>
                      <td>{student?.speciality || row.speciality || '—'}</td>
                      <td>{phoneValue(contacts.phoneNumber)}</td>
                      <td>{telegramValue(contacts.telegramUsername)}</td>
                      <td>{emailValue(contacts.email)}</td>
                      <td>{hhValue(student?.hhLink)}</td>
                      <td>
                        <StatusBadge variant={recruitmentResponseStatusVariant(row.status)}>
                          {labelOf(RECRUITMENT_RESPONSE_STATUS_LABELS, row.status)}
                        </StatusBadge>
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <button
                          type="button"
                          className="btn btn--primary btn--small"
                          disabled={busy || row.status === 'ACCEPTED'}
                          onClick={() => handleDecision(row.id, true)}
                        >
                          Принять
                        </button>
                        <button
                          type="button"
                          className="btn btn--danger btn--small"
                          style={{ marginLeft: '0.4rem' }}
                          disabled={busy || row.status === 'REJECTED'}
                          onClick={() => handleDecision(row.id, false)}
                        >
                          Отказать
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
