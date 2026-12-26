import { useEffect, useState, type FormEvent } from "react";
import { FolderOpen, Users } from "lucide-react";
import type { Session } from "@supabase/supabase-js";
import { accountHeaders, supabase } from "./supabase";

export type Workspace = { kind:"browser" } | { kind:"personal"; user:string } | { kind:"team"; user:string; id:string };
type Team = { id:string; name:string; owner:boolean };

export function Workspaces({ workspace, onChange, disabled }: {
  workspace:Workspace; onChange:(scope:Workspace)=>void; disabled:boolean;
}) {
  const [session,setSession] = useState<Session | null>(null);
  const [loaded,setLoaded] = useState(false);
  const [email,setEmail] = useState("");
  const [password,setPassword] = useState("");
  const [register,setRegister] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");
  const [teams,setTeams] = useState<Team[]>([]);
  const [teamName,setTeamName] = useState("");
  const [code,setCode] = useState("");
  const [invite,setInvite] = useState("");
  const uid = session?.user.id;
  const selected = workspace.kind === "team" ? teams.find(team=>team.id===workspace.id) : undefined;

  useEffect(() => {
    const {data} = supabase!.auth.onAuthStateChange((_event,next) => {
      setSession(next);
      setLoaded(true);
    });
    return () => data.subscription.unsubscribe();
  },[]);

  useEffect(() => {
    if (!loaded) return;
    setInvite("");
    setTeams([]);
    onChange(uid ? {kind:"personal",user:uid} : {kind:"browser"});
    if (!uid) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const res = await fetch("/api/teams",{headers:await accountHeaders(),signal:controller.signal});
        if (!res.ok) throw new Error();
        const data = await res.json();
        if (!controller.signal.aborted) setTeams(data.teams);
      } catch { if (!controller.signal.aborted) setError("Couldn’t load your teams. Reload the builder to retry."); }
    })();
    return () => controller.abort();
  },[uid,loaded]);

  useEffect(() => { setInvite(""); },[workspace.kind,selected?.id]);

  async function signIn(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(""); setNotice(""); setBusy(true);
    try {
      const credentials = {email:email.trim(),password};
      const result = register
        ? await supabase!.auth.signUp({...credentials,options:{emailRedirectTo:location.origin+"/builder"}})
        : await supabase!.auth.signInWithPassword(credentials);
      if (result.error) throw result.error;
      setPassword("");
      if (register && !result.data.session) setNotice("Check your email for a confirmation link, then return to sign in.");
    } catch { setError(register ? "Couldn’t register. Check your email and use a password of at least 12 characters." : "Couldn’t sign in. Check your email and password."); }
    finally { setBusy(false); }
  }

  async function github() {
    setError("");
    setBusy(true);
    const {error:failure}=await supabase!.auth.signInWithOAuth({provider:"github",options:{redirectTo:location.origin+"/builder"}});
    if (failure) {setError("Couldn’t open GitHub sign-in. Try again.");setBusy(false);}
  }

  async function teamAction(action:string) {
    if (!uid) return;
    setError(""); setNotice(""); setBusy(true);
    try {
      const response = await fetch("/api/teams",{
        method:"POST",headers:{"Content-Type":"application/json",...await accountHeaders()},
        body:JSON.stringify({action,name:teamName,code,teamId:selected?.id}),
      });
      if (response.status===204) {setInvite("");setNotice("Invite code revoked.");return;}
      const data=await response.json().catch(()=>({}));
      if (!response.ok) throw new Error(data.error || "Couldn’t update your team.");
      if (data.teams) setTeams(data.teams);
      if (data.teamId) onChange({kind:"team",user:uid,id:data.teamId});
      if (action==="leave") onChange({kind:"personal",user:uid});
      if (data.invite) setInvite(data.invite);
      if (action==="create") setTeamName("");
      if (action==="join") setCode("");
    } catch (e) {setError(e instanceof Error ? e.message : "Couldn’t update your team.");}
    finally {setBusy(false);}
  }

  const blocked = disabled || busy || !loaded;
  return <details className="panel workspaces">
    <summary><Users size={18} aria-hidden="true" /> Account and teams</summary>
    {!session ? <>
      <p>Sign in to save drafts across devices or join a team.</p>
      {import.meta.env.VITE_SUPABASE_GITHUB === "true" && <button className="button button-outline" type="button" disabled={blocked} onClick={github}>Continue with GitHub</button>}
      <form onSubmit={signIn}>
        <label>Email<input type="email" autoComplete="email" required maxLength={254} value={email} onChange={e=>setEmail(e.target.value)} /></label>
        <label>Password<input type="password" autoComplete={register?"new-password":"current-password"} required minLength={register?12:undefined} maxLength={128}
          value={password} onChange={e=>setPassword(e.target.value)} /></label>
        <button className="button button-outline" disabled={blocked} type="submit">{register?"Create account":"Sign in"}</button>
      </form>
      {import.meta.env.VITE_SUPABASE_EMAIL_SIGNUP === "true" && <button className="mini-button" type="button" disabled={blocked}
        onClick={()=>{setRegister(!register);setError("");setNotice("");}}>{register?"Back to sign in":"Create an email account"}</button>}
    </> : <>
      <p className="account-email">{session.user.email || "Signed in"}</p>
      <label>Draft workspace<select value={workspace.kind==="team"?workspace.id:workspace.kind} disabled={blocked}
        onChange={e=>{
          setInvite("");setError("");setNotice("");
          const value=e.target.value;
          onChange(value==="browser"?{kind:"browser"}:value==="personal"?{kind:"personal",user:uid!}:{kind:"team",user:uid!,id:value});
        }}>
        <option value="personal">Personal drafts</option>
        <option value="browser">This browser</option>
        {teams.map(team=><option key={team.id} value={team.id}>{team.name}</option>)}
      </select></label>
      <p><FolderOpen size={14} aria-hidden="true" /> Save draft writes to the selected workspace. Team members can edit team drafts.</p>
      <form onSubmit={e=>{e.preventDefault();void teamAction("create");}}>
        <label>New team name<input required minLength={2} maxLength={80} value={teamName} onChange={e=>setTeamName(e.target.value)} /></label>
        <button className="mini-button" type="submit" disabled={blocked}>Create team</button>
      </form>
      <form onSubmit={e=>{e.preventDefault();void teamAction("join");}}>
        <label>Team invite code<input required maxLength={32} value={code} onChange={e=>setCode(e.target.value)} /></label>
        <button className="mini-button" type="submit" disabled={blocked}>Join team</button>
      </form>
      {selected?.owner && <div className="invite-controls">
        <button className="mini-button" type="button" disabled={blocked} onClick={()=>void teamAction("invite")}>Generate invite code</button>
        <button className="mini-button" type="button" disabled={blocked} onClick={()=>void teamAction("revoke")}>Revoke invite code</button>
        {invite && <label>Share this code with teammates. It expires in seven days.
          <input aria-label="Generated invite code" readOnly value={invite} onFocus={e=>e.target.select()} />
        </label>}
      </div>}
      {selected && !selected.owner && <button className="mini-button" type="button" disabled={blocked} onClick={()=>{
        if (window.confirm("Leave this team and lose access to its shared drafts?")) void teamAction("leave");
      }}>Leave team</button>}
      <button className="mini-button" type="button" disabled={blocked} onClick={async()=>{
        setBusy(true);setNotice("");setError("");
        const {error:failure}=await supabase!.auth.signOut({scope:"local"});
        if(failure)setError("Couldn’t sign out. Try again.");
        setBusy(false);
      }}>Sign out</button>
    </>}
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
  </details>;
}
