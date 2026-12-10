import type { Book, FilterState } from '../types/library.ts';

export function filterAndSortBooks(
  books: Book[],
  searchQuery: string,
  filters: FilterState,
  bookmarkedIds: ReadonlySet<string>,
  loanedIds: ReadonlySet<string>,
): Book[] {
  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filtered = books.filter((book) => {
    if (filters.bookmarkedOnly && !bookmarkedIds.has(book.id)) {
      return false;
    }

    if (filters.genre !== 'All' && book.genre !== filters.genre) {
      return false;
    }

    const isCheckedOut = loanedIds.has(book.id);
    if (filters.availability === 'available' && isCheckedOut) {
      return false;
    }
    if (filters.availability === 'checked-out' && !isCheckedOut) {
      return false;
    }

    if (normalizedQuery.length > 0) {
      const haystack = `${book.title} ${book.author} ${book.genre} ${book.isbn} ${book.callNumber}`.toLowerCase();
      if (!haystack.includes(normalizedQuery)) {
        return false;
      }
    }

    return true;
  });

  return [...filtered].sort((a, b) => {
    switch (filters.sort) {
      case 'title-asc':
        return a.title.localeCompare(b.title);
      case 'title-desc':
        return b.title.localeCompare(a.title);
      case 'author-asc':
        return a.author.localeCompare(b.author);
      case 'year-desc':
        return b.year - a.year || a.title.localeCompare(b.title);
      case 'year-asc':
        return a.year - b.year || a.title.localeCompare(b.title);
      case 'call-number-asc':
        return a.callNumber.localeCompare(b.callNumber);
      default:
        return a.title.localeCompare(b.title);
    }
  });
}
