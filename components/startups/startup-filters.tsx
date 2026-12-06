"use client";

import { Search, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";

interface StartupFiltersProps {
  initialQuery: string;
  initialIndustry: string;
  initialLocation: string;
  industries: string[];
  locations: string[];
}

export function StartupFilters({
  initialQuery,
  initialIndustry,
  initialLocation,
  industries,
  locations,
}: StartupFiltersProps) {
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);
  const [industry, setIndustry] = useState(initialIndustry);
  const [location, setLocation] = useState(initialLocation);

  function applyFilters(nextQuery: string, nextIndustry: string, nextLocation: string) {
    const params = new URLSearchParams();
    if (nextQuery.trim()) params.set("q", nextQuery.trim());
    if (nextIndustry) params.set("industry", nextIndustry);
    if (nextLocation) params.set("location", nextLocation);
    const qs = params.toString();
    router.push(qs ? `/startups?${qs}` : "/startups");
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    applyFilters(query, industry, location);
  }

  function handleReset() {
    setQuery("");
    setIndustry("");
    setLocation("");
    router.push("/startups");
  }

  const hasFilters = Boolean(query.trim() || industry || location);

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-3 rounded-xl border bg-card p-4 sm:flex-row sm:items-center"
    >
      <div className="relative flex-1">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search startups by name..."
          aria-label="Search startups by name"
          className="h-9 w-full rounded-lg border border-input bg-background pr-3 pl-9 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        />
      </div>

      <select
        value={industry}
        onChange={(e) => {
          const val = e.target.value;
          setIndustry(val);
          applyFilters(query, val, location);
        }}
        aria-label="Filter by industry"
        className="h-9 rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 sm:w-48"
      >
        <option value="">All industries</option>
        {industries.map((item) => (
          <option key={item} value={item}>
            {item}
          </option>
        ))}
      </select>

      <select
        value={location}
        onChange={(e) => {
          const val = e.target.value;
          setLocation(val);
          applyFilters(query, industry, val);
        }}
        aria-label="Filter by location"
        className="h-9 rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 sm:w-52"
      >
        <option value="">All locations</option>
        {locations.map((item) => (
          <option key={item} value={item}>
            {item}
          </option>
        ))}
      </select>

      <div className="flex items-center gap-2">
        <Button type="submit" size="sm">
          Search
        </Button>
        {hasFilters && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleReset}
            className="gap-1 text-muted-foreground"
          >
            <X className="size-3.5" />
            <span>Reset</span>
          </Button>
        )}
      </div>
    </form>
  );
}
