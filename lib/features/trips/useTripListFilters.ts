"use client";

import { useEffect, useState } from "react";
import type { TripLifecycleStatus } from "../admin/types";

export function useTripListFilters() {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState({
    page: 1,
    search: "",
    lifecycleStatus: "all" as TripLifecycleStatus | "all",
  });
  const normalizedSearch = search.trim();

  useEffect(() => {
    if (normalizedSearch === query.search) return;
    const timer = setTimeout(() => {
      // Commit the search and page atomically: no request for an old page with
      // the new search. A status change during the debounce remains preserved.
      setQuery((current) => ({ ...current, page: 1, search: normalizedSearch }));
    }, 350);
    return () => clearTimeout(timer);
  }, [normalizedSearch, query.search]);

  return {
    query,
    search,
    setSearch,
    isSearchPending: normalizedSearch !== query.search,
    setStatusFilter: (lifecycleStatus: TripLifecycleStatus | "all") =>
      setQuery({ page: 1, lifecycleStatus, search: normalizedSearch }),
    setPage: (page: number) => setQuery((current) => ({ ...current, page })),
  };
}
