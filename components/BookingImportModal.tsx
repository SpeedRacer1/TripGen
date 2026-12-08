import React, { useEffect, useRef, useState } from 'react';
import { BookingImportResult } from '../types';
import { fileToImportAttachment, parseBookingImport } from '../services/geminiService';

interface BookingImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImported: (result: BookingImportResult) => void;
}

const ACCEPTED_TYPES = '.pdf,image/png,image/jpeg,image/webp';
const MAX_FILES = 3;

export const BookingImportModal: React.FC<BookingImportModalProps> = ({
  isOpen,
  onClose,
  onImported,
}) => {
  const [files, setFiles] = useState<File[]>([]);
  const [rawText, setRawText] = useState('');
  const [isParsing, setIsParsing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleFilesSelected = (incoming: FileList | null) => {
    if (!incoming || incoming.length === 0) return;
    setError(null);
    const next = [...files];
    for (let i = 0; i < incoming.length; i++) {
      if (next.length >= MAX_FILES) break;
      const f = incoming[i];
      if (!next.some((existing) => existing.name === f.name && existing.size === f.size)) {
        next.push(f);
      }
    }
    setFiles(next);
  };

  const removeFile = (index: number) => {
    setFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const handleExtract = async () => {
    if (files.length === 0 && !rawText.trim()) {
      setError('Upload a PDF/screenshot or paste a booking confirmation email.');
      return;
    }

    setIsParsing(true);
    setError(null);
    try {
      const attachments = await Promise.all(files.map((f) => fileToImportAttachment(f)));
      const result = await parseBookingImport({
        attachments: attachments.length > 0 ? attachments : undefined,
        rawText: rawText.trim() || undefined,
      });
      setFiles([]);
      setRawText('');
      onImported(result);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Could not extract trip details. Please try again.');
    } finally {
      setIsParsing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-navy-900/65 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-[2rem] shadow-2xl max-w-lg w-full p-6 md:p-7 relative border border-navy-900/10 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 mb-5">
          <div>
            <h3 className="text-xl font-serif font-bold text-navy-900">Import Booking</h3>
            <p className="text-xs text-navy-700/60 mt-1">
              Drop a flight or hotel confirmation to pre-fill cities, dates, and travelers.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close import modal"
            className="w-10 h-10 rounded-full bg-parchment-100 hover:bg-parchment-200 text-navy-900 flex items-center justify-center shrink-0 transition-colors"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Upload Dropzone */}
        <div
          onClick={() => fileInputRef.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            handleFilesSelected(e.dataTransfer.files);
          }}
          className="cursor-pointer rounded-2xl border-2 border-dashed border-navy-900/15 hover:border-gold-500 bg-parchment-100/60 hover:bg-parchment-100 p-5 text-center transition-all"
        >
          <input
            ref={fileInputRef}
            type="file"
            accept={ACCEPTED_TYPES}
            multiple
            onChange={(e) => {
              handleFilesSelected(e.target.files);
              e.target.value = '';
            }}
            className="hidden"
          />
          <div className="w-10 h-10 mx-auto mb-2.5 rounded-xl bg-navy-900 text-gold-500 flex items-center justify-center">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="1.75"
                d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"
              />
            </svg>
          </div>
          <p className="text-sm font-semibold text-navy-900">
            Upload PDF or screenshot
          </p>
          <p className="text-xs text-navy-700/55 mt-0.5">
            Up to {MAX_FILES} files · PDF, PNG, JPG, WebP (max 4 MB each)
          </p>
        </div>

        {/* Selected File Chips */}
        {files.length > 0 && (
          <div className="flex flex-wrap gap-2 mt-3">
            {files.map((file, idx) => (
              <div
                key={`${file.name}-${idx}`}
                className="inline-flex items-center gap-2 bg-navy-900 text-white text-xs font-medium pl-3 pr-2 py-1.5 rounded-full"
              >
                <span className="max-w-[180px] truncate">{file.name}</span>
                <button
                  type="button"
                  onClick={() => removeFile(idx)}
                  aria-label={`Remove ${file.name}`}
                  className="w-5 h-5 rounded-full bg-white/15 hover:bg-white/30 flex items-center justify-center transition-colors"
                >
                  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Divider */}
        <div className="flex items-center gap-3 my-4">
          <div className="flex-1 h-px bg-gray-100" />
          <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-navy-700/45">
            or paste email
          </span>
          <div className="flex-1 h-px bg-gray-100" />
        </div>

        {/* Paste Confirmation Text */}
        <textarea
          value={rawText}
          onChange={(e) => {
            setRawText(e.target.value);
            if (error) setError(null);
          }}
          rows={4}
          placeholder="Paste your flight, train, or hotel confirmation email text here..."
          className="w-full bg-parchment-100/70 border border-navy-900/10 focus:border-gold-500 focus:bg-white focus:ring-2 focus:ring-gold-500/20 rounded-2xl px-4 py-3 text-sm text-navy-900 placeholder:text-navy-700/40 resize-none outline-none transition-all"
        />

        {error && (
          <p className="text-red-500 text-xs font-medium mt-2.5">{error}</p>
        )}

        {/* Footer */}
        <div className="mt-5 space-y-2.5">
          <button
            type="button"
            disabled={isParsing || (files.length === 0 && !rawText.trim())}
            onClick={handleExtract}
            className="w-full min-h-[48px] py-3 rounded-xl bg-navy-900 text-gold-500 hover:bg-navy-800 disabled:bg-gray-100 disabled:text-gray-400 text-xs font-bold uppercase tracking-[0.14em] transition-all flex items-center justify-center gap-2"
          >
            {isParsing ? (
              <>
                <span className="w-4 h-4 rounded-full border-2 border-gold-500 border-t-transparent animate-spin" />
                Reading confirmation...
              </>
            ) : (
              'Extract Trip Details'
            )}
          </button>
          <p className="text-[11px] text-center text-navy-700/55 leading-relaxed">
            Read transiently over HTTPS to extract dates &amp; cities — never stored or used to train our models. Feel free to crop out confirmation codes.
          </p>
        </div>
      </div>
    </div>
  );
};
