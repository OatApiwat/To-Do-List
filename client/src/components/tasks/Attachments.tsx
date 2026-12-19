import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { deleteAttachment, downloadAttachment, listAttachments, MAX_ATTACHMENT_MB, uploadAttachment, type Task } from '../../api/projects';
import { formatDateTime } from '../../lib/format';
import { t } from '../../lib/i18n';
import { alertError, confirmAction } from '../../lib/notify';
import { useAuthStore } from '../../stores/authStore';
import { Modal } from '../ui/Modal';

const sizeText = (bytes: number) =>
  bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/**
 * Files attached to a task: download any of them; people who may change the task (managers and its
 * assignees) add files, and remove their own (managers remove any).
 */
export function AttachmentList({ task, canAttach, canManage }: { task: Pick<Task, 'id'>; canAttach: boolean; canManage: boolean }) {
  const queryClient = useQueryClient();
  const userId = useAuthStore((s) => s.user?.id);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const key = ['attachments', task.id];
  const { data: files = [], isLoading } = useQuery({ queryKey: key, queryFn: () => listAttachments(task.id) });

  // The Gantt shows a 📎 count per task, so refresh the task list too.
  const changed = (list: Awaited<ReturnType<typeof listAttachments>>) => {
    queryClient.setQueryData(key, list);
    queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] === 'project' && q.queryKey[2] === 'tasks' });
  };

  async function upload(chosen: FileList | null) {
    if (!chosen?.length) return;
    const tooBig = [...chosen].filter((f) => f.size > MAX_ATTACHMENT_MB * 1024 * 1024);
    if (tooBig.length) return void alertError(t('attach.tooBig', { mb: MAX_ATTACHMENT_MB, names: tooBig.map((f) => f.name).join(', ') }));
    setBusy(true);
    try {
      for (const file of chosen) changed(await uploadAttachment(task.id, file));
    } catch (error) {
      alertError(error);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  }

  async function remove(id: number, name: string) {
    if (!(await confirmAction({ text: t('attach.deleteConfirm', { name }), confirmText: t('delete'), danger: true }))) return;
    try {
      changed(await deleteAttachment(id));
    } catch (error) {
      alertError(error);
    }
  }

  return (
    <div className="text-sm">
      <div className="mb-1 flex items-center justify-between">
        <span className="font-medium text-slate-700">
          {t('attach.title')} <span className="text-xs font-normal text-slate-400">({files.length})</span>
        </span>
        {canAttach && (
          <>
            <input ref={input} type="file" multiple className="hidden" onChange={(e) => upload(e.target.files)} />
            <button
              type="button"
              disabled={busy}
              className="rounded-md border border-slate-300 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              onClick={() => input.current?.click()}
            >
              {busy ? t('attach.uploading') : `📎 ${t('attach.add')}`}
            </button>
          </>
        )}
      </div>
      {isLoading ? (
        <p className="text-xs text-slate-400">{t('loading')}</p>
      ) : files.length === 0 ? (
        <p className="text-xs text-slate-400">{canAttach ? t('attach.emptyHint', { mb: MAX_ATTACHMENT_MB }) : t('attach.empty')}</p>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-md border border-slate-200">
          {files.map((f) => (
            <li key={f.id} className="flex items-center gap-2 px-2 py-1.5">
              <button
                type="button"
                className="min-w-0 flex-1 truncate text-left text-blue-700 hover:underline"
                title={t('attach.download')}
                onClick={() => downloadAttachment(f).catch((error) => void alertError(error))}
              >
                📄 {f.fileName}
              </button>
              <span className="shrink-0 text-[11px] text-slate-400" title={formatDateTime(f.createdAt)}>
                {sizeText(f.size)}
                {f.uploadedBy && ` · ${f.uploadedBy.displayName ?? f.uploadedBy.username}`}
              </span>
              {canAttach && (canManage || f.uploadedById === userId) && (
                <button type="button" className="shrink-0 rounded px-1 text-slate-400 hover:bg-red-50 hover:text-red-600" title={t('delete')} onClick={() => remove(f.id, f.fileName)}>
                  ✕
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();

/** "📎 2" next to a remark: opens the task's files. */
export function AttachmentsButton({ task, canAttach, canManage }: { task: Pick<Task, 'id' | 'wbs' | 'name' | 'attachmentCount'>; canAttach: boolean; canManage: boolean }) {
  const [open, setOpen] = useState(false);
  if (!task.attachmentCount) return null;
  return (
    <>
      <button
        type="button"
        className="shrink-0 rounded px-1 text-xs font-medium text-slate-600 hover:bg-slate-200"
        title={t('attach.title')}
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
      >
        📎{task.attachmentCount}
      </button>
      {/* React events bubble out of the modal's portal: keep them away from the Gantt row behind it. */}
      <span className="contents" onClick={stop} onDoubleClick={stop} onMouseDown={stop} onPointerDown={stop}>
        <Modal open={open} title={`${task.wbs} ${task.name}`} onClose={() => setOpen(false)}>
          <AttachmentList task={task} canAttach={canAttach} canManage={canManage} />
        </Modal>
      </span>
    </>
  );
}
