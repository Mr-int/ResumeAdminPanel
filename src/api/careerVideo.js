import { apiFetch } from './client.js';

export function uploadCareerVideo(file) {
  const body = new FormData();
  body.append('file', file);
  return apiFetch('/admin/career-video', { method: 'POST', body });
}
