import { Dictation } from "./Dictation";
import { RoleResearch, type ResearchSource } from "./RoleResearch";
import { Workspaces, type Workspace } from "./Workspaces";
import { accountHeaders, supabase } from "./supabase";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowRight, Clipboard, FileDown, Clock3, FileText, FolderOpen, ListChecks, MessageSquareText, LoaderCircle, Printer, Save, Trash2 } from "lucide-react";
import { defaultFields, makePack, exportPack, roleNames, roles, type Fields, type Pack, type Role } from "./packs";
import { deviceReady, devicePack } from "./device";

type Input = Pick<Fields, "description" | "minutes">;
type Saved = { id: string; pack: Pack; fields: Input; version?:number };
type Audience = "candidate" | "interviewer";
const hosted = import.meta.env.VITE_HOSTED === "true";
const storageKey = "rubricmill:drafts:v1";
const editing = {
  candidate: [["scenario", "Scenario"], ["task", "Candidate task"], ["materials", "Example materials (separate columns with |)"], ["policy", "AI-use policy"]],
  interviewer: [["target", "Role focus"], ["strong", "Rubric · Strong evidence"], ["weak", "Rubric · Weak evidence"], ["questions", "Walkthrough questions (one per line)"]],
} as const;

function readLibrary(): Saved[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(storageKey) || "[]");
    return Array.isArray(stored) ? stored.filter((item): item is Saved =>
      typeof item?.id === "string" && typeof item.pack?.title === "string" && typeof item.fields?.description === "string") : [];
  } catch { return []; }
}

function initialFields(): Input {
  const requested = new URLSearchParams(location.search).get("role");
  if (roleNames.some((role) => role === requested)) {
    const role = requested as Role;
    return { minutes: 60, description: roles[role].title + "\n" + roles[role].brief };
  }
  return { minutes: 60, description: "" };
}

