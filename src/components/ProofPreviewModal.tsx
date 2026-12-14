import React, { useEffect, useState } from 'react';
import { FileText, Loader2, X } from 'lucide-react';
import { psbService } from '../services/psbService';

interface ProofPreviewModalProps {
  open: boolean;
  filePath: string | null;
  fileName: string | null;
  fileMime: string | null;
  token: string | null;
  title?: string;
  onClose: () => void;
}

export function ProofPreviewModal({
  open,
  filePath,
  fileName,
  fileMime,
  token,
  title,
  onClose,
}: ProofPreviewModalProps) {
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !filePath || !token) {
      setUrl(null);
      setError(null);
      return;
    }

    let objectUrlToRevoke: string | null = null;
    let active = true;
    setLoading(true);
    setError(null);

    psbService
      .getProofPreviewUrl(filePath, token)
      .then((resolved) => {
        if (!active) return;
        if (resolved.startsWith('blob:')) objectUrlToRevoke = resolved;
        setUrl(resolved);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Gagal memuat dokumen.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if (objectUrlToRevoke) URL.revokeObjectURL(objectUrlToRevoke);
    };
  }, [open, filePath, token]);

  if (!open) return null;

  const isPdf =
    fileMime?.toLowerCase().includes('pdf') || fileName?.toLowerCase().endsWith('.pdf');
  const displayTitle = title || fileName || 'Pratinjau Dokumen';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={displayTitle}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-2xl dark:border-stone-800 dark:bg-[#131F18]">
        <div className="flex items-center justify-between border-b border-stone-200 px-6 py-4 dark:border-stone-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileText className="h-5 w-5 shrink-0 text-emerald-700 dark:text-emerald-400" />
            <div className="min-w-0">
              <h3 className="truncate text-sm font-semibold text-stone-900 dark:text-stone-100">
                {displayTitle}
              </h3>
              {title && fileName && title !== fileName && (
                <p className="truncate text-[11px] text-stone-500">{fileName}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pratinjau file"
            className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-stone-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-auto bg-stone-100 p-6 dark:bg-[#0B120E]">
          {!filePath ? (
            <div className="rounded-xl border border-stone-200 bg-white p-8 text-center text-sm text-stone-600 dark:border-stone-800 dark:bg-[#131F18] dark:text-stone-300">
              Data contoh bawaan hanya mencantumkan metadata nama file ({fileName || 'belum ada file'}). Unggah bukti pembayaran melalui pendaftaran baru untuk melihat pratinjau dokumen asli.
            </div>
          ) : loading ? (
            <div className="flex h-64 items-center justify-center gap-2 text-sm text-stone-600 dark:text-stone-300">
              <Loader2 className="h-5 w-5 animate-spin text-emerald-700" />
              <span>Memuat dokumen bukti pembayaran...</span>
            </div>
          ) : error ? (
            <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-center text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </div>
          ) : url ? (
            isPdf ? (
              <iframe
                src={url}
                title={fileName || 'Dokumen PDF'}
                className="h-[68vh] w-full rounded-xl border border-stone-200 bg-white dark:border-stone-800"
              />
            ) : (
              <div className="flex justify-center">
                <img
                  src={url}
                  alt={fileName || 'Bukti transfer pembayaran'}
                  referrerPolicy="no-referrer"
                  className="max-h-[68vh] rounded-xl border border-stone-200 object-contain shadow-sm dark:border-stone-800"
                />
              </div>
            )
          ) : null}
        </div>
      </div>
    </div>
  );
}
