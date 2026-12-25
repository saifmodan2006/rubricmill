import { useRef, useState, type FormEvent } from "react";
import {  ArrowRight, ArrowUpRight, Check, ChevronDown,  FileText, ListChecks, Menu, RotateCw, X } from "lucide-react";
import { defaultFields, makePack, roleNames, roles, type Role } from "./packs";
import { Builder } from "./Builder";

const links = [["#example", "Sample pack"], ["#workflow", "How it works"], ["#pricing", "Pricing"], ["#faq", "FAQ"]] as const;

export function Brand() {
  return <a className="brand" href="/" aria-label="RubricMill home"><img src="/mark.svg" alt="" width="34" height="34" />RubricMill</a>;
}

function Header({ builder }: { builder: boolean }) {
  const [open, setOpen] = useState(false);
  return <header className="header">
    <div className="wrap header-inner">
      <Brand />
      {builder ? <a className="text-link" href="/">Back to overview</a> : <>
        <button className="nav-toggle" type="button" aria-expanded={open} aria-controls="site-nav" aria-label={open ? "Close navigation" : "Open navigation"} onClick={() => setOpen(!open)}>{open ? <X /> : <Menu />}</button>
        <nav id="site-nav" className={open ? "site-nav open" : "site-nav"} aria-label="Main" onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.currentTarget.parentElement?.querySelector<HTMLButtonElement>(".nav-toggle")?.focus();
            setOpen(false);
          }
        }}>
          {links.map(([href, label]) => <a key={href} href={href} onClick={() => setOpen(false)}>{label}</a>)}
          <a className="button button-primary nav-action" href="/builder">Open builder <ArrowUpRight size={16} /></a>
        </nav>
      </>}
    </div>
  </header>;
}

function PackPreview() {
  const [open, setOpen] = useState(false);
  return <button type="button" className="pack-preview" aria-expanded={open}
    onClick={() => setOpen(!open)}>
    <span className="pack-turn">
      <img className="pack-front" aria-hidden={open} width="1140" height="1110" fetchPriority="high"
        src="/pack.webp" alt="Blue folder containing a candidate brief and sample chart" />
      <span className="pack-back" aria-hidden={!open}>
        <span className="preview-meta">Growth Marketing Manager</span>
        <strong>Which number changed your plan most?</strong>
        <span>Look for a link between the rise in social acquisition costs and the experiment they chose.</span>
        <span className="preview-meta">15-minute walkthrough</span>
      </span>
    </span>
    <span className="flip-label"><RotateCw size={16} />{open ? "Back to the brief" : "Flip for a sample question"}</span>
  </button>;
}

function Hero() {
  return <section className="hero wrap">
    <div className="hero-copy">
      <h1>See how candidates <em>think with AI.</em></h1>
      <p className="hero-description">Build a take-home assessment from a job description. Give candidates a realistic task and your team a rubric and a 15-minute interview guide.</p>
      <div className="actions">
        <a href="/builder" className="button button-primary">Build an assessment <ArrowRight size={18} /></a>
        <a href="#example" className="button button-outline"><FileText size={17} /> See a sample</a>
      </div>
    </div>
    <PackPreview />
  </section>;
}

function Example() {
  const [role, setRole] = useState<Role>("Marketing");
  const [view, setView] = useState<"candidate" | "interviewer">("candidate");
  const profile = roles[role];
  const pack = makePack({ ...defaultFields, role, title: profile.title, description: profile.brief });
  return <section id="example" className="example section">
    <div className="wrap">
      <div className="section-intro">
        <h2>Inside an assessment pack</h2>
        <p>Give candidates a clear brief. Give interviewers a shared rubric and questions they can ask everyone.</p>
      </div>
      <div className="sample">
        <div className="sample-controls">
          <label className="select-label">Example role
            <select value={role} onChange={(event) => setRole(event.target.value as Role)}>{roleNames.map((name) => <option key={name}>{name}</option>)}</select>
          </label>
          <div className="segment" aria-label="Document view" role="group">
            <button type="button" aria-pressed={view === "candidate"} onClick={() => setView("candidate")}>Candidate brief</button>
            <button type="button" aria-pressed={view === "interviewer"} onClick={() => setView("interviewer")}>Interviewer guide</button>
          </div>
        </div>
        <div className="sample-grid">
          <div className="sample-input">
            <div className="small-label"><FileText size={16} /> Job description excerpt</div>
            <h3>{profile.title}</h3><p>{profile.brief}</p>
            <a className="text-link" href={`/builder?role=${encodeURIComponent(role)}`}>Adapt this example <ArrowRight size={17} /></a>
          </div>
          <div className="sample-output" aria-live="polite">
            <div className="small-label"><ListChecks size={16} /> {view === "candidate" ? "Candidate brief · 60 minutes" : "Interviewer guide · 15 minutes"}</div>
            <h3>{profile.assignment}</h3>
            {view === "candidate" ? <>
              <p>{pack.scenario}</p>
              <p>{pack.task}</p>
              <details><summary>View example materials <ChevronDown size={16} /></summary>
                <div className="table-scroll" tabIndex={0} role="region" aria-label="Example materials table"><table><thead><tr>{profile.headers.map((cell) => <th key={cell} scope="col">{cell}</th>)}</tr></thead><tbody>{profile.rows.map(([name, ...values]) => <tr key={name}><th scope="row">{name}</th>{values.map((value, index) => <td key={index}>{value}</td>)}</tr>)}</tbody></table></div>
              </details>
              <p className="sample-note"><b>AI policy.</b> {pack.policy}</p>
            </> : <>
              <p><b>Strong:</b> {pack.strong}</p><p><b>Weak:</b> {pack.weak}</p>
              <ol>{pack.questions.split("\n").map((question) => <li key={question}>{question}</li>)}</ol>
            </>}
          </div>
        </div>
      </div>
    </div>
  </section>;
}

