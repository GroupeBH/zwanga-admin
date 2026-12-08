/** Identical filters for the paginated list and the unpaginated export. */
export function bookingListFilters(status?: string, search?: string) {
  return {
    ...(status && status !== "all" ? { status } : {}),
    ...(search?.trim() ? { search: search.trim() } : {}),
  };
}
