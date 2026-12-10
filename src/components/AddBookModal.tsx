import { useState, type FormEvent } from 'react';
import { AlertCircle, X } from 'lucide-react';
import { STORAGE_CONFIG } from '../lib/config.ts';
import { validateNewBookInput } from '../lib/validation.ts';
import type { Book } from '../types/library.ts';

interface AddBookModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAddBook: (book: Omit<Book, 'id' | 'isCustom'>) => { ok: boolean; error?: string };
}

export function AddBookModal({ isOpen, onClose, onAddBook }: AddBookModalProps) {
  const selectableGenres = STORAGE_CONFIG.limits.allowedGenres.filter((g) => g !== 'All');
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [genre, setGenre] = useState(selectableGenres[0] ?? 'Computer Science');
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [isbn, setIsbn] = useState('');
  const [callNumber, setCallNumber] = useState('');
  const [pages, setPages] = useState('320');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const validation = validateNewBookInput({
      title,
      author,
      genre,
      year,
      isbn,
      callNumber,
      pages,
      description,
    });

    if (!validation.valid) {
      setError(validation.error ?? 'Please check the volume details.');
      return;
    }

    const result = onAddBook(validation.value);
    if (!result.ok) {
      setError(result.error ?? 'Unable to add volume.');
      return;
    }

    setTitle('');
    setAuthor('');
    setIsbn('');
    setCallNumber('');
    setDescription('');
    setError(null);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-book-title"
    >
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-lg shadow-lg overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h2 id="add-book-title" className="text-base font-semibold text-slate-900">
            Register New Volume
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="inline-flex items-center justify-center w-9 h-9 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3 text-sm text-red-800 bg-red-50 border border-red-200 rounded-md"
            >
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label htmlFor="book-title" className="block text-xs font-medium text-slate-700 mb-1">
              Title
            </label>
            <input
              id="book-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Operating Systems: Three Easy Pieces"
              className="w-full min-h-[40px] px-3 py-2 text-sm bg-white border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-700"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="book-author" className="block text-xs font-medium text-slate-700 mb-1">
                Author
              </label>
              <input
                id="book-author"
                type="text"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                placeholder="Remzi Arpaci-Dusseau"
                className="w-full min-h-[40px] px-3 py-2 text-sm bg-white border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-700"
              />
            </div>

            <div>
              <label htmlFor="book-genre" className="block text-xs font-medium text-slate-700 mb-1">
                Genre
              </label>
              <select
                id="book-genre"
                value={genre}
                onChange={(e) => setGenre(e.target.value)}
                className="w-full min-h-[40px] px-3 py-2 text-sm bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-700"
              >
                {selectableGenres.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="book-year" className="block text-xs font-medium text-slate-700 mb-1">
                Publication Year
              </label>
              <input
                id="book-year"
                type="number"
                value={year}
                onChange={(e) => setYear(e.target.value)}
                className="w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-700"
              />
            </div>

            <div>
              <label htmlFor="book-pages" className="block text-xs font-medium text-slate-700 mb-1">
                Pages
              </label>
              <input
                id="book-pages"
                type="number"
                value={pages}
                onChange={(e) => setPages(e.target.value)}
                className="w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-700"
              />
            </div>

            <div>
              <label htmlFor="book-call" className="block text-xs font-medium text-slate-700 mb-1">
                Call Number
              </label>
              <input
                id="book-call"
                type="text"
                value={callNumber}
                onChange={(e) => setCallNumber(e.target.value)}
                placeholder="QA76.76 .O63"
                className="w-full min-h-[40px] px-3 py-2 text-sm font-mono bg-white border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-700"
              />
            </div>
          </div>

          <div>
            <label htmlFor="book-isbn" className="block text-xs font-medium text-slate-700 mb-1">
              ISBN
            </label>
            <input
              id="book-isbn"
              type="text"
              value={isbn}
              onChange={(e) => setIsbn(e.target.value)}
              placeholder="978-1-9850-8659-3"
              className="w-full min-h-[40px] px-3 py-2 text-sm font-mono bg-white border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-700"
            />
          </div>

          <div>
            <label htmlFor="book-desc" className="block text-xs font-medium text-slate-700 mb-1">
              Annotation (optional)
            </label>
            <textarea
              id="book-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Concise catalog summary..."
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-700"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[40px] px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 whitespace-nowrap"
            >
              Save Volume
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
