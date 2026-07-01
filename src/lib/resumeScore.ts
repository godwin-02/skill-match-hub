// Global ATS resume quality scorer.
// Evaluates the raw resume text across 6 dimensions (100 pts total).
// Fully client-side — no API call needed.

export interface ResumeScoreResult {
  ats_score: number;           // 0–100
  grade: "A" | "B" | "C" | "D" | "F";
  breakdown: {
    contact: number;           // 0–10
    skills: number;            // 0–25
    education: number;         // 0–15
    experience: number;        // 0–25
    structure: number;         // 0–15
    impact: number;            // 0–10
  };
  suggestions: string[];
  strengths: string[];
}

// ── Keyword lists ────────────────────────────────────────────────────────────
const TECH_SKILLS = [
  "javascript","typescript","python","java","react","node","sql","html","css",
  "git","docker","aws","linux","mongodb","postgresql","mysql","redis","graphql",
  "rest","api","machine learning","deep learning","tensorflow","pytorch","excel",
  "figma","c++","c#","kotlin","swift","flutter","angular","vue","svelte",
  "spring","django","flask","express","next","tailwind","kubernetes","ci/cd",
  "azure","gcp","firebase","supabase","webpack","vite","jest","cypress",
  "pandas","numpy","scikit","opencv","nlp","llm","tableau","power bi",
  "android","ios","react native","selenium","postman","jira","agile","scrum",
];

const EDUCATION_KEYWORDS = [
  "bachelor","master","phd","b.tech","m.tech","bsc","msc","mba","degree",
  "university","college","institute","iit","nit","bits","engineering","science",
  "computer","information","technology","gpa","cgpa","grade","graduated",
  "major","minor","coursework","thesis","dissertation",
];

const EXPERIENCE_KEYWORDS = [
  "experience","worked","developed","built","designed","implemented","led",
  "managed","created","deployed","maintained","optimized","collaborated",
  "intern","internship","engineer","developer","analyst","consultant",
  "years","months","company","startup","project","team","client","full-time",
  "part-time","contract","freelance","remote",
];

const STRUCTURE_MARKERS = [
  "education","experience","skills","projects","summary","objective",
  "achievements","certifications","awards","contact","profile","about",
  "work history","employment","technical skills","professional experience",
  "personal projects","open source","volunteer","languages","interests",
];

const IMPACT_KEYWORDS = [
  "achieved","improved","increased","reduced","delivered","launched",
  "automated","scaled","optimized","architected","mentored","led","owned",
  "drove","built","shipped","integrated","migrated","performance","efficiency",
  "impact","result","metric","percent","%","revenue","cost","time","users",
  "customers","growth","saved","generated","boosted","accelerated",
];

const CONTACT_PATTERNS = [
  /@[a-z0-9.-]+\.[a-z]{2,}/i,           // email
  /\+?[\d\s\-().]{10,}/,                 // phone
  /github\.com\//i,                      // github
  /linkedin\.com\//i,                    // linkedin
  /portfolio|website|blog/i,             // portfolio
];

function countMatches(text: string, keywords: string[]): number {
  const lower = text.toLowerCase();
  return keywords.filter((k) => lower.includes(k)).length;
}

function countPatterns(text: string, patterns: RegExp[]): number {
  return patterns.filter((p) => p.test(text)).length;
}

function getGrade(score: number): "A" | "B" | "C" | "D" | "F" {
  if (score >= 85) return "A";
  if (score >= 70) return "B";
  if (score >= 55) return "C";
  if (score >= 40) return "D";
  return "F";
}

