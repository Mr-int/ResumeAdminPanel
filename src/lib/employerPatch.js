const TEXT_FIELDS = [
  'companyName',
  'city',
  'lastName',
  'firstName',
  'middleName',
  'email',
  'phoneNumber',
  'telegramUsername',
];

export function emptyEmployerForm() {
  return {
    companyName: '',
    city: '',
    lastName: '',
    firstName: '',
    middleName: '',
    email: '',
    phoneNumber: '',
    telegramUsername: '',
    cooperationFormat: '',
    readyToRequestStudents: '',
  };
}

export function formFromRecruiter(recruiter) {
  return {
    companyName: recruiter?.companyName ?? '',
    city: recruiter?.city ?? '',
    lastName: recruiter?.lastName ?? '',
    firstName: recruiter?.firstName ?? '',
    middleName: recruiter?.middleName ?? '',
    email: recruiter?.email ?? '',
    phoneNumber: recruiter?.phoneNumber ?? '',
    telegramUsername: recruiter?.telegramUsername ?? '',
    cooperationFormat: recruiter?.cooperationFormat ?? '',
    readyToRequestStudents:
      recruiter?.readyToRequestStudents === true
        ? 'yes'
        : recruiter?.readyToRequestStudents === false
          ? 'no'
          : '',
  };
}

function trimText(value) {
  return String(value ?? '').trim();
}

/** Только изменённые непустые поля. Пустой ввод PATCH не очищает. */
export function patchFromEmployerForm(form, recruiter) {
  const payload = {};
  const current = formFromRecruiter(recruiter);

  for (const field of TEXT_FIELDS) {
    const next = trimText(form?.[field]);
    const prev = trimText(current[field]);
    if (next && next !== prev) payload[field] = next;
  }

  const nextFormat = trimText(form?.cooperationFormat);
  if (nextFormat && nextFormat !== trimText(current.cooperationFormat)) {
    payload.cooperationFormat = nextFormat;
  }

  const nextReady = trimText(form?.readyToRequestStudents);
  if (nextReady && nextReady !== trimText(current.readyToRequestStudents)) {
    payload.readyToRequestStudents = nextReady === 'yes';
  }

  return payload;
}
