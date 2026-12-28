import { useCallback, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useEffectWithAbort } from '../hooks/useEffectWithAbort.js';
import * as studentsApi from '../api/students.js';
import * as requestsApi from '../api/requests.js';
import * as portfolioApi from '../api/portfolio.js';
import * as experienceApi from '../api/experience.js';
import * as institutionApi from '../api/institutions.js';
import { getCompaniesOptions, getSkillsOptions, getSpecialityOptions } from '../lib/referenceCache.js';
import { listAllCities } from '../api/cities.js';
import { compressImageForUpload } from '../utils/compressImage.js';
import {
  contactFieldsFromStudentDto,
  contactFieldsToApiPayload,
} from '../utils/studentContact.js';
import {
  buildExperienceCreateBody,
  buildInstitutionCreateBody,
} from '../utils/experienceInstitutionPayload.js';
import { AccountRejectForm } from '../components/AccountRejectForm.jsx';
import { ProfileChecklist, ProfileMeter } from '../components/ProfileReadiness.jsx';
import { deleteStudentWithLinks } from '../lib/deleteStudentWithLinks.js';
import { checksFilled, detailProfileChecks } from '../lib/studentProfileChecks.js';
import { SkillPicker, StudentPhotoBlock } from '../components/SkillPicker.jsx';
import { StudentCreateExtendedBlocks } from '../components/StudentCreateExtendedBlocks.jsx';
import { TextAreaWithToolbar } from '../components/TextAreaWithToolbar.jsx';
import { LoadingBlock } from '../components/ui/LoadingBlock.jsx';
import { DateField } from '../components/ui/DateTimeField.jsx';
import { StatusBadge } from '../components/ui/StatusBadge.jsx';
import { StudentEventFeed } from '../components/StudentEventFeed.jsx';
import { ProfileChanges } from '../components/ProfileChanges.jsx';
import { PublishedStudentProfile } from '../components/PublishedStudentProfile.jsx';
import * as accountApi from '../api/accountApprovals.js';
import { studentResumeUrl } from '../config.js';
import { ACCOUNT_STATUS_LABELS, labelOf } from '../lib/labels.js';
import {
  accountStatusVariant,
  isPendingApproval,
  studentAccountStatus,
  studentEmailVerified,
  studentUserId,
} from '../lib/studentAccount.js';

const EXTENDED_PAGE_SIZE = 50;

const emptyExtDraft = () => ({
  portfolioRows: [],
  experienceRows: [],
  institutionRows: [],
});