// ── Scorer ───────────────────────────────────────────────────────────────────
export function scoreResume(resumeText: string): ResumeScoreResult {
  const text = resumeText.trim();
  const suggestions: string[] = [];
  const strengths: string[] = [];

  if (!text || text.length < 100) {
    return {
      ats_score: 0,
      grade: "F",
      breakdown: { contact: 0, skills: 0, education: 0, experience: 0, structure: 0, impact: 0 },
      suggestions: ["Upload a resume with at least a few sections to get your ATS score."],
      strengths: [],
    };
  }

  const wordCount = text.split(/\s+/).length;

  // ── 1. Contact Info (0–10) ────────────────────────────────────────────────
  const contactMatches = countPatterns(text, CONTACT_PATTERNS);
  const contactScore = Math.min(10, contactMatches * 2);
  if (contactScore >= 8) strengths.push("Contact information is complete");
  else if (contactScore < 4) suggestions.push("Add email, phone, LinkedIn, and GitHub to your contact section.");
  else suggestions.push("Add your LinkedIn profile and GitHub/portfolio link.");

  // ── 2. Skills (0–25) ──────────────────────────────────────────────────────
  const skillMatches = countMatches(text, TECH_SKILLS);
  const skillScore = Math.min(25, Math.round((skillMatches / 8) * 25));
  if (skillScore >= 20) strengths.push(`Strong technical skills section (${skillMatches} technologies found)`);
  else if (skillScore < 10) suggestions.push("Add a dedicated Skills section listing 8+ specific technologies, languages, and tools.");
  else suggestions.push(`You have ${skillMatches} skills detected — aim for 10+ to improve ATS ranking.`);

  // ── 3. Education (0–15) ───────────────────────────────────────────────────
  const eduMatches = countMatches(text, EDUCATION_KEYWORDS);
  const educationScore = Math.min(15, Math.round((eduMatches / 4) * 15));
  if (educationScore >= 12) strengths.push("Education section is well-detailed");
  else if (educationScore < 6) suggestions.push("Include your degree, institution, graduation year, and GPA/CGPA.");
  else suggestions.push("Add relevant coursework, GPA, or academic achievements to strengthen Education.");

  // ── 4. Experience (0–25) ──────────────────────────────────────────────────
  const expMatches = countMatches(text, EXPERIENCE_KEYWORDS);
  // Bonus for longer resumes (more content = more experience described)
  const lengthBonus = Math.min(5, Math.floor(wordCount / 150));
  const experienceScore = Math.min(25, Math.round((expMatches / 7) * 20) + lengthBonus);
  if (experienceScore >= 20) strengths.push("Experience section is comprehensive");
  else if (experienceScore < 8) suggestions.push("Add work experience or internships with company names, roles, dates, and responsibilities.");
  else suggestions.push("Expand each role with 3–5 bullet points describing your responsibilities and achievements.");

  // ── 5. Structure (0–15) ───────────────────────────────────────────────────
  const structureMatches = countMatches(text, STRUCTURE_MARKERS);
  const structureScore = Math.min(15, Math.round((structureMatches / 4) * 15));
  if (structureScore >= 12) strengths.push("Resume has clear, ATS-friendly section structure");
  else if (structureScore < 6) suggestions.push("Use clear section headings: Summary, Skills, Experience, Education, Projects.");
  else suggestions.push("Add a Projects section and a professional Summary at the top of your resume.");

  // ── 6. Impact / Keywords (0–10) ───────────────────────────────────────────
  const impactMatches = countMatches(text, IMPACT_KEYWORDS);
  const impactScore = Math.min(10, Math.round((impactMatches / 6) * 10));
  if (impactScore >= 8) strengths.push("Strong use of action verbs and quantified achievements");
  else if (impactScore < 4) suggestions.push("Use impact-driven language: 'Reduced load time by 40%', 'Led a team of 5 engineers'.");
  else suggestions.push("Quantify more achievements with numbers, percentages, or business outcomes.");

  const ats_score = contactScore + skillScore + educationScore + experienceScore + structureScore + impactScore;
  const grade = getGrade(ats_score);

  if (ats_score >= 85 && suggestions.length === 0) {
    suggestions.push("Excellent resume! Tailor your skills section to each specific job's required skills for best results.");
  }

  return {
    ats_score,
    grade,
    breakdown: {
      contact: contactScore,
      skills: skillScore,
      education: educationScore,
      experience: experienceScore,
      structure: structureScore,
      impact: impactScore,
    },
    suggestions,
    strengths,
  };
}
