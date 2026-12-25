export const roles = {
  Marketing: {
    title: "Growth Marketing Manager",
    assignment: "Diagnose rising acquisition costs",
    brief: "Own paid acquisition and lifecycle email at a 40-person B2B SaaS company. Run channel experiments and report CAC and payback to the founders.",
    scenario: "You’ve joined a B2B SaaS company whose paid acquisition costs are rising. The founders want you to make one cut and choose two experiments for next month.",
    task: "Submit a one-page memo. Diagnose two likely causes, propose two experiments, and name one thing you would pause. Define the number you would watch for each experiment.",
    headers: ["Channel", "Previous CAC", "Current CAC", "Monthly spend"],
    rows: [["Search", "$390", "$460", "$45,000"], ["Social", "$480", "$840", "$30,000"], ["Partners", "$350", "$380", "$10,000"]],
    strong: "Links each decision to a specific number and explains the risk of acting on incomplete attribution data.",
    weak: "Lists generic tactics, repeats the numbers, or gives no threshold for changing course.",
    question: "Which number changed your recommendation most, and why?",
    change: "Attribution overstates social CAC by 25%. What would you revisit first?",
  },
  Engineering: {
    title: "Software Engineer",
    assignment: "Design a reliable retry flow",
    brief: "Build a web application that processes customer imports. Improve reliability, developer workflows, and the way failures are surfaced to support.",
    scenario: "Customer imports occasionally time out and retry after writing partial results. Support has reported duplicate records and empty imports that looked successful.",
    task: "Sketch a retry design and write pseudocode for the write path. Explain how you would handle one partial failure and list two tests that would catch regressions.",
    headers: ["Import", "Result", "Rows written", "Retry"],
    rows: [["A", "Timeout", "38 / 100", "Completed, 38 duplicate"], ["B", "Success", "0 / 100", "None"], ["C", "Timeout", "0 / 50", "Completed"]],
    strong: "Separates retryable failures from permanent failures, explains how writes stay correct, and names observable outcomes for each test.",
    weak: "Adds a retry loop without addressing partial writes or explaining how to identify a completed import.",
    question: "Which failure case shaped your write path?",
    change: "The downstream service does not support atomic writes. How does your design change?",
  },
  Data: {
    title: "Data Analyst",
    assignment: "Find what drove the activation drop",
    brief: "Analyze customer onboarding, define metrics, and share findings with the product team. Work with incomplete event data.",
    scenario: "Activation dropped after an onboarding update. Product wants to know whether behavior changed or tracking broke.",
    task: "Draft a short analysis plan and a query or pseudocode for activation. Use the sample to prioritize two checks and explain what evidence would change your conclusion.",
    headers: ["Cohort", "Signups", "Activation", "Missing device data"],
    rows: [["Before release", "1,000", "48%", "2%"], ["After, desktop", "600", "47%", "2%"], ["After, mobile", "400", "24%", "27%"]],
    strong: "Defines the cohort and time window, distinguishes missing data from behavior, and proposes a check that could disprove the leading explanation.",
    weak: "Reports the headline drop without testing measurement quality or defining the denominator.",
    question: "How would you tell a tracking defect from a behavior change?",
    change: "Missing device data returns to normal but mobile activation stays low. Which check comes next?",
  },
  Product: {
    title: "Product Manager",
    assignment: "Prioritize an onboarding fix",
    brief: "Own onboarding for a self-serve product. Use customer signals and usage data to prioritize changes with a small engineering team.",
    scenario: "You have two weeks of engineering capacity. Three onboarding issues are competing for the next release.",
    task: "Write a one-page decision memo. Pick one problem, explain what you would defer, and define how you would judge the first release.",
    headers: ["Problem", "Reports", "Estimated effort", "Affected users"],
    rows: [["Invite confusion", "29", "3 days", "Team admins"], ["Import timeout", "11", "8 days", "High-volume accounts"], ["Empty dashboard", "20", "5 days", "First-time users"]],
    strong: "Explains who benefits, uses the supplied evidence, and picks a measurable outcome tied to the problem.",
    weak: "Ranks ideas by report count alone or defines success as shipping.",
    question: "Which input mattered most in your prioritization?",
    change: "The import issue now affects a third of paid accounts. What changes in your plan?",
  },
  Design: {
    title: "Product Designer",
    assignment: "Make a failed import recoverable",
    brief: "Design onboarding and data import experiences. Partner with engineering on accessible, understandable interactions.",
    scenario: "People frequently abandon setup when a spreadsheet import fails. They get a generic error and lose their selection.",
    task: "Sketch the first failed state and the recovery path. Show what happens with a fixable error, and explain one accessibility decision.",
    headers: ["Failure", "Frequency", "What the user can do"],
    rows: [["Missing header", "21 cases", "Rename a column"], ["Large file", "8 cases", "Split the file"], ["Expired connection", "5 cases", "Reconnect"]],
    strong: "Shows a recoverable path with useful feedback and preserves what the user already did.",
    weak: "Only replaces the error copy or expects users to redo the full setup.",
    question: "What information belongs beside the error itself?",
    change: "Some users can only use a keyboard. Walk through your recovery flow in order.",
  },
  Operations: {
    title: "Operations Manager",
    assignment: "Reduce a growing support backlog",
    brief: "Own support operations, manage handoffs, and help teams prioritize requests with limited staffing.",
    scenario: "The support backlog has doubled in two weeks. You can reassign one person and change one handoff this month.",
    task: "Write a short triage plan. Choose the first queue to tackle, name one operational change, and define how you would tell if the plan is helping.",
    headers: ["Queue", "Open", "Median age", "Handoff"],
    rows: [["Billing", "36", "4 days", "Finance"], ["General", "53", "1 day", "Support"], ["Technical", "18", "7 days", "Engineering"]],
    strong: "Balances customer impact and queue age, locates a specific handoff problem, and proposes a measurable improvement.",
    weak: "Treats all requests alike or moves effort without describing the impact on other queues.",
    question: "Which queue would you leave alone at first, and why?",
    change: "Engineering cannot take escalations this week. How do you adapt your handoff?",
  },
};