export function StudentDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [student, setStudent] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [extendedLoading, setExtendedLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null);
  const [mediaMsg, setMediaMsg] = useState(null);
  const [photoFile, setPhotoFile] = useState(null);
  const [photoUploading, setPhotoUploading] = useState(false);
  const [skillsOptions, setSkillsOptions] = useState([]);
  const [specialityOptions, setSpecialityOptions] = useState([]);
  const [cityOptions, setCityOptions] = useState([]);
  const [companyOptions, setCompanyOptions] = useState([]);
  const [optionsError, setOptionsError] = useState(null);
  const [extendedMsg, setExtendedMsg] = useState(null);
  const [extDraft, setExtDraft] = useState(emptyExtDraft);
  const [extExisting, setExtExisting] = useState({
    portfolios: [],
    experiences: [],
    institutions: [],
  });
  const [committing, setCommitting] = useState({
    portfolio: false,
    experience: false,
    institution: false,
  });
  const [form, setForm] = useState({
    city: '', cityId: '', hhLink: '', birthDate: '', bio: '', course: 'NEW', busyness: 'FREE',
    firstName: '', lastName: '', email: '', phoneNumber: '', telegramUsername: '',
    specialityId: '', skillsIds: [],
  });
  const [pendingByStudentId, setPendingByStudentId] = useState(() => new Map());
  const [approvalMsg, setApprovalMsg] = useState(null);
  const [approvalLoading, setApprovalLoading] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteStatus, setDeleteStatus] = useState(null);

  function readSkillsIdsFromStudentDto(data, skillsList) {
    if (!data || typeof data !== 'object') return [];

    const direct = data.skillsIds ?? data.skillIds ?? data.skills_ids ?? null;
    if (Array.isArray(direct) && direct.length) {
      return direct
        .map((x) => Number(x))
        .filter((x) => Number.isInteger(x) && x > 0);
    }

    const skillsArr = Array.isArray(data.skills) ? data.skills : [];
    const fromIds = skillsArr
      .map((s) => (s && typeof s === 'object' ? s.id : null))
      .map((x) => Number(x))
      .filter((x) => Number.isInteger(x) && x > 0);
    if (fromIds.length) return fromIds;

    // fallback: сопоставление по имени (если skills = ["React", ...] или [{name:"React"}])
    const names = skillsArr
      .map((s) => {
        if (typeof s === 'string') return s.trim();
        if (s && typeof s === 'object' && typeof s.name === 'string') return s.name.trim();
        return '';
      })
      .filter(Boolean);
    if (!names.length) return [];
    const byName = new Map((skillsList ?? []).map((s) => [String(s.name).toLowerCase(), s.id]));
    return names
      .map((n) => byName.get(n.toLowerCase()))
      .map((x) => Number(x))
      .filter((x) => Number.isInteger(x) && x > 0);
  }

  function applyStudentToForm(data, specList, skillsList) {
    const contact = contactFieldsFromStudentDto(data);
    let specialityId = '';
    if (data.specialityId != null && data.specialityId !== '') {
      specialityId = String(data.specialityId);
    } else {
      const specName =
        typeof data.speciality === 'string' ? data.speciality.trim() : '';
      const match = specList.find((s) => s.name === specName);
      if (match) specialityId = String(match.id);
    }
    setForm({
      city: data.city ?? '',
      cityId: data.cityId != null ? String(data.cityId) : '',
      hhLink: data.hhLink ?? '', birthDate: data.birthDate ?? '',
      bio: data.bio ?? '', course: data.course ?? 'NEW', busyness: data.busyness ?? 'FREE',
      firstName: data.firstName ?? '', lastName: data.lastName ?? '',
      email: contact.email,
      phoneNumber: contact.phoneNumber,
      telegramUsername: contact.telegramUsername,
      specialityId,
      skillsIds: readSkillsIdsFromStudentDto(data, skillsList),
    });
  }

  function fetchOpts(signal) {
    return signal ? { signal } : {};
  }

  async function loadExtendedExisting(studentId, signal, isActive = () => true) {
    const sid = String(studentId);
    const safePageData = (res) => res?.data?.data ?? res?.data ?? [];
    const matchStudent = (raw) => {
      if (!raw || typeof raw !== 'object') return false;
      const candidates = [
        raw.studentId,
        raw.studentUuid,
        raw.student_id,
        raw.student?.id,
      ].filter((v) => v != null);
      return candidates.some((v) => String(v) === sid);
    };
    async function tryFilters(call, filters) {
      let lastOk = [];
      for (const f of filters) {
        try {
          const res = await call(f, fetchOpts(signal));
          const arr = safePageData(res);
          lastOk = Array.isArray(arr) ? arr : [];
          if (lastOk.length) return lastOk.filter(matchStudent);
        } catch (e) {
          if (e.name === 'AbortError') throw e;
          // try next filter shape
        }
      }
      return lastOk;
    }
    try {
      const filters = [{ studentId: sid }, { studentUuid: sid }, { student_id: sid }];
      const [portfolios, experiences, institutions] = await Promise.all([
        tryFilters((f, opts) => portfolioApi.filterPortfolio(f, 0, EXTENDED_PAGE_SIZE, ['id,desc'], opts), filters),
        tryFilters((f, opts) => experienceApi.filterExperience(f, 0, EXTENDED_PAGE_SIZE, ['id,desc'], opts), filters),
        tryFilters((f, opts) => institutionApi.filterInstitutions(f, 0, EXTENDED_PAGE_SIZE, ['id,desc'], opts), filters),
      ]);

      if (!isActive()) return;
      setExtExisting({
        portfolios: (portfolios ?? []).filter(matchStudent),
        experiences: (experiences ?? []).filter(matchStudent),
        institutions: (institutions ?? []).filter(matchStudent),
      });
    } catch (e) {
      if (e.name === 'AbortError') return;
      if (isActive()) setExtExisting({ portfolios: [], experiences: [], institutions: [] });
    }
  }

  const loadStudent = useCallback(async (signal, isActive = () => true, { silent = false } = {}) => {
    if (!silent && isActive()) {
      setLoading(true);
      setError(null);
      setOptionsError(null);
    }
    if (isActive()) setExtendedLoading(true);
    try {
      const [{ data }, specList, skillsList, companiesList, cityList] = await Promise.all([
        studentsApi.getStudent(id, fetchOpts(signal)),
        getSpecialityOptions(),
        getSkillsOptions(),
        getCompaniesOptions(),
        listAllCities(),
      ]);
      if (!isActive()) return;
      setStudent(data);
      setSpecialityOptions(specList);
      setSkillsOptions(skillsList);
      setCompanyOptions(companiesList);
      setCityOptions(cityList);
      applyStudentToForm(data, specList, skillsList);
      if (!silent && isActive()) setLoading(false);
      await loadExtendedExisting(id, signal, isActive);
    } catch (e) {
      if (e.name === 'AbortError') return;
      if (!isActive()) return;
      setOptionsError(e.message);
      try {
        const { data } = await studentsApi.getStudent(id, fetchOpts(signal));
        if (!isActive()) return;
        setStudent(data);
        if (!silent) setLoading(false);
        await loadExtendedExisting(id, signal, isActive);
      } catch (e2) {
        if (e2.name === 'AbortError') return;
        if (!isActive()) return;
        setError(e2.message);
        setStudent(null);
      }
    } finally {
      if (isActive()) {
        setExtendedLoading(false);
        if (!silent) setLoading(false);
      }
    }
  }, [id]);

  useEffectWithAbort((signal, isActive) => loadStudent(signal, isActive), [loadStudent]);

  useEffectWithAbort(async (signal, isActive) => {
    try {
      const pending = await accountApi.loadPendingStudentApprovals({ signal });
      if (isActive()) setPendingByStudentId(pending);
    } catch (e) {
      if (e.name === 'AbortError') return;
      if (isActive()) setPendingByStudentId(new Map());
    }
  }, [id]);

  const portfolios = extExisting.portfolios;
  const experiences = extExisting.experiences;
  const institutions = extExisting.institutions;

  async function handleUpdate(e) {
    e.preventDefault();
    setMsg(null);
    setSaving(true);
    try {
      const skillsIds = form.skillsIds
        .map((x) => Number(x))
        .filter((x) => Number.isInteger(x) && x >= 0);
      if (form.specialityId === '') throw new Error('Выберите специальность');

      if (form.city && !form.cityId) throw new Error('Выберите город из справочника');
      await studentsApi.updateStudent(id, {
        cityId: form.cityId ? Number(form.cityId) : undefined,
        hhLink: form.hhLink || undefined,
        birthDate: form.birthDate,
        bio: form.bio || undefined,
        course: form.course,
        busyness: form.busyness,
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        specialityId: Number(form.specialityId),
        skillsIds,
        ...contactFieldsToApiPayload(form),
      });

      setMsg({ type: 'ok', text: 'Профиль сохранён' });
      await loadStudent(undefined, () => true, { silent: true });
    } catch (e) {
      setMsg({ type: 'err', text: e.message });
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
      await studentsApi.uploadStudentPhoto(id, fileToSend);
      setPhotoFile(null);
      setMediaMsg({ type: 'ok', text: 'Фото обновлено' });
      await loadStudent(undefined, () => true, { silent: true });
    } catch (e) {
      setMediaMsg({ type: 'err', text: e.message });
    } finally {
      setPhotoUploading(false);
    }
  }

  async function handlePhotoDelete() {
    if (!student?.imagePath || photoUploading) return;
    if (!window.confirm('Удалить фото? В анкете снова будет «нет фото».')) return;
    setMediaMsg(null);
    setPhotoUploading(true);
    try {
      await studentsApi.deleteStudentPhoto(id);
      setPhotoFile(null);
      setMediaMsg({ type: 'ok', text: 'Фото удалено' });
      await loadStudent(undefined, () => true, { silent: true });
    } catch (e) {
      setMediaMsg({ type: 'err', text: e.message });
    } finally {
      setPhotoUploading(false);
    }
  }

  async function commitPortfolios() {
    setExtendedMsg(null);
    const rows = extDraft.portfolioRows.filter((r) => r.name?.trim());
    if (!rows.length) {
      setExtendedMsg({ type: 'err', text: 'Укажите название хотя бы в одной строке портфолио' });
      return;
    }
    setCommitting((c) => ({ ...c, portfolio: true }));
    try {
      for (const r of rows) {
        await portfolioApi.createPortfolio({
          name: r.name.trim(),
          link: (r.link || '').trim(),
          additionalInfo: (r.additionalInfo || '').trim(),
          studentId: String(id),
        });
      }
      setExtDraft((p) => ({ ...p, portfolioRows: [] }));
      setExtendedMsg({ type: 'ok', text: 'Портфолио добавлено' });
      await loadStudent(undefined, () => true, { silent: true });
    } catch (e) {
      setExtendedMsg({ type: 'err', text: e.message });
    } finally {
      setCommitting((c) => ({ ...c, portfolio: false }));
    }
  }

  async function handleDeletePortfolio(portfolioId) {
    if (!window.confirm('Удалить портфолио из профиля?')) return;
    setExtendedMsg(null);
    try {
      await portfolioApi.deletePortfolio(portfolioId);
      setExtendedMsg({ type: 'ok', text: 'Портфолио удалено' });
      await loadStudent(undefined, () => true, { silent: true });
    } catch (e) {
      setExtendedMsg({ type: 'err', text: e.message });
    }
  }

  async function handleUpdatePortfolio(portfolioId, row) {
    setExtendedMsg(null);
    try {
      await portfolioApi.updatePortfolio(portfolioId, {
        id: Number(portfolioId),
        name: (row?.name ?? '').trim(),
        link: (row?.link ?? '').trim(),
        additionalInfo: (row?.additionalInfo ?? '').trim(),
        studentId: String(id),
      });
      setExtendedMsg({ type: 'ok', text: 'Портфолио обновлено' });
      await loadStudent(undefined, () => true, { silent: true });
    } catch (e) {
      setExtendedMsg({ type: 'err', text: e.message });
    }
  }

  async function commitExperiences() {
    setExtendedMsg(null);
    const rows = extDraft.experienceRows.filter(
      (r) => r.position?.trim() && String(r.companyName ?? '').trim()
    );
    if (!rows.length) {
      setExtendedMsg({ type: 'err', text: 'Для опыта укажите companyName и должность' });
      return;
    }
    setCommitting((c) => ({ ...c, experience: true }));
    try {
      for (const r of rows) {
        await experienceApi.createExperience(buildExperienceCreateBody(id, r));
      }
      setExtDraft((p) => ({ ...p, experienceRows: [] }));
      setExtendedMsg({ type: 'ok', text: 'Опыт добавлен' });
      await loadStudent(undefined, () => true, { silent: true });
    } catch (e) {
      setExtendedMsg({ type: 'err', text: e.message });
    } finally {
      setCommitting((c) => ({ ...c, experience: false }));
    }
  }

  async function handleDeleteExperience(experienceId) {
    if (!window.confirm('Удалить опыт из профиля?')) return;
    setExtendedMsg(null);
    try {
      await experienceApi.deleteExperience(experienceId);
      setExtendedMsg({ type: 'ok', text: 'Опыт удалён' });
      await loadStudent(undefined, () => true, { silent: true });
    } catch (e) {
      setExtendedMsg({ type: 'err', text: e.message });
    }
  }

  async function handleUpdateExperience(experienceId, row) {
    setExtendedMsg(null);
    try {
      // Используем тот же валидатор/нормализацию, что и для create
      const body = buildExperienceCreateBody(id, row);
      await experienceApi.updateExperience(experienceId, body);
      setExtendedMsg({ type: 'ok', text: 'Опыт обновлён' });
      await loadStudent(undefined, () => true, { silent: true });
    } catch (e) {
      setExtendedMsg({ type: 'err', text: e.message });
    }
  }

  async function commitInstitutions() {
    setExtendedMsg(null);
    // Не валидируем строго на фронте: отправляем то, что ввёл пользователь,
    // а детальную валидацию оставляем бэкенду.
    const rows = extDraft.institutionRows.filter((r) => {
      const hasAnyValue =
        String(r.institution ?? '').trim() !== '' ||
        String(r.startYear ?? '').trim() !== '' ||
        String(r.endYear ?? '').trim() !== '' ||
        String(r.webUrl ?? '').trim() !== '' ||
        String(r.additionalInfo ?? '').trim() !== '';
      return hasAnyValue;
    });
    if (!rows.length) {
      setExtendedMsg({ type: 'err', text: 'Добавьте хотя бы одну строку обучения' });
      return;
    }
    setCommitting((c) => ({ ...c, institution: true }));
    try {
      for (const r of rows) {
        await institutionApi.createInstitution(buildInstitutionCreateBody(id, r));
      }
      setExtDraft((p) => ({ ...p, institutionRows: [] }));
      setExtendedMsg({ type: 'ok', text: 'Institution добавлено' });
      await loadStudent(undefined, () => true, { silent: true });
    } catch (e) {
      setExtendedMsg({ type: 'err', text: e.message });
    } finally {
      setCommitting((c) => ({ ...c, institution: false }));
    }
  }

  async function handleDeleteInstitution(institutionId) {
    if (!window.confirm('Удалить запись об обучении из профиля?')) return;
    setExtendedMsg(null);
    try {
      await institutionApi.deleteInstitution(institutionId);
      setExtendedMsg({ type: 'ok', text: 'Обучение удалено' });
      await loadStudent(undefined, () => true, { silent: true });
    } catch (e) {
      setExtendedMsg({ type: 'err', text: e.message });
    }
  }

  async function handleUpdateInstitution(institutionId, row) {
    setExtendedMsg(null);
    try {
      const body = buildInstitutionCreateBody(id, row);
      await institutionApi.updateInstitution(institutionId, body);
      setExtendedMsg({ type: 'ok', text: 'Обучение обновлено' });
      await loadStudent(undefined, () => true, { silent: true });
    } catch (e) {
      setExtendedMsg({ type: 'err', text: e.message });
    }
  }


  if (loading) {
    return (
      <div className="page">
        <LoadingBlock text="Загрузка карточки студента…" />
      </div>
    );
  }
  if (error || !student) {
    return <div className="page"><div className="alert alert--error">{error ?? 'Not found'}</div><Link to="/students" className="btn btn--ghost">Back to list</Link></div>;
  }

  const accountStatus = studentAccountStatus(student, pendingByStudentId);
  const userId = studentUserId(student, pendingByStudentId);
  const canModerate = Boolean(userId) && isPendingApproval(accountStatus);
  const canReject = Boolean(userId) && (isPendingApproval(accountStatus) || accountStatus === 'APPROVED');
  const emailVerified = studentEmailVerified(student, pendingByStudentId);
  const profileChecks = detailProfileChecks(student, emailVerified, {
    portfolios,
    experiences,
    institutions,
  });
  const profileReady = checksFilled(profileChecks).complete && canModerate;
  const publicResumeUrl = studentResumeUrl(id);
  const catalogVisible = student.catalogVisible === true;
  const canShowCatalog = accountStatus === 'APPROVED';

  async function handleEmailVerified(nextVerified) {
    if (!userId) return;
    setApprovalLoading(true);
    setApprovalMsg(null);
    try {
      await accountApi.setAccountEmailVerified(userId, nextVerified);
      setApprovalMsg({
        type: 'ok',
        text: nextVerified ? 'Почта подтверждена' : 'Подтверждение почты снято',
      });
      const pending = await accountApi.loadPendingStudentApprovals();
      setPendingByStudentId(pending);
    } catch (e) {
      setApprovalMsg({ type: 'err', text: e.message });
    } finally {
      setApprovalLoading(false);
    }
  }

  async function handleCatalogVisible(nextVisible) {
    setApprovalLoading(true);
    setApprovalMsg(null);
    try {
      await studentsApi.patchStudent(id, { catalogVisible: nextVisible });
      await loadStudent(undefined, () => true, { silent: true });
    } catch (e) {
      setApprovalMsg({ type: 'err', text: e.message });
    } finally {
      setApprovalLoading(false);
    }
  }

  async function handleApproveAccount() {
    if (!userId) return;
    if (!window.confirm('Одобрить учётную запись?')) return;
    setApprovalLoading(true);
    setApprovalMsg(null);
    try {
      await accountApi.approveAccount(userId);
      setApprovalMsg({ type: 'ok', text: 'Аккаунт одобрен' });
      const pending = await accountApi.loadPendingStudentApprovals();
      setPendingByStudentId(pending);
      await loadStudent(undefined, () => true, { silent: true });
    } catch (e) {
      setApprovalMsg({ type: 'err', text: e.message });
    } finally {
      setApprovalLoading(false);
    }
  }

  async function handleDeleteStudent() {
    if (!student?.id || deleting) return;
    const name = `${student.firstName ?? ''} ${student.lastName ?? ''}`.trim() || 'студента';
    if (!window.confirm(`Удалить «${name}»? Действие нельзя отменить.`)) return;
    setDeleting(true);
    setDeleteStatus(null);
    setApprovalMsg(null);
    try {
      await deleteStudentWithLinks(
        student.id,
        { studentsApi, requestsApi, portfolioApi, experienceApi, institutionApi },
        setDeleteStatus,
      );
      navigate('/students', { replace: true });
    } catch (e) {
      setDeleteStatus(null);
      setApprovalMsg({ type: 'err', text: e.message || 'Не удалось удалить студента' });
      setDeleting(false);
    }
  }

  async function handleRejectAccount(body) {
    if (!userId) return;
    setApprovalLoading(true);
    setApprovalMsg(null);
    try {
      await accountApi.rejectAccount(userId, body);
      setApprovalMsg({ type: 'ok', text: 'Аккаунт отклонён' });
      setRejectOpen(false);
      const pending = await accountApi.loadPendingStudentApprovals();
      setPendingByStudentId(pending);
      await loadStudent(undefined, () => true, { silent: true });
    } catch (e) {
      setApprovalMsg({ type: 'err', text: e.message });
    } finally {
      setApprovalLoading(false);
    }
  }

  return (
    <div className="page">
      <p style={{ marginBottom: '1rem' }}><Link to="/students" style={{ color: 'var(--text-secondary)' }}>К списку студентов</Link></p>
      <div style={{ marginBottom: '1rem' }}>
        <h1 className="page__title" style={{ marginBottom: '0.25rem' }}>{student.firstName} {student.lastName}</h1>
        <p className="page__lead" style={{ margin: 0 }}>{student.course} · {student.busyness}{student.speciality ? ` · ${student.speciality}` : ''}</p>
        <p style={{ margin: '0.75rem 0 0' }}>
          <a href={publicResumeUrl} target="_blank" rel="noreferrer">
            Перейти на сайт и посмотреть резюме
          </a>
        </p>
        <p className="page__lead" style={{ margin: '0.25rem 0 0', wordBreak: 'break-all' }}>
          {publicResumeUrl}
        </p>
      </div>

      <div className="panel panel--accent">
        <h2 className="panel__title">Модерация аккаунта</h2>
        <p style={{ margin: '0 0 0.75rem' }}>
          <StatusBadge variant={accountStatusVariant(accountStatus)}>
            {labelOf(ACCOUNT_STATUS_LABELS, accountStatus)}
          </StatusBadge>
        </p>
        <ProfileMeter
          checks={profileChecks}
          ready={profileReady}
          caption={profileReady ? 'Анкету можно одобрить.' : 'Зелёная шкала значит, что анкета полная и ждёт модерации.'}
        />
        <ProfileChecklist checks={profileChecks} />
        <ProfileChanges
          studentId={id}
          student={student}
          experiences={experiences}
          institutions={institutions}
          portfolios={portfolios}
          companies={companyOptions}
        />
        {approvalMsg?.type === 'ok' ? <div className="alert alert--success">{approvalMsg.text}</div> : null}
        {approvalMsg?.type === 'err' ? <div className="alert alert--error">{approvalMsg.text}</div> : null}
        <div className="form-row">
          {canModerate ? (
            <button
              type="button"
              className="btn btn--primary"
              disabled={approvalLoading}
              onClick={handleApproveAccount}
            >
              Одобрить
            </button>
          ) : null}
          {canReject ? (
            <button
              type="button"
              className="btn btn--danger"
              disabled={approvalLoading}
              onClick={() => {
                setApprovalMsg(null);
                setRejectOpen(true);
              }}
            >
              Отклонить
            </button>
          ) : null}
          <button
            type="button"
            className="btn btn--ghost"
            disabled={approvalLoading || (!catalogVisible && !canShowCatalog)}
            onClick={() => handleCatalogVisible(!catalogVisible)}
          >
            {catalogVisible ? 'Скрыть анкету' : 'Показать анкету'}
          </button>
        </div>
        {!canModerate && !canReject ? (
          <p className="page__lead" style={{ margin: '0.75rem 0 0' }}>
            Этот аккаунт уже отклонён.
          </p>
        ) : null}
        {canReject && rejectOpen ? (
          <AccountRejectForm
            title="Отклонение аккаунта"
            submitting={approvalLoading}
            onSubmit={handleRejectAccount}
            onCancel={() => setRejectOpen(false)}
          />
        ) : null}
      </div>

      {accountStatus === 'IN_REVISION' ? (
        <PublishedStudentProfile studentId={id} companies={companyOptions} />
      ) : null}

      <div className="panel">
        <h2 className="panel__title">Профиль</h2>
        {optionsError ? <div className="alert alert--error">Справочники (навыки/специальности): {optionsError}</div> : null}
        <div className="profile-edit-layout">
          <div className="profile-edit-layout__photo">
            {mediaMsg?.type === 'ok' ? <div className="alert alert--success">{mediaMsg.text}</div> : null}
            {mediaMsg?.type === 'err' ? <div className="alert alert--error">{mediaMsg.text}</div> : null}
            <StudentPhotoBlock
              imagePath={student.imagePath}
              studentId={id}
              firstName={student.firstName}
              title="Фото"
            >
              <form className="student-photo-block__upload" onSubmit={handlePhotoUpload}>
                <div className="field">
                  <label htmlFor="student-photo-file">Файл изображения</label>
                  <input
                    id="student-photo-file"
                    type="file"
                    accept="image/*"
                    onChange={(e) => setPhotoFile(e.target.files?.[0] ?? null)}
                  />
                </div>
                <button type="submit" className="btn btn--primary" disabled={photoUploading}>
                  {photoUploading ? 'Загрузка…' : 'Загрузить / сменить фото'}
                </button>
                {student.imagePath ? (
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
            </StudentPhotoBlock>
            <p className="page__lead" style={{ margin: '0.75rem 0 0' }}>
              Перед отправкой изображение сжимается. Ошибка 413 — увеличьте лимит тела запроса на сервере (nginx / приложение).
            </p>
          </div>
          <div className="profile-edit-layout__form">
            {msg?.type === 'ok' ? <div className="alert alert--success">{msg.text}</div> : null}
            {msg?.type === 'err' ? <div className="alert alert--error">{msg.text}</div> : null}
            <form onSubmit={handleUpdate}>
              <div className="form-row">
                <div className="field"><label>Имя</label><input required value={form.firstName} onChange={(e) => setForm((p) => ({ ...p, firstName: e.target.value }))} /></div>
                <div className="field"><label>Фамилия</label><input required value={form.lastName} onChange={(e) => setForm((p) => ({ ...p, lastName: e.target.value }))} /></div>
                <DateField
                  id="student-detail-birth"
                  label="Дата рождения"
                  value={form.birthDate}
                  required
                  max={new Date().toISOString().slice(0, 10)}
                  onChange={(v) => setForm((p) => ({ ...p, birthDate: v }))}
                />
              </div>
              <div className="form-row">
                <div className="field"><label>Курс</label><select value={form.course} onChange={(e) => setForm((p) => ({ ...p, course: e.target.value }))}><option value="NEW">NEW</option><option value="FIRST">FIRST</option><option value="SECOND">SECOND</option><option value="THIRD">THIRD</option><option value="FOURTH">FOURTH</option></select></div>
                <div className="field"><label>Занятость</label><select value={form.busyness} onChange={(e) => setForm((p) => ({ ...p, busyness: e.target.value }))}><option value="FREE">FREE</option><option value="FREELANCE">FREELANCE</option><option value="EMPLOYED">EMPLOYED</option></select></div>
                <div className="field">
                  <label>Специальность</label>
                  <select
                    required
                    value={form.specialityId}
                    onChange={(e) => setForm((p) => ({ ...p, specialityId: e.target.value }))}
                  >
                    <option value="">Не выбрано</option>
                    {specialityOptions.map((s) => (
                      <option key={s.id} value={String(s.id)}>{s.name}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="field skill-picker-field">
                <label>Навыки</label>
                <SkillPicker
                  options={skillsOptions}
                  selectedIds={form.skillsIds}
                  onChange={(ids) => setForm((p) => ({ ...p, skillsIds: ids }))}
                />
              </div>
              <div className="form-row">
                <div className="field">
                  <label htmlFor="student-city">Город</label>
                  <select
                    id="student-city"
                    value={form.cityId}
                    onChange={(e) => setForm((p) => ({ ...p, cityId: e.target.value }))}
                  >
                    <option value="">
                      {form.city && !form.cityId ? `${form.city} — нет в справочнике` : 'Не выбран'}
                    </option>
                    {cityOptions.map((city) => (
                      <option key={city.id} value={String(city.id)}>{city.name}</option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label>Email</label>
                  <input type="email" value={form.email} onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))} />
                  <p className="page__lead" style={{ margin: '0.35rem 0 0' }}>
                    Так указывают почту старым анкетам, где её не было. Пустое поле адрес не стирает.
                    Подтверждение почты включается отдельно, в блоке «Верификация почты».
                  </p>
                </div>
                <div className="field"><label>Телефон</label><input value={form.phoneNumber} onChange={(e) => setForm((p) => ({ ...p, phoneNumber: e.target.value }))} /></div>
                <div className="field"><label>Telegram</label><input value={form.telegramUsername} onChange={(e) => setForm((p) => ({ ...p, telegramUsername: e.target.value }))} /></div>
              </div>
              <div className="form-row">
                <div className="field" style={{ minWidth: 300, flex: 1 }}><label>HH</label><input value={form.hhLink} onChange={(e) => setForm((p) => ({ ...p, hhLink: e.target.value }))} /></div>
                <div className="field" style={{ minWidth: 300, flex: 1 }}>
                  <TextAreaWithToolbar
                    label="Bio"
                    id="student-bio"
                    rows={5}
                    value={form.bio}
                    onChange={(v) => setForm((p) => ({ ...p, bio: v }))}
                    hint="Жирный и списки — кнопками выше; в тексте это Markdown (**текст**, − и 1.)."
                  />
                </div>
                <button type="submit" className="btn btn--primary" disabled={saving}>{saving ? 'Сохранение…' : 'Сохранить'}</button>
              </div>
            </form>
          </div>
        </div>
      </div>

      <div className="panel">
        <h2 className="panel__title">Доп. блоки (портфолио / опыт / образование)</h2>
        {extendedMsg?.type === 'ok' ? <div className="alert alert--success">{extendedMsg.text}</div> : null}
        {extendedMsg?.type === 'err' ? <div className="alert alert--error">{extendedMsg.text}</div> : null}
        {extendedLoading ? (
          <LoadingBlock text="Загрузка портфолио, опыта и обучения…" />
        ) : null}
        {!extendedLoading ? (
        <StudentCreateExtendedBlocks
          form={extDraft}
          setForm={setExtDraft}
          showLead={false}
          editMode
          editLeadText="Новые записи появятся в анкете после сохранения."
          companyOptions={companyOptions}
          existingPortfolios={portfolios}
          onDeletePortfolio={handleDeletePortfolio}
          onUpdatePortfolio={handleUpdatePortfolio}
          onCommitPortfolios={commitPortfolios}
          committingPortfolio={committing.portfolio}
          existingExperiences={experiences}
          onDeleteExperience={handleDeleteExperience}
          onUpdateExperience={handleUpdateExperience}
          onCommitExperiences={commitExperiences}
          committingExperience={committing.experience}
          existingInstitutions={institutions}
          onDeleteInstitution={handleDeleteInstitution}
          onUpdateInstitution={handleUpdateInstitution}
          onCommitInstitutions={commitInstitutions}
          committingInstitution={committing.institution}
        />
        ) : null}
      </div>

      <div className="panel">
        <h2 className="panel__title">Верификация почты</h2>
        <p className="page__lead" style={{ marginTop: 0 }}>
          Подтверждение почты не меняет статус аккаунта.
        </p>
        {userId ? (
          <div className="form-row">
            {emailVerified === false ? (
              <button
                type="button"
                className="btn btn--primary"
                disabled={approvalLoading}
                onClick={() => handleEmailVerified(true)}
              >
                Подтвердить почту
              </button>
            ) : null}
            {emailVerified === true ? (
              <button
                type="button"
                className="btn btn--ghost"
                disabled={approvalLoading}
                onClick={() => handleEmailVerified(false)}
              >
                Снять подтверждение
              </button>
            ) : null}
            {emailVerified == null ? (
              <p className="page__lead" style={{ margin: 0 }}>Статус почты неизвестен.</p>
            ) : null}
          </div>
        ) : (
          <p className="page__lead" style={{ margin: 0 }}>У карточки нет учётной записи.</p>
        )}
      </div>

      <StudentEventFeed
        studentId={id}
        experiences={experiences}
        institutions={institutions}
        portfolios={portfolios}
        companies={companyOptions}
      />

      <div className="panel">
        <h2 className="panel__title">Удаление</h2>
        {deleteStatus ? <div className="alert">{deleteStatus}</div> : null}
        <button
          type="button"
          className="btn btn--danger"
          disabled={deleting}
          onClick={handleDeleteStudent}
        >
          {deleting ? 'Удаление…' : 'Удалить'}
        </button>
      </div>

    </div>
  );
}
