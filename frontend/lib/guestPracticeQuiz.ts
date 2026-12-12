export interface GuestPracticeQuestion {
  id: string;
  category: 'Wudu & Taharat' | 'Salah & Azan' | 'Roza & Zakat' | 'Quran & Seerah';
  question: string;
  options: [string, string, string, string];
  correctAnswer: string;
  explanation: string;
}

export const GUEST_QUIZ_CATEGORIES = [
  'All',
  'Wudu & Taharat',
  'Salah & Azan',
  'Roza & Zakat',
  'Quran & Seerah',
] as const;

export const GUEST_PRACTICE_QUESTIONS: GuestPracticeQuestion[] = [
  // Wudu & Taharat
  {
    id: 'gp_w1',
    category: 'Wudu & Taharat',
    question: 'How many Farz (obligatory) acts are there in Wudu?',
    options: ['3', '4', '5', '6'],
    correctAnswer: '4',
    explanation:
      'In Surah Al-Ma’idah (5:6), Allah commands 4 Farz acts in Wudu: washing the face, washing arms up to elbows, wiping one-fourth of the head, and washing both feet including ankles.',
  },
  {
    id: 'gp_w2',
    category: 'Wudu & Taharat',
    question: 'When water is unavailable or harmful due to illness, which purification replaces Wudu or Ghusl?',
    options: ['Tayammum', 'Masah al-Khuffayn', 'Istinja', 'Sajda Sahw'],
    correctAnswer: 'Tayammum',
    explanation: 'Tayammum (dry purification using clean earth/dust) is permitted in Islam when clean water is unavailable or medically harmful.',
  },
  {
    id: 'gp_w3',
    category: 'Wudu & Taharat',
    question: 'How many Farz (obligatory) acts are there in Ghusl (Hanafi Fiqh)?',
    options: ['2', '3', '4', '5'],
    correctAnswer: '3',
    explanation: 'The 3 Farz of Ghusl are: rinsing the mouth thoroughly, rinsing the nostrils, and pouring water over the entire body without leaving a dry spot.',
  },
  {
    id: 'gp_w4',
    category: 'Wudu & Taharat',
    question: 'Which Sunnah at the start of Wudu was strongly emphasized by the Prophet (peace be upon him) to clean the teeth?',
    options: ['Miswak', 'Kohl', 'Henna', 'Tasmee'],
    correctAnswer: 'Miswak',
    explanation: 'Using the Miswak before Wudu and Salah is a beloved Sunnah with immense reward.',
  },

  // Salah & Azan
  {
    id: 'gp_s1',
    category: 'Salah & Azan',
    question: 'What is the opening Takbeer that begins Salah called?',
    options: ['Takbeer-e-Tahrima', 'Tasmee', 'Tahmeed', 'Qiyam'],
    correctAnswer: 'Takbeer-e-Tahrima',
    explanation: 'Saying Allahu Akbar to enter Salah is Takbeer-e-Tahrima, one of the core pillars of Salah.',
  },
  {
    id: 'gp_s2',
    category: 'Salah & Azan',
    question: 'How many Fard Rak‘at are in Maghrib Salah?',
    options: ['2', '3', '4', '5'],
    correctAnswer: '3',
    explanation: 'Maghrib consists of 3 Fard Rak‘at followed by 2 Sunnah Mu’akkadah and 2 Nafl.',
  },
  {
    id: 'gp_s3',
    category: 'Salah & Azan',
    question: 'Who was the first Muazzin (caller to Salah) in Islam?',
    options: ['Hazrat Bilal ibn Rabah (RA)', 'Hazrat Abu Bakr (RA)', 'Hazrat Umar (RA)', 'Hazrat Zayd ibn Harithah (RA)'],
    correctAnswer: 'Hazrat Bilal ibn Rabah (RA)',
    explanation: 'Hazrat Bilal (RA) was chosen by the Prophet Muhammad (peace be upon him) as the first Muazzin of Islam.',
  },
  {
    id: 'gp_s4',
    category: 'Salah & Azan',
    question: 'Which prostration is performed at the end of Salah to make up for a missed Wajib act?',
    options: ['Sajda Tilawat', 'Sajda Sahw', 'Sajda Shukr', 'Ruku'],
    correctAnswer: 'Sajda Sahw',
    explanation: 'Sajda Sahw (prostration of forgetfulness) compensates for unintentionally missing or delaying a Wajib act in Salah.',
  },
  {
    id: 'gp_s5',
    category: 'Salah & Azan',
    question: 'Which phrase is added exclusively in the Fajr Azan?',
    options: ['As-salatu khayrum minan-nawm', 'Qad qamatis-salah', 'Allahu Akbar', 'La ilaha illallah'],
    correctAnswer: 'As-salatu khayrum minan-nawm',
    explanation: 'As-salatu khayrum minan-nawm ("Prayer is better than sleep") is recited in the Fajr Azan.',
  },

  // Roza & Zakat
  {
    id: 'gp_r1',
    category: 'Roza & Zakat',
    question: 'What is the blessed pre-dawn meal eaten before Subh Sadiq called?',
    options: ['Suhoor (Sehri)', 'Iftar', 'Walima', 'Fidyah'],
    correctAnswer: 'Suhoor (Sehri)',
    explanation: 'The Prophet (peace be upon him) said: "Take Suhoor, for indeed in Suhoor there is blessing." (Sahih al-Bukhari)',
  },
  {
    id: 'gp_r2',
    category: 'Roza & Zakat',
    question: 'What happens if a fasting person eats or drinks purely out of complete forgetfulness?',
    options: [
      'Their fast remains valid and should be completed',
      'Their fast breaks immediately',
      'They must pay Kaffarah of 60 days',
      'They must leave Salah that day',
    ],
    correctAnswer: 'Their fast remains valid and should be completed',
    explanation: 'Eating or drinking strictly out of forgetfulness does not nullify the fast; stop immediately upon remembering and continue fasting.',
  },
  {
    id: 'gp_r3',
    category: 'Roza & Zakat',
    question: 'What percentage of eligible savings/wealth is paid annually as Zakat once Nisab is held for a lunar year?',
    options: ['1%', '2.5%', '5%', '10%'],
    correctAnswer: '2.5%',
    explanation: 'The standard rate of Zakat on gold, silver, cash, and business inventory held above Nisab for one lunar year (Hawl) is 2.5%.',
  },
  {
    id: 'gp_r4',
    category: 'Roza & Zakat',
    question: 'In which Islamic month is Sadaqat-ul-Fitr due before the Eid prayer?',
    options: ['Rajab', 'Sha‘ban', 'Ramadan / Eid-ul-Fitr', 'Muharram'],
    correctAnswer: 'Ramadan / Eid-ul-Fitr',
    explanation: 'Sadaqat-ul-Fitr purifies the fasting person and helps the poor celebrate Eid-ul-Fitr joyfully.',
  },

  // Quran & Seerah
  {
    id: 'gp_q1',
    category: 'Quran & Seerah',
    question: 'How many Surahs (chapters) are there in the Holy Qur’an?',
    options: ['110', '112', '114', '120'],
    correctAnswer: '114',
    explanation: 'The Holy Qur’an contains 114 Surahs beginning with Surah Al-Fatiha and ending with Surah An-Nas.',
  },
  {
    id: 'gp_q2',
    category: 'Quran & Seerah',
    question: 'Which Surah is known as the "Heart of the Qur’an" in Islamic tradition?',
    options: ['Surah Al-Fatiha', 'Surah Yaseen', 'Surah Al-Ikhlas', 'Surah Al-Mulk'],
    correctAnswer: 'Surah Yaseen',
    explanation: 'Surah Yaseen (Chapter 36) is widely revered across Islamic scholarship as Qalb-ul-Qur’an.',
  },
  {
    id: 'gp_q3',
    category: 'Quran & Seerah',
    question: 'In which cave outside Makkah did the Prophet Muhammad (peace be upon him) receive the first revelation?',
    options: ['Cave Thawr', 'Cave Hira', 'Mount Uhud', 'Valley of Mina'],
    correctAnswer: 'Cave Hira',
    explanation: 'Angel Jibreel (AS) brought the first verses of Surah Al-Alaq ("Iqra...") to the Prophet (peace be upon him) in Cave Hira on Jabal al-Nour.',
  },
  {
    id: 'gp_q4',
    category: 'Quran & Seerah',
    question: 'In Surah Al-Isra (17:23), which word are children forbidden from saying to their parents even out of annoyance?',
    options: ['Uff', 'Salam', 'Naam', 'Marhaba'],
    correctAnswer: 'Uff',
    explanation: 'Allah teaches kindness to parents and forbids uttering even the slightest sigh of irritation ("Uff").',
  },
  {
    id: 'gp_q5',
    category: 'Quran & Seerah',
    question: 'Which pillar of Islam was made obligatory during the blessed night of Al-Isra wal-Mi‘raj?',
    options: ['Zakat', 'Five Daily Prayers (Salah)', 'Fasting in Ramadan', 'Hajj'],
    correctAnswer: 'Five Daily Prayers (Salah)',
    explanation: 'The five daily prayers were gifted directly during the Prophet’s (peace be upon him) Ascension (Mi‘raj).',
  },
  {
    id: 'gp_q6',
    category: 'Quran & Seerah',
    question: 'Which short Surah is described in authentic Hadith as equal to one-third of the Qur’an in reward/theme?',
    options: ['Surah Al-Kawthar', 'Surah Al-Ikhlas', 'Surah Al-Asr', 'Surah Al-Fil'],
    correctAnswer: 'Surah Al-Ikhlas',
    explanation: 'Surah Al-Ikhlas purely summarizes Tawheed (Oneness of Allah), one of the core themes of the Qur’an.',
  },
  {
    id: 'gp_q7',
    category: 'Quran & Seerah',
    question: 'What was the name of the mosque in Madinah whose platform (Suffah) hosted dedicated seekers of Islamic knowledge?',
    options: ['Masjid Quba', 'Al-Masjid an-Nabawi', 'Masjid Qiblatayn', 'Masjid al-Haram'],
    correctAnswer: 'Al-Masjid an-Nabawi',
    explanation: 'Ashab as-Suffah lived and studied Quran and Sunnah at the shaded platform inside Al-Masjid an-Nabawi.',
  },
];

export function filterGuestPracticeQuestions(category: string): GuestPracticeQuestion[] {
  if (!category || category === 'All') return GUEST_PRACTICE_QUESTIONS;
  return GUEST_PRACTICE_QUESTIONS.filter((q) => q.category === category);
}
