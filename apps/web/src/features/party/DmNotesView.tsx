import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { DmNoteDto } from '@greyhawk/shared';
import { Lock, Pin, Plus, Save, Trash2 } from 'lucide-react';
import { useEffectiveViewer } from '../../hooks/useAuth';
import { apiFetch } from '../../lib/api';
import { useUiStore } from '../../stores/uiStore';

export function DmNotesView() {
  const { isDm } = useEffectiveViewer();
  const queryClient = useQueryClient();
  const showToast = useUiStore((s) => s.showToast);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('plot');
  const [status, setStatus] = useState('active');
  const [playerName, setPlayerName] = useState('');
  const [body, setBody] = useState('');
  const [dmResult, setDmResult] = useState('');
  const [editingNote, setEditingNote] = useState<DmNoteDto | null>(null);

  const notesQuery = useQuery({
    queryKey: ['dm-notes'],
    queryFn: () => apiFetch<{ notes: DmNoteDto[] }>('/api/dm-notes'),
    enabled: isDm,
    staleTime: 30_000
  });

  const createMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch<{ ok: boolean; note: DmNoteDto }>('/api/dm-notes', {
        method: 'POST',
        body: JSON.stringify(payload)
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['dm-notes'] });
      setTitle('');
      setPlayerName('');
      setBody('');
      setDmResult('');
      showToast('Секретная заметка Мастера добавлена');
    },
    onError: (err) => showToast(err instanceof Error ? err.message : 'Ошибка создания', 'err')
  });

  const patchMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Record<string, unknown> }) =>
      apiFetch<{ ok: boolean; note: DmNoteDto }>(`/api/dm-notes/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify(payload)
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['dm-notes'] });
      setEditingNote(null);
      showToast('Заметка обновлена');
    },
    onError: (err) => showToast(err instanceof Error ? err.message : 'Ошибка обновления', 'err')
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/api/dm-notes/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['dm-notes'] });
      showToast('Заметка удалена');
    },
    onError: (err) => showToast(err instanceof Error ? err.message : 'Ошибка удаления', 'err')
  });

  if (!isDm) return null;

  const notes = notesQuery.data?.notes ?? [];

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    if (editingNote) {
      patchMutation.mutate({
        id: editingNote.id,
        payload: { title, category, status, playerName, body, dmResult }
      });
    } else {
      createMutation.mutate({ title, category, status, playerName, body, dmResult });
    }
  };

  const startEdit = (n: DmNoteDto) => {
    setEditingNote(n);
    setTitle(n.title);
    setCategory(n.category);
    setStatus(n.status);
    setPlayerName(n.playerName);
    setBody(n.body);
    setDmResult(n.dmResult);
  };

  return (
    <section className="dm-only-panel" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Lock size={18} style={{ color: 'var(--text-gold)' }} />
          <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.2rem', color: 'var(--text-gold)' }}>
            Заметки Мастера
          </h2>
        </div>
        <span className="badge badge-dm">{notes.length} записей</span>
      </div>

      <form onSubmit={handleSubmit} className="card" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '10px' }}>
          <div className="form-field">
            <label className="form-label">Заголовок</label>
            <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} required placeholder="Секрет или квест..." />
          </div>
          <div className="form-field">
            <label className="form-label">Категория</label>
            <select className="select" value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="plot">Сюжет</option>
              <option value="secret">Тайна</option>
              <option value="npc">НПС</option>
              <option value="player">Игрок</option>
              <option value="note">Заметка</option>
            </select>
          </div>
          <div className="form-field">
            <label className="form-label">Статус</label>
            <select className="select" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="new">Новая</option>
              <option value="active">В работе</option>
              <option value="resolved">Завершена</option>
            </select>
          </div>
          <div className="form-field">
            <label className="form-label">Игрок (если касается)</label>
            <input className="input" value={playerName} onChange={(e) => setPlayerName(e.target.value)} placeholder="Имя игрока..." />
          </div>
        </div>

        <div className="form-field">
          <label className="form-label">Текст заметки</label>
          <textarea className="textarea" rows={3} value={body} onChange={(e) => setBody(e.target.value)} />
        </div>

        <div className="form-field">
          <label className="form-label">Итог / Скрытый результат</label>
          <textarea className="textarea" rows={2} value={dmResult} onChange={(e) => setDmResult(e.target.value)} />
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
          {editingNote && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setEditingNote(null);
                setTitle('');
                setBody('');
                setDmResult('');
                setPlayerName('');
              }}
            >
              Отмена
            </button>
          )}
          <button type="submit" className="btn btn-gold btn-sm" disabled={createMutation.isPending || patchMutation.isPending}>
            {editingNote ? <Save size={15} /> : <Plus size={15} />}
            {editingNote ? 'Обновить заметку' : 'Добавить заметку'}
          </button>
        </div>
      </form>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '12px' }}>
        {notes.map((n) => (
          <div key={n.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
              <strong style={{ color: 'var(--text-main)' }}>{n.title}</strong>
              <div style={{ display: 'flex', gap: '4px' }}>
                <button
                  type="button"
                  className={`btn-icon ${n.pinned ? 'btn-gold' : ''}`}
                  title="Закрепить"
                  onClick={() => patchMutation.mutate({ id: n.id, payload: { pinned: !n.pinned } })}
                >
                  <Pin size={14} />
                </button>
                <button type="button" className="btn-icon" onClick={() => startEdit(n)} title="Редактировать">
                  <Save size={14} />
                </button>
                <button type="button" className="btn-icon" onClick={() => deleteMutation.mutate(n.id)} title="Удалить">
                  <Trash2 size={14} />
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              <span className="badge">{n.category}</span>
              <span className="badge">{n.status}</span>
              {n.playerName && <span className="badge badge-player">{n.playerName}</span>}
            </div>

            {n.body && <p style={{ fontSize: '0.88rem', whiteSpace: 'pre-wrap' }}>{n.body}</p>}
            {n.dmResult && (
              <p style={{ fontSize: '0.84rem', color: 'var(--text-gold)', whiteSpace: 'pre-wrap' }}>
                Итог: {n.dmResult}
              </p>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
