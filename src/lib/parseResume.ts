// Client-side resume parser — no API key, instant, accurate.
// Uses multi-pass heuristics: section detection → field extraction → cleaning.

export interface ParsedResume {
  name: string;
  email: string;
  phone: string;
  location: string;
  headline: string;
  bio: string;          // professional summary / objective
  skills: string[];
  education: string;
  experience: string;   // raw experience section text
  projects: string[];
  linkedin: string;
  github: string;
  portfolio: string;
}

// ── Text utilities ────────────────────────────────────────────────────────────
const clean = (s: string) => s.replace(/\s+/g, " ").trim();
const toLines = (text: string) =>
  text.split(/\r?\n/).map(clean).filter(Boolean);

/** Extract the text block under a section heading, stopping at the next heading. */
function extractSection(text: string, headingRe: RegExp, stopRe: RegExp): string {
  const lower = text.toLowerCase();
  const start = lower.search(headingRe);
  if (start === -1) return "";
  const rest = text.slice(start);
  const stop = rest.toLowerCase().search(stopRe);
  return stop === -1 ? rest : rest.slice(0, stop);
}

/** Title-case a single word. */
const titleCase = (w: string) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();

// ── Normalise a skill string ──────────────────────────────────────────────────
function normaliseSkill(raw: string): string {
  const s = clean(raw);
  const CASING: Record<string, string> = {
    "javascript": "JavaScript", "typescript": "TypeScript", "python": "Python",
    "java": "Java", "c++": "C++", "c#": "C#", "go": "Go", "rust": "Rust",
    "kotlin": "Kotlin", "swift": "Swift", "php": "PHP", "ruby": "Ruby",
    "react": "React", "vue": "Vue.js", "angular": "Angular", "svelte": "Svelte",
    "next.js": "Next.js", "nuxt": "Nuxt.js", "node.js": "Node.js",
    "express": "Express", "fastapi": "FastAPI", "django": "Django",
    "flask": "Flask", "spring": "Spring Boot", "laravel": "Laravel",
    "html": "HTML", "css": "CSS", "sass": "Sass", "tailwind": "Tailwind CSS",
    "bootstrap": "Bootstrap", "material ui": "Material UI",
    "sql": "SQL", "mysql": "MySQL", "postgresql": "PostgreSQL",
    "mongodb": "MongoDB", "redis": "Redis", "firebase": "Firebase",
    "supabase": "Supabase", "sqlite": "SQLite", "oracle": "Oracle DB",
    "aws": "AWS", "gcp": "GCP", "azure": "Azure", "docker": "Docker",
    "kubernetes": "Kubernetes", "terraform": "Terraform", "git": "Git",
    "linux": "Linux", "bash": "Bash", "rest": "REST API", "graphql": "GraphQL",
    "grpc": "gRPC", "websocket": "WebSocket", "ci/cd": "CI/CD",
    "github actions": "GitHub Actions", "jenkins": "Jenkins",
    "machine learning": "Machine Learning", "deep learning": "Deep Learning",
    "tensorflow": "TensorFlow", "pytorch": "PyTorch",
    "scikit-learn": "Scikit-learn", "pandas": "Pandas", "numpy": "NumPy",
    "opencv": "OpenCV", "nlp": "NLP", "llm": "LLM",
    "figma": "Figma", "photoshop": "Photoshop", "illustrator": "Illustrator",
    "excel": "Excel", "tableau": "Tableau", "power bi": "Power BI",
    "android": "Android", "ios": "iOS", "flutter": "Flutter",
    "react native": "React Native", "swift ui": "SwiftUI",
    "selenium": "Selenium", "jest": "Jest", "pytest": "Pytest",
    "junit": "JUnit", "cypress": "Cypress", "playwright": "Playwright",
    "postman": "Postman", "jira": "Jira", "confluence": "Confluence",
    "agile": "Agile", "scrum": "Scrum",
  };
  const key = s.toLowerCase();
  return CASING[key] ?? s.split(/\s+/).map(titleCase).join(" ");
}

// ── Deduplicate + normalise skills array ──────────────────────────────────────
export function mergeSkills(existing: string[], incoming: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const s of [...existing, ...incoming]) {
    const n = normaliseSkill(s);
    const key = n.toLowerCase();
    if (n && !seen.has(key)) { seen.add(key); result.push(n); }
  }
  return result;
}