const steps = [
  ["Describe the role", "Paste a job description and pick a time limit. Start from a role-specific scenario and sample materials."],
  ["Edit the brief before you send it", "Check the scenario, deliverables, and AI-use policy. Export the candidate brief on its own."],
  ["Ask every candidate the same questions", "Use the scoring anchors and walkthrough to hear what they verified, what they changed, and why."],
];

function Workflow() {
  return <section id="workflow" className="section wrap workflow">
    <div><h2>From job description to debrief.</h2><p>Keep the task short and save the deeper questions for the conversation.</p></div>
    <ol>{steps.map(([title, description], index) => <li key={title}><span aria-hidden="true">{String(index + 1).padStart(2, "0")}</span><div><h3>{title}</h3><p>{description}</p></div></li>)}</ol>
  </section>;
}

const offers = [
  { name: "Single Role", amount: "$49", period: "one-time", source: "single-role", description: "For a team with one open role.", items: ["Editable candidate brief and interviewer guide", "Markdown export and print to PDF"] },
  { name: "Hiring Team", amount: "$199", period: "per month", source: "team", description: "For teams that hire across roles.", items: ["Proposed allowance of 10 packs per month", "Proposed shared role library"] },
];

const faqs = [
  ["What can I use today?", "The builder drafts an editable assessment from your job description. Save a pack to reopen it from this browser, or download it to keep a separate copy."],
  ["Can candidates use AI?", "Yes. The default policy asks candidates to describe how they used AI and checked their work. Candidates who work without AI can explain how they verified their work."],
  ["Does RubricMill score candidates?", "Your interviewers score the work. The guide gives them examples of stronger and weaker answers and questions to use in the walkthrough."],
  ["What happens when I register interest?", "We save your email and the option you chose. The pricing shown is proposed for the pilot. There is no payment at signup."],
];

function Landing() {
  const [source, setSource] = useState("early-access");
  const [status, setStatus] = useState<{ kind: "idle" | "busy" | "error" | "done"; message?: string }>({ kind: "idle" });
  const emailRef = useRef<HTMLInputElement>(null);
  const locked = useRef(false);
  const selected = offers.find((offer) => offer.source === source);
  function selectOffer(value: string) {
    setSource(value);
    if (!locked.current) setStatus({ kind: "idle" });
    requestAnimationFrame(() => emailRef.current?.focus({ preventScroll: true }));
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked.current) return;
    const form = new FormData(event.currentTarget);
    locked.current = true;
    setStatus({ kind: "busy" });
    try {
      const response = await fetch("/api/leads", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: form.get("email"), website: form.get("website"), source }) });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.error || "We couldn’t save your signup. Please try again.");
      }
      setStatus({ kind: "done", message: selected ? `Interest in ${selected.name} saved. No payment taken.` : "You’re on the early-access list." });
      if (emailRef.current) emailRef.current.value = "";
    } catch (error) {
      setStatus({ kind: "error", message: error instanceof Error ? error.message : "Try again in a moment." });
    } finally { locked.current = false; }
  }
  return <>
    <Hero /><Example /><Workflow />
    <section id="pricing" className="pricing section">
      <div className="wrap">
        <div className="section-intro"><h2>Pilot pricing</h2><p>Register interest without a payment. The prices below are proposed.</p></div>
        <div className="offer-grid">{offers.map((offer) => <article key={offer.source} className="offer">
          <h3>{offer.name}</h3><p>{offer.description}</p>
          <div className="price">{offer.amount} <small>{offer.period}</small></div>
          <ul>{offer.items.map((item) => <li key={item}><Check size={17} />{item}</li>)}</ul>
          <a href="#early-access" aria-label={`Register interest in ${offer.name}`} onClick={() => selectOffer(offer.source)} className="button button-outline">Register interest <ArrowRight size={17} /></a>
        </article>)}</div>
      </div>
    </section>
    <section id="faq" className="section wrap workflow faq">
      <div><h2>How the pilot works</h2></div>
      <div>{faqs.map(([question, answer]) => <details key={question}><summary>{question}<ChevronDown size={20} /></summary><p>{answer}</p></details>)}</div>
    </section>
    <section className="join" id="early-access"><div className="wrap join-inner">
      <div><h2>Get RubricMill pilot updates.</h2><p>Hear when pilot packs are available.</p></div>
      <form onSubmit={submit}>
        <label htmlFor="email">{selected ? `Work email · ${selected.name}` : "Work email"}</label>
        <div className="join-fields"><input ref={emailRef} id="email" name="email" type="email" required maxLength={254} placeholder="you@company.com" autoComplete="email" aria-describedby="signup-status" /><button className="button" type="submit" disabled={status.kind === "busy"}>{status.kind === "busy" ? "Saving…" : "Join early access"} <ArrowRight size={17} /></button></div>
        <div className="honeypot" aria-hidden="true"><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
        <p id="signup-status" className="signup-status" role={status.kind === "error" ? "alert" : "status"}>{status.message || "We save your email and the option you select."}</p>
      </form>
    </div></section>
  </>;
}

export function App() {
  const builder = window.location.pathname.replace(/\/$/, "") === "/builder";
  return <>
    <a className="skip" href="#main">Skip to content</a>
    <Header builder={builder} />
    <main id="main">{builder ? <Builder /> : <Landing />}</main>
    <footer className="wrap footer"><Brand /><div><a href="/#example">Sample pack</a><a href="/#faq">FAQ</a></div></footer>
  </>;
}

