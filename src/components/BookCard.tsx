import { Bookmark, BookOpen, CheckCircle2, Clock } from 'lucide-react';
import type { Book } from '../types/library.ts';

interface BookCardProps {
  book: Book;
  isBookmarked: boolean;
  isCheckedOut: boolean;
  onToggleBookmark: (book: Book) => void;
  onToggleLoan: (book: Book) => void;
}

export function BookCard({
  book,
  isBookmarked,
  isCheckedOut,
  onToggleBookmark,
  onToggleLoan,
}: BookCardProps) {
  return (
    <article className="flex flex-col justify-between bg-white border border-slate-200 rounded-lg p-5 transition-colors hover:border-slate-300">
      <div>
        <div className="flex items-start justify-between gap-3 mb-2">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
            <span className="font-medium text-slate-700">{book.genre}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{book.year}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{book.callNumber}</span>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
              isCheckedOut ? 'text-amber-700' : 'text-emerald-700'
            }`}
          >
            {isCheckedOut ? (
              <>
                <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Checked Out</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Available</span>
              </>
            )}
          </span>
        </div>

        <h3 className="text-base font-semibold text-slate-900 leading-snug mb-1">
          {book.title}
        </h3>
        <p className="text-sm text-slate-600 mb-3">{book.author}</p>

        <p className="text-sm text-slate-600 leading-relaxed line-clamp-2 mb-4">
          {book.description}
        </p>
      </div>

      <div className="pt-4 border-t border-slate-100">
        <div className="flex items-center justify-between text-xs text-slate-500 font-mono tabular-nums mb-3">
          <span>ISBN {book.isbn}</span>
          <span>{book.pages} pp</span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onToggleBookmark(book)}
            aria-pressed={isBookmarked}
            className={`flex-1 inline-flex items-center justify-center gap-2 min-h-[40px] px-4 py-2 text-xs font-medium rounded-md border transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1 ${
              isBookmarked
                ? 'bg-blue-700 border-blue-700 text-white hover:bg-blue-800'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            <Bookmark
              className="w-3.5 h-3.5"
              fill={isBookmarked ? 'currentColor' : 'none'}
              aria-hidden="true"
            />
            <span>{isBookmarked ? 'Bookmarked' : 'Bookmark'}</span>
          </button>

          <button
            type="button"
            onClick={() => onToggleLoan(book)}
            aria-pressed={isCheckedOut}
            className={`inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1 ${
              isCheckedOut
                ? 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100'
                : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{isCheckedOut ? 'Return' : 'Check Out'}</span>
          </button>
        </div>
      </div>
    </article>
  );
}
