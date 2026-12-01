import type { Firestore, Query, QueryDocumentSnapshot } from "firebase-admin/firestore";

export interface QuizQueryResult {
  docs: QueryDocumentSnapshot[];
}

export function extractQuizOptions(data: Record<string, any>): string[] {
  if (Array.isArray(data.options)) {
    return data.options.map((opt) => String(opt ?? ""));
  }
  return [data.option1, data.option2, data.option3, data.option4]
    .filter(Boolean)
    .map((opt) => String(opt));
}

/**
 * Shared query builder used by both getQuizQuestions and submitQuiz so
 * grading, total count, and presented questions always match the exact same set.
 */
export async function querySafeQuizDocs(
  db: Firestore,
  options: { category?: string; targetOrg: string }
): Promise<QueryDocumentSnapshot[]> {
  const { category, targetOrg } = options;
  let query: Query = db.collection("quizzes");

  if (targetOrg !== "mslb-main") {
    query = query.where("organization_id", "==", targetOrg);
  }
  if (category && category.trim().length > 0) {
    query = query.where("category", "==", category.trim());
  }

  // Shared ceiling of 60 questions across fetch and submission
  query = query.limit(60);

  const snapshot = await query.get();
  return snapshot.docs.filter((docSnap) => {
    const data = docSnap.data();
    if (targetOrg === "mslb-main") {
      const docOrg = data.organization_id;
      if (docOrg && docOrg !== "mslb-main") {
        return false;
      }
    }
    const questionText = String(data.question ?? "");
    const opts = extractQuizOptions(data);
    return questionText.length > 0 && opts.length >= 2;
  });
}

const HIJRI_MONTHS_NORMALIZED: Record<string, string> = {
  "Dhuʻl-Qiʻdah": "Zul Qidah",
  "Dhu’l-Qi’dah": "Zul Qidah",
  "Dhuʻl-Hijjah": "Zul Hijjah",
  "Dhu’l-Hijjah": "Zul Hijjah",
  "Dhu al-Hijjah": "Zul Hijjah",
  "Rabiʻ I": "Rabi al-Awwal",
  "Rabi’ I": "Rabi al-Awwal",
  "Rabiʻ II": "Rabi al-Thani",
  "Rabi’ II": "Rabi al-Thani",
};

const HIJRI_FALLBACK_MONTHS = [
  "Muharram",
  "Safar",
  "Rabi al-Awwal",
  "Rabi al-Thani",
  "Jumada al-Awwal",
  "Jumada al-Thani",
  "Rajab",
  "Sha'ban",
  "Ramadan",
  "Shawwal",
  "Zul Qidah",
  "Zul Hijjah",
];

function computeTabularHijriDate(date: Date): string {
  // Kuwaiti / tabular Islamic calendar arithmetic fallback when ICU locale is unavailable
  const day = date.getUTCDate();
  const month = date.getUTCMonth() + 1;
  const year = date.getUTCFullYear();
  let m = month;
  let y = year;
  if (m < 3) {
    y -= 1;
    m += 12;
  }
  const a = Math.floor(y / 100);
  const b = 2 - a + Math.floor(a / 4);
  const jd =
    Math.floor(365.25 * (y + 4716)) +
    Math.floor(30.6001 * (m + 1)) +
    day +
    b -
    1524;

  const l = jd - 1948440 + 10632;
  const n = Math.floor((l - 1) / 10631);
  const l1 = l - 10631 * n + 354;
  const j =
    Math.floor((10985 - l1) / 5316) * Math.floor((50 * l1) / 17719) +
    Math.floor(l1 / 5670) * Math.floor((43 * l1) / 15238);
  const l2 =
    l1 -
    Math.floor((30 - j) / 15) * Math.floor((17719 * j) / 50) -
    Math.floor(j / 16) * Math.floor((15238 * j) / 43) +
    29;
  const hMonth = Math.floor((24 * l2) / 709);
  const hDay = l2 - Math.floor((709 * hMonth) / 24);
  const hYear = 30 * n + j - 30;
  const monthName = HIJRI_FALLBACK_MONTHS[Math.max(0, Math.min(11, hMonth - 1))];
  return `${hDay} ${monthName} ${hYear} AH`;
}

export function formatHijriDate(date: Date = new Date()): string {
  try {
    const raw = new Intl.DateTimeFormat("en-TN-u-ca-islamic", {
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(date);
    if (raw && /\d/.test(raw) && !raw.includes("NaN")) {
      return Object.entries(HIJRI_MONTHS_NORMALIZED).reduce(
        (acc, [from, to]) => acc.replace(from, to),
        raw
      );
    }
  } catch {
    // Fall through to tabular Islamic calculation below
  }
  return computeTabularHijriDate(date);
}

export function maskStudentName(fullName: string): string {
  const clean = String(fullName || "").trim();
  if (!clean) return "Student (Protected)";
  const firstToken = clean.split(/\s+/)[0];
  return `${firstToken} (محفوظ)`;
}

export function buildNeutralExplanation(correctAnswer: string): string {
  if (correctAnswer) {
    return `Recorded answer for this question: "${correctAnswer}".`;
  }
  return "No explanation was provided for this question.";
}