// ── Comprehensive skill keyword list ─────────────────────────────────────────
const SKILL_PATTERNS: [RegExp, string][] = [
  [/\bjavascript\b|\bjs\b/i, "JavaScript"],
  [/\btypescript\b|\bts\b/i, "TypeScript"],
  [/\bpython\b/i, "Python"],
  [/\bjava\b(?!script)/i, "Java"],
  [/\bc\+\+\b|\bcpp\b/i, "C++"],
  [/\bc#\b|\bcsharp\b/i, "C#"],
  [/\bgo(?:lang)?\b/i, "Go"],
  [/\brust\b/i, "Rust"],
  [/\bkotlin\b/i, "Kotlin"],
  [/\bswift\b(?! ui)/i, "Swift"],
  [/\bphp\b/i, "PHP"],
  [/\bruby\b/i, "Ruby"],
  [/\bscala\b/i, "Scala"],
  [/\bmatlab\b/i, "MATLAB"],
  [/\breact(?:\.js)?\b/i, "React"],
  [/\bvue(?:\.js)?\b/i, "Vue.js"],
  [/\bangular\b/i, "Angular"],
  [/\bsvelte\b/i, "Svelte"],
  [/\bnext(?:\.js)?\b/i, "Next.js"],
  [/\bnuxt(?:\.js)?\b/i, "Nuxt.js"],
  [/\bhtml5?\b/i, "HTML"],
  [/\bcss3?\b/i, "CSS"],
  [/\bsass\b|\bscss\b/i, "Sass"],
  [/\btailwind\b/i, "Tailwind CSS"],
  [/\bbootstrap\b/i, "Bootstrap"],
  [/\bmaterial.?ui\b|\bmui\b/i, "Material UI"],
  [/\bjquery\b/i, "jQuery"],
  [/\bnode(?:\.js)?\b/i, "Node.js"],
  [/\bexpress(?:\.js)?\b/i, "Express"],
  [/\bfastapi\b/i, "FastAPI"],
  [/\bdjango\b/i, "Django"],
  [/\bflask\b/i, "Flask"],
  [/\bspring(?:\s*boot)?\b/i, "Spring Boot"],
  [/\blaravel\b/i, "Laravel"],
  [/\brails\b|\bruby on rails\b/i, "Ruby on Rails"],
  [/\basp\.net\b/i, "ASP.NET"],
  [/\bnestjs\b/i, "NestJS"],
  [/\bsql\b(?! server)/i, "SQL"],
  [/\bmysql\b/i, "MySQL"],
  [/\bpostgres(?:ql)?\b/i, "PostgreSQL"],
  [/\bmongodb\b/i, "MongoDB"],
  [/\bredis\b/i, "Redis"],
  [/\bfirebase\b/i, "Firebase"],
  [/\bsupabase\b/i, "Supabase"],
  [/\bsqlite\b/i, "SQLite"],
  [/\boracle\b/i, "Oracle DB"],
  [/\bcassandra\b/i, "Cassandra"],
  [/\belasticsearch\b/i, "Elasticsearch"],
  [/\baws\b|\bamazon web services\b/i, "AWS"],
  [/\bgcp\b|\bgoogle cloud\b/i, "GCP"],
  [/\bazure\b/i, "Azure"],
  [/\bdocker\b/i, "Docker"],
  [/\bkubernetes\b|\bk8s\b/i, "Kubernetes"],
  [/\bterraform\b/i, "Terraform"],
  [/\bci\/cd\b|\bcontinuous integration\b/i, "CI/CD"],
  [/\bgithub actions\b/i, "GitHub Actions"],
  [/\bjenkins\b/i, "Jenkins"],
  [/\bgit\b/i, "Git"],
  [/\blinux\b/i, "Linux"],
  [/\bbash\b|\bshell script/i, "Bash"],
  [/\brest(?:ful)?\s*api\b/i, "REST API"],
  [/\bgraphql\b/i, "GraphQL"],
  [/\bgrpc\b/i, "gRPC"],
  [/\bwebsocket\b/i, "WebSocket"],
  [/\bmachine learning\b|\bml\b(?= |,)/i, "Machine Learning"],
  [/\bdeep learning\b/i, "Deep Learning"],
  [/\btensorflow\b/i, "TensorFlow"],
  [/\bpytorch\b/i, "PyTorch"],
  [/\bscikit.?learn\b/i, "Scikit-learn"],
  [/\bpandas\b/i, "Pandas"],
  [/\bnumpy\b/i, "NumPy"],
  [/\bopencv\b/i, "OpenCV"],
  [/\bnlp\b|\bnatural language processing\b/i, "NLP"],
  [/\bllm\b|\blarge language model/i, "LLM"],
  [/\bfigma\b/i, "Figma"],
  [/\bphotoshop\b/i, "Photoshop"],
  [/\billustrator\b/i, "Illustrator"],
  [/\btableau\b/i, "Tableau"],
  [/\bpower bi\b/i, "Power BI"],
  [/\bexcel\b/i, "Excel"],
  [/\bandroid\b/i, "Android"],
  [/\bios\b(?= |,|\n)/i, "iOS"],
  [/\bflutter\b/i, "Flutter"],
  [/\breact native\b/i, "React Native"],
  [/\bswiftui\b|\bswift ui\b/i, "SwiftUI"],
  [/\bselenium\b/i, "Selenium"],
  [/\bjest\b/i, "Jest"],
  [/\bpytest\b/i, "Pytest"],
  [/\bjunit\b/i, "JUnit"],
  [/\bcypress\b/i, "Cypress"],
  [/\bplaywright\b/i, "Playwright"],
  [/\bpostman\b/i, "Postman"],
  [/\bjira\b/i, "Jira"],
  [/\bagile\b/i, "Agile"],
  [/\bscrum\b/i, "Scrum"],
];

function extractSkills(text: string): string[] {
  const found = new Map<string, string>();
  for (const [re, label] of SKILL_PATTERNS) {
    if (re.test(text)) found.set(label.toLowerCase(), label);
  }
  return [...found.values()];
}

// ── Comma/pipe/bullet separated skills from a skills section ─────────────────
function extractSkillsFromSection(section: string): string[] {
  const lines = toLines(section).slice(1); // skip heading
  const skills: string[] = [];

  for (const line of lines) {
    // Split by common delimiters
    const parts = line
      .split(/[,|•·\t]/)
      .map((p) => p.replace(/^[\-\*\s]+/, "").trim())
      .filter((p) => p.length >= 2 && p.length <= 40);

    for (const part of parts) {
      // Skip lines that look like section headings or dates
      if (/^\d{4}/.test(part) || /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i.test(part)) continue;
      skills.push(part);
    }
  }

  // Also run pattern matching on the whole section
  const patternSkills = extractSkills(section);
  return mergeSkills(skills, patternSkills);
}

// ── Section heading regexes ───────────────────────────────────────────────────
const SEC = {
  edu:      /\b(?:education|academic(?:s)?|qualification|degree|university|college)\b/i,
  exp:      /\b(?:experience|employment|work history|career|professional background|work experience)\b/i,
  proj:     /\b(?:projects?|portfolio|personal projects?|academic projects?|key projects?)\b/i,
  skills:   /\b(?:skills?|technical skills?|core competencies|technologies|competencies|proficiencies)\b/i,
  summary:  /\b(?:summary|objective|profile|about me|professional summary|career objective|overview)\b/i,
  certif:   /\b(?:certif(?:ications?|icates?)|credentials?|licenses?|accreditations?)\b/i,
  langs:    /\b(?:languages?|language proficiency)\b/i,
  achieve:  /\b(?:achievements?|awards?|honors?|accomplishments?|recognitions?)\b/i,
};

// Generic "stop at next section" pattern
const NEXT_SEC = /\b(?:education|experience|skills?|projects?|certif|awards?|achieve|languages?|interests?|references?|publications?|volunteer|hobbies)\b/i;

// ── Main parser ───────────────────────────────────────────────────────────────
export function parseResume(rawText: string): ParsedResume {
  const text = rawText.replace(/\r\n/g, "\n").replace(/[ \t]+/g, " ");
  const ls = toLines(text);

  // ── Name ─────────────────────────────────────────────────────────────────
  let name = "";
  for (const l of ls.slice(0, 8)) {
    if (/[@|http|www|\d{4}]/.test(l)) continue;
    if (/resume|curriculum|cv\b/i.test(l)) continue;
    const words = l.split(/\s+/);
    if (words.length >= 2 && words.length <= 5 &&
        words.every((w) => /^[A-Za-z][A-Za-z.'-]*$/.test(w))) {
      name = words.map(titleCase).join(" ");
      break;
    }
  }

  // ── Email ─────────────────────────────────────────────────────────────────
  const emailMatch = text.match(/[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}/);
  const email = emailMatch ? clean(emailMatch[0]) : "";

  // ── Phone ─────────────────────────────────────────────────────────────────
  const phoneRe = /(?:\+?\d{1,3}[\s\-.]?)?(?:\(?\d{2,4}\)?[\s\-.]?)?\d{3,4}[\s\-.]?\d{4}/;
  const phoneMatch = text.match(phoneRe);
  const phone = phoneMatch ? clean(phoneMatch[0]) : "";

  // ── Location ──────────────────────────────────────────────────────────────
  let location = "";
  const locRe = /\b([A-Z][a-z]{2,}(?:\s[A-Z][a-z]+)*),\s*([A-Z][a-z]{2,}(?:\s[A-Z][a-z]+)*)\b/;
  const locMatch = text.match(locRe);
  if (locMatch) {
    const months = /jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec/i;
    if (!months.test(locMatch[1])) location = locMatch[0];
  }
  if (!location) {
    const labelMatch = text.match(/(?:address|location|city)\s*[:\-]\s*([^\n,]{3,60})/i);
    if (labelMatch) location = clean(labelMatch[1]);
  }

  // ── LinkedIn ──────────────────────────────────────────────────────────────
  let linkedin = "";
  const liRe = /(?:linkedin\.com\/in\/|linkedin\.com\/pub\/)([A-Za-z0-9\-_%]+)/i;
  const liMatch = text.match(liRe);
  if (liMatch) {
    linkedin = `https://linkedin.com/in/${liMatch[1]}`;
  } else {
    const liLabel = text.match(/linkedin\s*[:\-]\s*(https?:\/\/[^\s]+|[A-Za-z0-9\-_%]+)/i);
    if (liLabel) linkedin = liLabel[1].startsWith("http") ? liLabel[1] : `https://linkedin.com/in/${liLabel[1]}`;
  }

  // ── GitHub ────────────────────────────────────────────────────────────────
  let github = "";
  const ghRe = /(?:github\.com\/)([A-Za-z0-9\-_]+)/i;
  const ghMatch = text.match(ghRe);
  if (ghMatch) {
    github = `https://github.com/${ghMatch[1]}`;
  } else {
    const ghLabel = text.match(/github\s*[:\-]\s*(https?:\/\/[^\s]+|[A-Za-z0-9\-_]+)/i);
    if (ghLabel) github = ghLabel[1].startsWith("http") ? ghLabel[1] : `https://github.com/${ghLabel[1]}`;
  }

  // ── Portfolio / Website ───────────────────────────────────────────────────
  let portfolio = "";
  // Match explicit portfolio/website label first
  const portLabel = text.match(/(?:portfolio|website|web)\s*[:\-]\s*(https?:\/\/[^\s]+)/i);
  if (portLabel) {
    portfolio = portLabel[1];
  } else {
    // Find any https URL that's NOT linkedin or github
    const urlMatches = [...text.matchAll(/https?:\/\/(?!linkedin\.com|github\.com)[^\s,;)>'"]{5,60}/gi)];
    if (urlMatches.length > 0) portfolio = urlMatches[0][0];
  }

  // ── Skills ────────────────────────────────────────────────────────────────
  const skillsSection = extractSection(text, SEC.skills, NEXT_SEC);
  let skills: string[];
  if (skillsSection) {
    skills = extractSkillsFromSection(skillsSection);
  } else {
    skills = extractSkills(text);
  }

  // ── Professional Summary / Bio ────────────────────────────────────────────
  let bio = "";
  const summarySection = extractSection(text, SEC.summary, NEXT_SEC);
  if (summarySection) {
    const summaryLines = toLines(summarySection)
      .slice(1)
      .filter((l) => l.length > 20);
    if (summaryLines.length > 0) {
      // Take up to 3 lines as the bio/summary
      bio = summaryLines.slice(0, 3).join(" ").slice(0, 500);
    }
  }

  // ── Headline ──────────────────────────────────────────────────────────────
  let headline = "";
  // If we have a summary, use its first sentence as headline
  if (bio) {
    const firstSentence = bio.split(/[.!?]/)[0];
    if (firstSentence && firstSentence.length > 10 && firstSentence.length <= 120) {
      headline = firstSentence.trim();
    }
  }
  // Fallback: role title pattern
  if (!headline) {
    const roleRe = /(?:software|frontend|back.?end|full.?stack|data|ml|devops|mobile|web|ui\/ux|product|cloud|security)\s+(?:engineer|developer|architect|analyst|scientist|designer|manager|lead)[^\n]{0,50}/i;
    const roleMatch = text.match(roleRe);
    if (roleMatch) headline = clean(roleMatch[0]).slice(0, 120);
  }
  // Fallback: second non-trivial line
  if (!headline) {
    const candidate = ls.find((l, i) => i > 0 && i < 6 && l.length > 10 && l.length < 100 &&
      !l.includes("@") && !/^\d/.test(l) && !/resume|cv\b/i.test(l) &&
      !/^https?:\/\//.test(l));
    if (candidate) headline = candidate;
  }

  // ── Education ─────────────────────────────────────────────────────────────
  let education = "";
  const eduSection = extractSection(text, SEC.edu, NEXT_SEC);
  if (eduSection) {
    const eduLines = toLines(eduSection)
      .slice(1)
      .filter((l) => l.length > 5 && !/^[•\-*]$/.test(l))
      .slice(0, 4);
    education = clean(eduLines.join(" · ")).slice(0, 250);
  }
  if (!education) {
    const degRe = /(?:b\.?\s*tech|m\.?\s*tech|b\.?\s*e|m\.?\s*e|bsc|msc|mba|phd|b\.?sc|m\.?sc|bachelor|master|diploma)[^.\n]{0,120}/i;
    const degMatch = text.match(degRe);
    if (degMatch) education = clean(degMatch[0]).slice(0, 250);
  }

  // ── Experience ────────────────────────────────────────────────────────────
  let experience = "";
  const expSection = extractSection(text, SEC.exp, NEXT_SEC);
  if (expSection) {
    const expLines = toLines(expSection)
      .slice(1)
      .filter((l) => l.length > 8)
      .slice(0, 6);
    experience = clean(expLines.join(" ")).slice(0, 500);
  }
  if (!experience) {
    const yearRe = /(?:20\d{2}|19\d{2})\s*[-–]\s*(?:20\d{2}|present|current)/gi;
    const yearMatches = [...text.matchAll(yearRe)];
    if (yearMatches.length > 0) experience = `${yearMatches.length} role(s) detected`;
  }

  // ── Projects ──────────────────────────────────────────────────────────────
  const projects: string[] = [];
  const projSection = extractSection(text, SEC.proj, NEXT_SEC);
  if (projSection) {
    toLines(projSection)
      .slice(1)
      .filter((l) => {
        if (l.length < 8 || l.length > 200) return false;
        if (/^[•\-*|]$/.test(l)) return false;
        if (/^https?:\/\//.test(l)) return false;
        if (/^\d{4}/.test(l)) return false;
        return true;
      })
      .slice(0, 6)
      .forEach((l) => projects.push(clean(l.replace(/^[•\-*]\s*/, ""))));
  }

  return {
    name:      clean(name),
    email:     clean(email),
    phone:     clean(phone),
    location:  clean(location),
    headline:  clean(headline).slice(0, 150),
    bio:       clean(bio),
    skills:    mergeSkills([], skills),
    education: clean(education),
    experience: clean(experience),
    projects:  projects.map(clean).filter(Boolean),
    linkedin:  clean(linkedin),
    github:    clean(github),
    portfolio: clean(portfolio),
  };
}
