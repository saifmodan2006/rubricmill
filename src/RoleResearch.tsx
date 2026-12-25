import { useState, type FormEvent } from "react";
import { ArrowUpRight, LoaderCircle, Search } from "lucide-react";

type Source = { title: string; url: string; domain: string; excerpt: string };

export function RoleResearch() {
  const [role, setRole] = useState("");
  const [searchedRole, setSearchedRole] = useState("");
  const [sources, setSources] = useState<Source[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = role.trim();
    if (busy || query.length < 3) return;
    setBusy(true);
    setError("");
    setSearchedRole("");
    setSources([]);
    try {
      const response = await fetch("/api/research", {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify({role: query}),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "Couldn’t find sources. Try again.");
        return;
      }
      setSources(data.sources);
      setSearchedRole(query);
    } catch {
      setError("Couldn’t reach role research. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return <details className="panel role-research">
    <summary><Search size={18} aria-hidden="true" /> Research a job role</summary>
    <form onSubmit={search}>
      <label htmlFor="research-role">Job title</label>
      <input id="research-role" placeholder="e.g. Warehouse supervisor" maxLength={100} minLength={3} required
        value={role} onChange={event => setRole(event.target.value)} disabled={busy} aria-describedby="research-help" />
      <p id="research-help">Find public sources on duties and skills. Only the title you enter is sent to Exa.</p>
      <button className="button button-outline" type="submit" disabled={busy || role.trim().length < 3}>
        {busy ? <><LoaderCircle className="spin" size={16} aria-hidden="true" /> Searching…</> : "Find sources"}
      </button>
    </form>
    {error && <p role="alert">{error}</p>}
    <p role="status">{searchedRole && (sources.length ? `${sources.length} sources for ${searchedRole}` : `No sources found for ${searchedRole}.`)}</p>
    {sources.length > 0 && <ul aria-label="Role research sources">
      {sources.map(source => <li key={source.url}>
        <small>{source.domain}</small>
        <a href={source.url} target="_blank" rel="noopener noreferrer">
          {source.title} <ArrowUpRight size={14} aria-hidden="true" />
        </a>
        {source.excerpt && <p>{source.excerpt}</p>}
      </li>)}
    </ul>}
  </details>;
}