export type Role = keyof typeof roles;
export type Fields = { title: string; role: Role; description: string; minutes: number };
export type Pack = {
  title: string; role?: Role; minutes: number; target: string; scenario: string;
  task: string; policy: string; materials: string; strong: string; weak: string; questions: string;
};
export const roleNames = Object.keys(roles) as Role[];
export const defaultFields: Fields = {
  title: roles.Marketing.title, role: "Marketing", description: roles.Marketing.brief, minutes: 60,
};

export function makePack(fields: Fields): Pack {
  const profile = roles[fields.role];
  const roleFocus = fields.description.split(/\r?\n|(?<=[.!?])\s+/).find((line) => line.trim())?.trim() ?? "";
  return {
    title: fields.title.trim(), role: fields.role, minutes: fields.minutes,
    target: roleFocus.length > 220 ? fields.description.trim().slice(0, 217).trimEnd() + "…" : roleFocus,
    scenario: profile.scenario,
    task: fields.minutes === 30
      ? "Submit a half-page outline. Pick your first action, cite one detail from the materials, and explain how you would check the outcome."
      : profile.task,
    policy: "You may use AI. In two or three lines, tell us how you used it, what you checked, and what you changed. If you worked without AI, describe how you checked your work. Please use only the example materials.",
    materials: [profile.headers.join(" | "), ...profile.rows.map((row) => row.join(" | "))].join("\n"),
    strong: fields.minutes === 30
      ? "Picks one clear action, connects it to a specific detail in the materials, and names a measurable check."
      : profile.strong,
    weak: profile.weak,
    questions: [
      profile.question,
      "What did you verify before submitting, and what would you check next?",
      profile.change,
    ].join("\n"),
  };
}

export function exportPack(pack: Pack, audience: "candidate" | "interviewer") {
  const rows = pack.materials.split("\n").filter(Boolean).map((row) => "| " + row.trim().replace(/^\||\|$/g, "") + " |");
  const divider = rows[0] ? "| " + Array(rows[0].split("|").length - 2).fill("---").join(" | ") + " |" : "";
  const materials = [rows[0], divider, ...rows.slice(1)].filter(Boolean).join("\n");
  const heading = "# " + pack.title;
  if (audience === "candidate") {
    return [heading, pack.minutes + " minutes · Work sample", "## Scenario\n" + pack.scenario, "## Your task\n" + pack.task, "## Example materials\n" + materials, "## AI-use policy\n" + pack.policy].join("\n\n");
  }
  return [heading, "Interviewer guide · 15-minute walkthrough", "## Role focus\n" + pack.target, "## Scoring anchors\n**Strong:** " + pack.strong.replaceAll("\n", "  \n") + "\n\n**Weak:** " + pack.weak.replaceAll("\n", "  \n"), "## Walkthrough\n" + pack.questions.split("\n").filter((line) => line.trim()).map((line, index) => (index + 1) + ". " + line).join("\n")].join("\n\n");
}