export function Builder() {
  const [fields, setFields] = useState(initialFields);
  const [workspace, setWorkspace] = useState<Workspace>({kind:"browser"});
  const workspaceRef = useRef(workspace);
  const [research, setResearch] = useState<ResearchSource[]>([]);
  const [pack, setPack] = useState<Pack | null>(null);
  const [packFields, setPackFields] = useState<Input>(fields);
  const [audience, setAudience] = useState<Audience>("candidate");
  const [library, setLibrary] = useState<Saved[]>(() => hosted ? [] : readLibrary());
  const [syncing, setSyncing] = useState(hosted);
  const [syncError, setSyncError] = useState("");
  const [dictating, setDictating] = useState(false);
  const [provider, setProvider] = useState(hosted ? "checking" : "OpenAI");
  const unavailable = provider === "offline" || provider === "checking";
  const exampleRole = roleNames.find(role => role === new URLSearchParams(location.search).get("role")) ?? defaultFields.role;
  useEffect(() => {
    if (hosted) void sync("GET");
  }, []);
  const [active, setActive] = useState<string | null>(null);
  const [version, setVersion] = useState<number>();
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef<AbortController | null>(null);
  const output = useRef<HTMLHeadingElement>(null);

  function focusOutput() {
    requestAnimationFrame(() => {
      const heading = output.current;
      heading?.focus({ preventScroll: true });
      heading?.scrollIntoView({ block: "start" });
    });
  }

  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || dictating || syncing || unavailable) return;
    if (fields.description.trim().length < 30) {
      setError("Add a few more details about the responsibilities (at least 30 characters).");
      return;
    }
    if (pack && !window.confirm("Replace the current assessment? Unsaved edits will be lost.")) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const findings = research.map(({title, excerpt}) => ({title, excerpt}));
      let result: Pack;
      if (provider === "device") {
        result = await devicePack(fields.description, fields.minutes, controller.signal, findings);
      } else {
        const response = await fetch("/api/assessment", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify(findings.length ? {...fields, findings} : fields),
        });
        const data = await response.json();
        if (!response.ok) {
          setError(data.error || "Generation failed. Please try again.");
          return;
        }
        result = data;
      }
      setPack(result);
      setPackFields(fields);
      setActive(null);
      setVersion(undefined);
      setAudience("candidate");
      setNotice("AI draft ready. Check the details before sharing.");
      focusOutput();
    } catch {
      if (!controller.signal.aborted) setError(provider === "device" ? "The browser model couldn’t complete this pack. Try a shorter description." : "Couldn’t reach the builder. Check your connection and retry.");
    } finally {
      pending.current = null;
      setBusy(false);
    }
  }

  function persist(next: Saved[], message: string) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setLibrary(next);
      setNotice(message);
      return true;
    } catch {
      setNotice("This browser couldn’t save the draft. Download a copy to keep it.");
      return false;
    }
  }

  async function sync(method: "GET" | "PUT" | "DELETE", item?: Saved) {
    const scope = workspaceRef.current;
    setSyncing(true);
    setSyncError("");
    try {
      const auth = scope.kind === "browser" ? undefined : await accountHeaders();
      const response = await fetch(scope.kind === "team" ? "/api/drafts?team=" + encodeURIComponent(scope.id) : "/api/drafts", {
        method, headers: {"Content-Type":"application/json",...auth},
        body: item && JSON.stringify(method === "PUT" ? item : {id:item.id,version:item.version}),
      });
      if (workspaceRef.current !== scope) return;
      if (method === "GET") {
        const online = response.headers.get("X-Generation") || "offline";
        setProvider(online === "offline" && await deviceReady() ? "device" : online);
      }
      if (!response.ok) {
        const data = await response.json().catch(()=>({}));
        throw new Error(data.error || "Couldn’t sync the library. Try again. You can still download a copy.");
      }
      const list = await response.json();
      if (workspaceRef.current !== scope) return;
      if (!Array.isArray(list)) throw new Error();
      setLibrary(list);
      if (method === "PUT" && item) {
        setActive(item.id);
        setVersion(list.find((entry:Saved)=>entry.id===item.id)?.version);
        setNotice(scope.kind === "team" ? "Draft saved to your team library." : "Draft saved to your private library.");
      }
      if (method === "DELETE" && item?.id === active) setActive(null);
    } catch (cause) {
      if (workspaceRef.current !== scope) return;
      if (method === "GET") setProvider(current => current === "checking" ? "offline" : current);
      setSyncError(cause instanceof Error && cause.message || "Couldn’t sync the library. Try again.");
    } finally { if (workspaceRef.current === scope) setSyncing(false); }
  }

  function changeWorkspace(scope: Workspace) {
    const previous = workspaceRef.current;
    if (previous.kind === scope.kind &&
      (previous.kind === "browser" || (scope.kind !== "browser" && previous.user === scope.user &&
        (previous.kind !== "team" || (scope.kind === "team" && previous.id === scope.id))))) return;
    if (previous.kind !== "browser" && (scope.kind === "browser" || scope.user !== previous.user)) {
      pending.current?.abort();
      setPack(null);
      setFields(initialFields());
      setResearch([]);
    }
    workspaceRef.current = scope;
    setWorkspace(scope);
    setLibrary([]);
    setActive(null);
    setVersion(undefined);
    setNotice("");
    void sync("GET");
  }

  function save(copy = false) {
    if (!pack) return;
    const id = !copy && active || crypto.randomUUID();
    if (hosted) return void sync("PUT", { id, pack, fields: packFields, version:copy ? undefined : version });
    if (persist([{ id, pack, fields: packFields }, ...library.filter((item) => item.id !== id)], "Draft saved in this browser.")) setActive(id);
  }

  function load(item: Saved) {
    setPack(item.pack);
    setError("");
    setFields({ description: item.fields.description, minutes: item.fields.minutes });
    setPackFields(item.fields);
    setResearch([]);
    setActive(item.id);
    setVersion(item.version);
    setAudience("candidate");
    setNotice("Saved draft opened.");
    focusOutput();
  }

  async function copy() {
    if (!pack) return;
    try {
      await navigator.clipboard.writeText(exportPack(pack, audience));
      setNotice("Markdown copied.");
    } catch { setNotice("Clipboard access is unavailable. Use Download instead."); }
  }

  function download() {
    if (!pack) return;
    const url = URL.createObjectURL(new Blob([exportPack(pack, audience)], { type: "text/markdown;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = (pack.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "assessment") + "-" + audience + ".md";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setNotice("Markdown download started.");
  }

  return <div className="wrap builder">
    <div className="builder-intro">
      <h1>Assessment <em>builder</em></h1>
      <p>Paste a job description to create a role-specific take-home and interview guide.</p>
    </div>
    <div className="builder-grid">
      <div className="builder-sidebar">
        <form className="builder-form panel" onSubmit={generate}>
          <div className="panel-heading">
            <label htmlFor="job">Job description</label>
            <button type="button" disabled={busy || dictating} className="mini-button" onClick={() => {
              setFields({ ...fields, description: defaultFields.title + "\n" + defaultFields.description });
              setResearch([]);
              setError("");
            }}>Load sample</button>
          </div>
          <textarea id="job" required disabled={busy || dictating} maxLength={12000} rows={8} value={fields.description}
            onChange={(event) => { setFields({ ...fields, description: event.target.value }); setError(""); }}
            placeholder="Paste the role, responsibilities, and experience you’re looking for…" />
          <div className="count">{fields.description.length.toLocaleString()} / 12,000</div>
          {hosted && <Dictation disabled={busy} onBusy={setDictating} append={text => {
            setFields(current => ({ ...current, description: [current.description, text].filter(Boolean).join("\n") }));
            setError("");
          }} />}
          <fieldset disabled={busy || dictating}>
            <legend><Clock3 size={16} /> Candidate time limit</legend>
            <div className="times">{[30, 45, 60, 90].map(minutes =>
              <button type="button" key={minutes} aria-pressed={fields.minutes === minutes}
                onClick={() => setFields({ ...fields, minutes })}>{minutes} min</button>)}</div>
          </fieldset>
          <button className="button button-primary" disabled={busy || dictating || syncing || unavailable} type="submit">
            {busy ? <><LoaderCircle className="spin" size={18} /> Generating assessment…</> :
              <>{pack ? "Regenerate assessment" : "Generate assessment"} <ArrowRight size={18} /></>}
          </button>
          {research.length > 0 && <p className="research-count">{research.length} research {research.length === 1 ? "finding" : "findings"} selected for generation.</p>}
          {busy && <button type="button" className="mini-button cancel" onClick={() => pending.current?.abort()}>Cancel generation</button>}
          {error && <p role="alert">{error}</p>}
          <p className="privacy">{provider === "offline" ? "Cloud generation is unavailable. Edit a sample pack or use a browser with a ready on-device model." : provider === "checking" ? "Checking AI availability…" : provider === "device" ? "Generation runs on this device. Saving uploads your description and pack." : "Generation sends the description to " + provider + ". Omit confidential details."}</p>
        </form>
        {hosted && <RoleResearch selected={research} setSelected={setResearch} locked={busy} />}
        {hosted && supabase && <Workspaces workspace={workspace} onChange={changeWorkspace} disabled={busy || syncing} />}
        <div className="panel library">
          <h2><FolderOpen size={18} /> Saved drafts</h2>
          {syncError && <p role="alert">{syncError} <button type="button" className="mini-button" onClick={() => sync("GET")}>Reload library</button></p>}
          {hosted && <p>{workspace.kind === "browser" ? "Cloud drafts are linked to this browser for up to a year. Clearing cookies removes access." :
            workspace.kind === "team" ? "Members of the selected team can open and edit these drafts." : "Personal drafts follow your account across devices."}</p>}
          {syncing ? <p>Syncing drafts…</p> : library.length === 0 ? <p>{!syncError && "No saved drafts yet."}</p> : <ul>{library.map((item) => <li key={item.id}>
            <button type="button" className="mini-button" disabled={busy || dictating || syncing} onClick={() => load(item)}>{item.pack.title}</button>
            <button type="button" className="icon-button" aria-label={`Remove ${item.pack.title}`} onClick={() => {
              if (!window.confirm("Remove this saved draft?")) return;
              if (hosted) return void sync("DELETE", item);
              if (persist(library.filter((entry) => entry.id !== item.id), "Saved draft removed.") && active === item.id) setActive(null);
            }}><Trash2 size={17} /></button>
          </li>)}</ul>}
        </div>
      </div>
      <section className={pack && !busy ? "panel pack-panel" : "panel pack-panel waiting"} aria-labelledby="pack-heading">
        <div className="panel-heading"><h2 id="pack-heading" ref={output} tabIndex={-1}>Assessment pack</h2>{pack && !busy && <button className="mini-button" type="button" disabled={syncing || !pack.title.trim()} onClick={()=>save()}><Save size={16} /> Save draft</button>}</div>
        <p className="builder-notice" role="status">{notice}</p>
        {pack && !busy ? <>
          <div className="segment" role="group" aria-label="Document to edit">
            <button type="button" aria-pressed={audience === "candidate"} onClick={() => setAudience("candidate")}>Candidate brief</button>
            <button type="button" aria-pressed={audience === "interviewer"} onClick={() => setAudience("interviewer")}>Interviewer guide</button>
          </div>
          <label className="pack-title">Pack title<input value={pack.title} maxLength={100} onChange={(event) => setPack({ ...pack, title: event.target.value })} /></label>
          <div className="editor-fields">{editing[audience].map(([key, label]) => <label key={key}>{label}<textarea rows={Math.min(16, pack[key].split("\n").reduce((sum, line) => sum + Math.ceil(line.length / 60) + 1, 1))} value={pack[key]} onChange={(event) => setPack({ ...pack, [key]: event.target.value })} /></label>)}</div>
          <div className="export-actions">
            {workspace.kind !== "browser" && active && <button className="button button-outline" type="button" disabled={syncing || !pack.title.trim()} onClick={()=>save(true)}>Save a copy</button>}
            <button className="button button-outline" type="button" onClick={copy}><Clipboard size={17} /> Copy Markdown</button>
            <button className="button button-outline" type="button" onClick={download}><FileDown size={17} /> Download</button>
            <button className="button button-outline" type="button" onClick={() => window.print()}><Printer size={17} /> Print / PDF</button>
          </div>
        </> : <div className="empty-pack">
          <img src="/pack.webp" alt="" width="1140" height="1110" className={busy ? "working" : ""} />
          <h3 aria-live="polite">{busy ? "Writing your assessment…" : "What’s in your pack"}</h3>
          <ul>
            <li><FileText />Candidate brief and materials</li>
            <li><ListChecks />Scoring rubric with examples</li>
            <li><MessageSquareText />15-minute interview guide</li>
          </ul>
          {!busy && <button className="button button-outline" type="button" disabled={dictating} onClick={() => {
            const profile = roles[exampleRole];
            const sample = {role:exampleRole, title:profile.title, description:profile.brief, minutes:fields.minutes};
            setPack(makePack(sample));
            setPackFields({description:profile.title + "\n" + profile.brief, minutes:fields.minutes});
            setActive(null);
            setVersion(undefined);
            setNotice("Sample pack · Your job description was not used.");
            setError("");
            focusOutput();
          }}>Edit {exampleRole.toLowerCase()} sample</button>}
        </div>}
      </section>
    </div>
    {pack && <article className="print-pack">
      <h1>{pack.title}</h1>
      <p>{audience === "candidate" ? pack.minutes + " minutes · Candidate brief" : "15 minutes · Interviewer guide"}</p>
      {editing[audience].map(([key, label]) => <section key={key}><h2>{label.split(" (")[0]}</h2><p>{pack[key]}</p></section>)}
    </article>}
  </div>;
}


