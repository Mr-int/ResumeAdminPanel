import { useCallback, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import * as recruitersApi from '../api/recruiters.js';
import * as accountApi from '../api/accountApprovals.js';
import { useEffectWithAbort } from '../hooks/useEffectWithAbort.js';
import { resetRecruiterDirectory } from '../lib/recruiterDirectory.js';
import { emptyEmployerForm, formFromRecruiter, patchFromEmployerForm } from '../lib/employerPatch.js';
import { compressImageForUpload } from '../utils/compressImage.js';
import { isValidUuid } from '../utils/studentId.js';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { DetailGrid } from '../components/ui/DetailGrid.jsx';
import { LoadingBlock } from '../components/ui/LoadingBlock.jsx';
import { FlashMessages } from '../components/ui/FlashMessages.jsx';
import { ApiPhoto } from '../components/ui/ApiPhoto.jsx';
import { StatusBadge } from '../components/ui/StatusBadge.jsx';
import { ACCOUNT_STATUS_LABELS, COOPERATION_FORMAT_LABELS, labelOf } from '../lib/labels.js';
import { accountStatusVariant } from '../lib/studentAccount.js';

const ACCOUNT_PAGE_SIZE = 100;

function dash(value) {
  if (value == null || value === '') return '—';
  return value;
}

function readyLabel(value) {
  if (value === true) return 'Да';
  if (value === false) return 'Нет';
  return '—';
}

function formatDate(value) {
  if (!value) return '—';
  return String(value).replace('T', ' ').slice(0, 16);
}

async function findRecruiterAccount(recruiterId) {
  let page = 0;
  for (;;) {
    const { data } = await accountApi.listRecruiterAccounts({ page, size: ACCOUNT_PAGE_SIZE });
    const rows = data?.data ?? [];
    const found = rows.find((row) => String(row.recruiterId) === String(recruiterId));
    if (found) return found;
    const totalPages = data?.totalPages ?? 1;
    if (page + 1 >= totalPages || rows.length === 0) return null;
    page += 1;
    if (page > 500) return null;
  }
}

export function EmployerDetail() {
  const { id } = useParams();
  const [recruiter, setRecruiter] = useState(null);
  const [account, setAccount] = useState(null);
  const [form, setForm] = useState(emptyEmployerForm);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [msg, setMsg] = useState(null);
  const [saving, setSaving] = useState(false);
  const [photoFile, setPhotoFile] = useState(null);
  const [photoUploading, setPhotoUploading] = useState(false);
  const [mediaMsg, setMediaMsg] = useState(null);

  const load = useCallback(
    async (isActive = () => true, { silent = false } = {}) => {
      if (!isValidUuid(id)) {
        if (isActive()) {
          setError('Некорректный ID работодателя');
          setRecruiter(null);
          setAccount(null);
          setLoading(false);
        }
        return;
      }

      if (isActive() && !silent) {
        setLoading(true);
        setError(null);
      }

      try {
        const [{ data: card }, accountRow] = await Promise.all([
          recruitersApi.getRecruiter(id),
          findRecruiterAccount(id).catch(() => null),
        ]);
        if (!isActive()) return;
        setRecruiter(card);
        setAccount(accountRow);
        setForm(formFromRecruiter(card));
      } catch (e) {
        if (!isActive()) return;
        setError(e.message);
        setRecruiter(null);
        setAccount(null);
      } finally {
        if (isActive()) setLoading(false);
      }
    },
    [id]
  );

  useEffectWithAbort((_signal, isActive) => load(isActive), [load]);

  async function handleSave(e) {
    e.preventDefault();
    if (!recruiter) return;
    const payload = patchFromEmployerForm(form, recruiter);
    if (Object.keys(payload).length === 0) {
      setMsg({ type: 'ok', text: 'Изменений нет' });
      return;
    }
    setSaving(true);
    setMsg(null);
    try {
      const { data } = await recruitersApi.patchRecruiter(id, payload);
      resetRecruiterDirectory();
      setRecruiter(data);
      setForm(formFromRecruiter(data));
      setMsg({ type: 'ok', text: 'Карточка сохранена' });
    } catch (err) {
      setMsg({ type: 'err', text: err.message });
    } finally {
      setSaving(false);
    }
  }

  async function handlePhotoUpload(e) {
    e.preventDefault();
    if (!photoFile) {
      setMediaMsg({ type: 'err', text: 'Выберите файл фото' });
      return;
    }
    setMediaMsg(null);
    setPhotoUploading(true);
    try {
      let fileToSend = photoFile;
      if (photoFile.type.startsWith('image/')) {
        try {
          fileToSend = await compressImageForUpload(photoFile);
        } catch {
          fileToSend = photoFile;
        }
      }
      await recruitersApi.uploadRecruiterPhoto(id, fileToSend);
      setPhotoFile(null);
      resetRecruiterDirectory();
      setMediaMsg({ type: 'ok', text: 'Фото обновлено' });
      await load(() => true, { silent: true });
    } catch (err) {
      setMediaMsg({ type: 'err', text: err.message });
    } finally {
      setPhotoUploading(false);
    }
  }

  async function handlePhotoDelete() {
    if (!recruiter?.imagePath || photoUploading) return;
    if (!window.confirm('Удалить фото?')) return;
    setMediaMsg(null);
    setPhotoUploading(true);
    try {
      await recruitersApi.deleteRecruiterPhoto(id);
      setPhotoFile(null);
      resetRecruiterDirectory();
      setMediaMsg({ type: 'ok', text: 'Фото удалено' });
      await load(() => true, { silent: true });
    } catch (err) {
      setMediaMsg({ type: 'err', text: err.message });
    } finally {
      setPhotoUploading(false);
    }
  }

  if (loading) {
    return (
      <div className="page">
        <LoadingBlock text="Загрузка работодателя…" />
      </div>
    );
  }

  if (!recruiter) {
    return (
      <div className="page">
        <div className="alert alert--error">{error ?? 'Работодатель не найден'}</div>
        <Link to="/employers" className="btn btn--ghost">
          ← К списку
        </Link>
      </div>
    );
  }

  const title =
    recruiter.companyName ||
    [recruiter.lastName, recruiter.firstName, recruiter.middleName].filter(Boolean).join(' ') ||
    'Работодатель';

  return (
    <div className="page">
      <p style={{ margin: '0 0 1rem' }}>
        <Link to="/employers" className="btn btn--ghost" style={{ textDecoration: 'none' }}>
          ← Работодатели
        </Link>
      </p>
      <PageHeader title={title} lead="Карточка работодателя: все поля и дополнение профиля." />

      <FlashMessages
        success={msg?.type === 'ok' ? msg.text : null}
        error={msg?.type === 'err' ? msg.text : error}
      />

      <div className="panel">
        <h2 className="panel__title">Аккаунт</h2>
        {account ? (
          <p style={{ margin: '0 0 0.75rem' }}>
            <StatusBadge variant={accountStatusVariant(account.accountStatus)}>
              {labelOf(ACCOUNT_STATUS_LABELS, account.accountStatus)}
            </StatusBadge>
          </p>
        ) : (
          <p className="page__lead" style={{ marginTop: 0 }}>
            Аккаунт в списке модерации не найден. Поля карточки ниже доступны.
          </p>
        )}
        <DetailGrid
          items={[
            { label: 'ID карточки', value: dash(recruiter.id) },
            { label: 'ID аккаунта', value: dash(account?.id) },
            { label: 'Логин', value: dash(recruiter.username || account?.username) },
            { label: 'Статус', value: labelOf(ACCOUNT_STATUS_LABELS, account?.accountStatus) },
            {
              label: 'Почта подтверждена',
              value: account ? (account.emailVerified ? 'Да' : 'Нет') : '—',
            },
            { label: 'Дата', value: formatDate(account?.createdAt) },
            { label: 'Telegram user id', value: dash(recruiter.telegramUserId) },
          ]}
        />
      </div>

      <div className="panel">
        <h2 className="panel__title">Профиль</h2>
        <div className="profile-edit-layout">
          <div className="profile-edit-layout__photo">
            <FlashMessages
              success={mediaMsg?.type === 'ok' ? mediaMsg.text : null}
              error={mediaMsg?.type === 'err' ? mediaMsg.text : null}
            />
            <div className="student-photo-block">
              <h3 className="student-photo-block__title">Фото</h3>
              <div className="student-photo-block__preview">
                {recruiter.imagePath ? (
                  <ApiPhoto imagePath={recruiter.imagePath} className="student-photo-block__img" alt="" />
                ) : (
                  <div className="student-photo-block__placeholder" aria-hidden>
                    <span className="student-photo-block__placeholder-text">Нет фото</span>
                  </div>
                )}
              </div>
              <form className="student-photo-block__upload" onSubmit={handlePhotoUpload}>
                <div className="field">
                  <label htmlFor="employer-photo-file">Файл изображения</label>
                  <input
                    id="employer-photo-file"
                    type="file"
                    accept="image/*"
                    onChange={(e) => setPhotoFile(e.target.files?.[0] ?? null)}
                  />
                </div>
                <button type="submit" className="btn btn--primary" disabled={photoUploading}>
                  {photoUploading ? 'Загрузка…' : 'Загрузить / сменить фото'}
                </button>
                {recruiter.imagePath ? (
                  <button
                    type="button"
                    className="btn btn--danger"
                    disabled={photoUploading}
                    onClick={handlePhotoDelete}
                  >
                    Удалить фото
                  </button>
                ) : null}
              </form>
              <p className="student-photo-block__hint">Выберите файл и нажмите «Загрузить / сменить фото».</p>
            </div>
          </div>

          <div className="profile-edit-layout__form">
            <DetailGrid
              items={[
                { label: 'Компания', value: dash(recruiter.companyName) },
                { label: 'Город', value: dash(recruiter.city) },
                { label: 'Фамилия', value: dash(recruiter.lastName) },
                { label: 'Имя', value: dash(recruiter.firstName) },
                { label: 'Отчество', value: dash(recruiter.middleName) },
                { label: 'Почта', value: dash(recruiter.email) },
                { label: 'Телефон', value: dash(recruiter.phoneNumber) },
                { label: 'Telegram', value: dash(recruiter.telegramUsername) },
                {
                  label: 'Формат сотрудничества',
                  value: labelOf(COOPERATION_FORMAT_LABELS, recruiter.cooperationFormat),
                },
                { label: 'Готовы подать запрос', value: readyLabel(recruiter.readyToRequestStudents) },
              ]}
            />

            <form onSubmit={handleSave} style={{ marginTop: '1.25rem' }}>
              <div className="form-row">
                <div className="field">
                  <label htmlFor="employer-company">Компания</label>
                  <input
                    id="employer-company"
                    value={form.companyName}
                    onChange={(e) => setForm((p) => ({ ...p, companyName: e.target.value }))}
                  />
                </div>
                <div className="field">
                  <label htmlFor="employer-city">Город</label>
                  <input
                    id="employer-city"
                    value={form.city}
                    onChange={(e) => setForm((p) => ({ ...p, city: e.target.value }))}
                  />
                </div>
              </div>
              <div className="form-row">
                <div className="field">
                  <label htmlFor="employer-last-name">Фамилия</label>
                  <input
                    id="employer-last-name"
                    value={form.lastName}
                    onChange={(e) => setForm((p) => ({ ...p, lastName: e.target.value }))}
                  />
                </div>
                <div className="field">
                  <label htmlFor="employer-first-name">Имя</label>
                  <input
                    id="employer-first-name"
                    value={form.firstName}
                    onChange={(e) => setForm((p) => ({ ...p, firstName: e.target.value }))}
                  />
                </div>
                <div className="field">
                  <label htmlFor="employer-middle-name">Отчество</label>
                  <input
                    id="employer-middle-name"
                    value={form.middleName}
                    onChange={(e) => setForm((p) => ({ ...p, middleName: e.target.value }))}
                  />
                </div>
              </div>
              <div className="form-row">
                <div className="field">
                  <label htmlFor="employer-email">Почта</label>
                  <input
                    id="employer-email"
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                  />
                </div>
                <div className="field">
                  <label htmlFor="employer-phone">Телефон</label>
                  <input
                    id="employer-phone"
                    value={form.phoneNumber}
                    onChange={(e) => setForm((p) => ({ ...p, phoneNumber: e.target.value }))}
                  />
                </div>
                <div className="field">
                  <label htmlFor="employer-telegram">Telegram</label>
                  <input
                    id="employer-telegram"
                    value={form.telegramUsername}
                    onChange={(e) => setForm((p) => ({ ...p, telegramUsername: e.target.value }))}
                  />
                </div>
              </div>
              <div className="form-row">
                <div className="field">
                  <label htmlFor="employer-format">Формат сотрудничества</label>
                  <select
                    id="employer-format"
                    value={form.cooperationFormat}
                    onChange={(e) => setForm((p) => ({ ...p, cooperationFormat: e.target.value }))}
                  >
                    <option value="">Не указано</option>
                    {Object.entries(COOPERATION_FORMAT_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="employer-ready">Готовы подать запрос</label>
                  <select
                    id="employer-ready"
                    value={form.readyToRequestStudents}
                    onChange={(e) => setForm((p) => ({ ...p, readyToRequestStudents: e.target.value }))}
                  >
                    <option value="">Не указано</option>
                    <option value="yes">Да</option>
                    <option value="no">Нет</option>
                  </select>
                </div>
              </div>
              <p className="page__lead">Пустое поле не отправляется: уже записанное значение PATCH не очищает.</p>
              <button type="submit" className="btn btn--primary" disabled={saving}>
                {saving ? 'Сохранение…' : 'Сохранить'}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
