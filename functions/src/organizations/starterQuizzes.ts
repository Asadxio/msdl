/**
 * Starter Islamic Quiz Pack for newly created Madrasas on SUFFAH.
 * Uses exact category identifiers from `frontend/constants/quizCategories.ts`
 * so newly registered institutions have populated quizzes on Day 1.
 */
export interface StarterQuizSeed {
  category: string;
  question: string;
  options: [string, string, string, string];
  correct_answer: string;
  explanation: string;
  difficulty: "easy" | "medium";
}

export const STARTER_ISLAMIC_QUIZZES: StarterQuizSeed[] = [
  // Wudu (3)
  {
    category: "Wudu",
    question: "How many Farz (obligatory) acts are there in Wudu?",
    options: ["3", "4", "5", "6"],
    correct_answer: "4",
    explanation:
      "The 4 Farz acts of Wudu mentioned in Surah Al-Ma'idah (5:6) are: washing the face, washing both arms up to the elbows, doing Masah of a quarter of the head, and washing both feet including the ankles.",
    difficulty: "easy",
  },
  {
    category: "Wudu",
    question: "Which part of the head is obligatory (Farz) to wipe during Masah in Wudu (Hanafi Fiqh)?",
    options: ["One-fourth (1/4) of the head", "Entire head twice", "Only the forehead", "Behind the ears only"],
    correct_answer: "One-fourth (1/4) of the head",
    explanation: "Wiping at least one-fourth of the head fulfills the Farz of Masah, while wiping the entire head is Sunnah.",
    difficulty: "medium",
  },
  {
    category: "Wudu",
    question: "Which of the following is Sunnah at the beginning of Wudu?",
    options: ["Saying Bismillah and washing hands up to the wrists", "Washing the ankles only", "Facing Qibla only after finishing", "Reciting Surah Al-Fatiha aloud"],
    correct_answer: "Saying Bismillah and washing hands up to the wrists",
    explanation: "Beginning with the Niyyah, reciting Bismillah, using Miswak, and washing both hands up to the wrists three times are emphasized Sunnahs of Wudu.",
    difficulty: "easy",
  },

  // Namaz ke Farz (3)
  {
    category: "Namaz ke Farz",
    question: "What is the opening Takbeer that begins Salah called?",
    options: ["Takbeer-e-Tahrima", "Tasmee", "Tahmeed", "Tashahhud"],
    correct_answer: "Takbeer-e-Tahrima",
    explanation: "Saying Allahu Akbar at the start of Salah is Takbeer-e-Tahrima, one of the internal Farz acts (Arkan) of Salah.",
    difficulty: "easy",
  },
  {
    category: "Namaz ke Farz",
    question: "Standing upright during obligatory Salah when physically able is called:",
    options: ["Qiyam", "Ruku", "Sajdah", "Qa'dah"],
    correct_answer: "Qiyam",
    explanation: "Qiyam (standing upright) is an obligatory pillar (Farz) of Salah for those who are physically able to stand.",
    difficulty: "easy",
  },
  {
    category: "Namaz ke Farz",
    question: "How many Rak'at are Fard (obligatory) in Maghrib Salah?",
    options: ["2 Rak'at", "3 Rak'at", "4 Rak'at", "5 Rak'at"],
    correct_answer: "3 Rak'at",
    explanation: "Maghrib has 3 Fard Rak'at followed by 2 Sunnah Mu'akkadah and 2 Nafl.",
    difficulty: "easy",
  },

  // Roza (3)
  {
    category: "Roza",
    question: "In which month of the Islamic Hijri calendar is fasting obligatory upon Muslims?",
    options: ["Sha'ban", "Ramadan", "Shawwal", "Dhul-Hijjah"],
    correct_answer: "Ramadan",
    explanation: "Fasting the entire month of Ramadan is one of the five pillars of Islam, prescribed in Surah Al-Baqarah (2:183-185).",
    difficulty: "easy",
  },
  {
    category: "Roza",
    question: "What is the blessed pre-dawn meal eaten before Subh Sadiq called?",
    options: ["Iftar", "Suhoor (Sehri)", "Walima", "Aqiqah"],
    correct_answer: "Suhoor (Sehri)",
    explanation: "The Prophet Muhammad (peace be upon him) said: 'Take Suhoor, for indeed in Suhoor there is blessing.' (Bukhari & Muslim)",
    difficulty: "easy",
  },
  {
    category: "Roza",
    question: "What should a fasting person keep in mind if they accidentally eat or drink out of complete forgetfulness?",
    options: ["Their fast remains valid and should be completed", "They must pay Kaffarah immediately", "Their fast breaks permanently", "They must skip Salah that day"],
    correct_answer: "Their fast remains valid and should be completed",
    explanation: "Eating or drinking purely out of forgetfulness does not break the fast; as soon as one remembers, they should stop and complete their fast.",
    difficulty: "medium",
  },

  // Azan (3)
  {
    category: "Azan",
    question: "Who was the first Muazzin (caller to Salah) in Islam?",
    options: ["Hazrat Bilal ibn Rabah (RA)", "Hazrat Abu Bakr (RA)", "Hazrat Umar ibn al-Khattab (RA)", "Hazrat Salman Farsi (RA)"],
    correct_answer: "Hazrat Bilal ibn Rabah (RA)",
    explanation: "Hazrat Bilal ibn Rabah (RA) was appointed by the Prophet (peace be upon him) as the first Muazzin of Islam.",
    difficulty: "easy",
  },
  {
    category: "Azan",
    question: "What response is Sunnah when the Muazzin says 'Hayya alas-Salah' or 'Hayya alal-Falah'?",
    options: ["La hawla wa la quwwata illa billah", "Alhamdulillah", "Allahu Akbar", "Ameen"],
    correct_answer: "La hawla wa la quwwata illa billah",
    explanation: "When hearing the call to prayer and prosperity, one responds with 'La hawla wa la quwwata illa billah' (There is no strength or power except with Allah).",
    difficulty: "medium",
  },
  {
    category: "Azan",
    question: "Which special phrase is added in the Fajr Azan after 'Hayya alal-Falah'?",
    options: ["As-salatu khayrum minan-nawm", "Qad qamatis-salah", "SubhanAllahi wa bihamdihi", "Astaghfirullah al-Azim"],
    correct_answer: "As-salatu khayrum minan-nawm",
    explanation: "Saying 'As-salatu khayrum minan-nawm' (Prayer is better than sleep) twice in Fajr Azan is known as Tathweeb.",
    difficulty: "easy",
  },

  // Walidain ke Huqooq (3)
  {
    category: "Walidain ke Huqooq",
    question: "In the Qur'an (Surah Al-Isra 17:23), what word are children forbidden from even saying to their parents in annoyance?",
    options: ["Uff (even a mild sigh of displeasure)", "Salam", "Marhaba", "Shukriya"],
    correct_answer: "Uff (even a mild sigh of displeasure)",
    explanation: "Allah commands treating parents with excellence and forbids uttering even 'Uff' or speaking harshly to them.",
    difficulty: "easy",
  },
  {
    category: "Walidain ke Huqooq",
    question: "According to the Hadith of Abu Hurayrah (RA), who did the Prophet (peace be upon him) mention three times as most deserving of good companionship?",
    options: ["One's mother", "One's neighbor", "One's business partner", "One's distant cousin"],
    correct_answer: "One's mother",
    explanation: "The Prophet (peace be upon him) answered 'Your mother' three times, and then 'Your father' on the fourth time.",
    difficulty: "easy",
  },
  {
    category: "Walidain ke Huqooq",
    question: "Which Qur'anic Du'a is taught in Surah Al-Isra (17:24) for parents?",
    options: ["Rabbir-hamhuma kama rabbayani sagheera", "Rabbana atina fid-dunya hasanah", "Rabbi zidni ilma", "HasbunAllahu wa ni'mal wakeel"],
    correct_answer: "Rabbir-hamhuma kama rabbayani sagheera",
    explanation: "'My Lord, have mercy upon them as they raised me when I was small' is the Qur'anic supplication for both parents.",
    difficulty: "easy",
  },
];
