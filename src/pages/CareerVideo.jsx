import { useState } from 'react';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { FlashMessages } from '../components/ui/FlashMessages.jsx';
import { uploadCareerVideo } from '../api/careerVideo.js';

export function CareerVideo() {
  const [file, setFile] = useState(null);
  const [inputKey, setInputKey] = useState(0);
  const [pending, setPending] = useState(false);
  const [msg, setMsg] = useState(null);

  async function handleSubmit(event) {
    event.preventDefault();
    setMsg(null);
    if (!file) {
      setMsg({ type: 'err', text: 'Выберите файл mp4' });
      return;
    }
    const name = file.name || '';
    if (!name.toLowerCase().endsWith('.mp4')) {
      setMsg({ type: 'err', text: 'Нужен файл mp4' });
      return;
    }
    setPending(true);
    try {
      await uploadCareerVideo(file);
      setFile(null);
      setInputKey((value) => value + 1);
      setMsg({ type: 'ok', text: 'Ролик сохранён' });
    } catch (err) {
      const text = err?.status === 413
        ? 'Ролик слишком большой. Лимит 80 МБ.'
        : (err?.message || 'Не удалось сохранить ролик');
      setMsg({ type: 'err', text });
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="page">
      <PageHeader
        title="Ролик"
        lead="Один ролик центра карьеры для студентов. Новая загрузка заменяет файл."
      />
      <FlashMessages
        success={msg?.type === 'ok' ? msg.text : null}
        error={msg?.type === 'err' ? msg.text : null}
      />
      <form className="panel" onSubmit={handleSubmit}>
        <div className="field">
          <label htmlFor="career-video-file">Файл mp4</label>
          <input
            id="career-video-file"
            key={inputKey}
            type="file"
            accept="video/mp4,.mp4"
            disabled={pending}
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          />
        </div>
        <button type="submit" className="btn btn--primary" disabled={pending}>
          {pending ? 'Загрузка…' : 'Заменить ролик'}
        </button>
      </form>
    </div>
  );
}
