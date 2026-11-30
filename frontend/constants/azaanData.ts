import { AzaanPreference, AzaanRecitation } from '@/types/islamic';

/**
 * Authentic Licensed / Public Domain Azaan Recordings
 * Features renowned Muazzins from holy sanctuaries and canonical reciters.
 */
export const AZAAN_RECITATIONS: AzaanRecitation[] = [
  {
    id: 'makkah-mulla',
    titleEn: 'Masjid al-Haram, Makkah',
    titleUr: 'مسجد الحرام مکہ مکرمہ کی اذان',
    muazzin: 'Sheikh Ali Ahmad Mulla (Bilal al-Haram)',
    location: 'Makkah al-Mukarramah, Saudi Arabia',
    isFajr: false,
    durationSeconds: 237,
    audioUrl: 'https://archive.org/download/MakkahAdhanAl-asr7thSeptember2013/MakkahAdhanAl-asr7thSeptember2013.mp3',
    attribution: 'Archival Public Domain Recording from the Grand Mosque of Makkah',
    license: 'Public Domain / Free for Devotional Use'
  },
  {
    id: 'madinah-bukhari',
    titleEn: 'Al-Masjid an-Nabawi, Madinah',
    titleUr: 'مسجد نبوی مدینہ منورہ کی اذان',
    muazzin: 'Sheikh Essam Bukhari',
    location: 'Madinah al-Munawwarah, Saudi Arabia',
    isFajr: false,
    durationSeconds: 270,
    audioUrl: 'https://archive.org/download/azan-madinah/AZAN%20MADINAH%20-%20%20%20.mp3',
    attribution: 'Al-Madinah al-Munawwarah Recording Archive',
    license: 'Public Domain'
  },
  {
    id: 'fajr-makkah',
    titleEn: 'Fajr Azaan (As-Salatu Khairum Minan-Naum)',
    titleUr: 'فجر کی اذان (الصلوٰۃ خیر من النوم)',
    muazzin: 'Sheikh Ali Ahmad Mulla',
    location: 'Makkah al-Mukarramah',
    isFajr: true,
    durationSeconds: 242,
    audioUrl: 'https://archive.org/download/MakkahFajrAdhan6913SheikhAliMullah/Makkah%20Fajr%20Adhan%206-9-13%20Sheikh%20Ali%20Mullah.mp3',
    attribution: 'Fajr Audio Stream Archive - Holy Mosque of Makkah',
    license: 'Public Domain'
  },
  {
    id: 'al-aqsa-jerusalem',
    titleEn: 'Al-Aqsa Mosque / Ajam Melodic',
    titleUr: 'مسجد اقصی و لحن عجم کی اذان',
    muazzin: 'Sheikh Mishary Rashid Alafasy (Maqam Ajam)',
    location: 'Al-Quds & Kuwait Grand Mosque',
    isFajr: false,
    durationSeconds: 226,
    audioUrl: 'https://archive.org/download/azan-alafasy/azan-ajam-2-2014-other.mp3',
    attribution: 'Waqf & Canonical Audio Archive',
    license: 'Open Islamic Distribution'
  },
  {
    id: 'mishary-alafasy',
    titleEn: 'Mishary Rashid Alafasy (Classic Dubai)',
    titleUr: 'مشاری راشد العفاسی کی دلکش اذان',
    muazzin: 'Sheikh Mishary Rashid Alafasy',
    location: 'Grand Mosque of Kuwait / Dubai Recitation',
    isFajr: false,
    durationSeconds: 188,
    audioUrl: 'https://archive.org/download/azan-alafasy/azan-2019-dubai-tv.mp3',
    attribution: 'Alafasy Recitations Library',
    license: 'Open Islamic Distribution'
  }
];

export const DEFAULT_AZAAN_PREFERENCE: AzaanPreference = {
  enabled: true,
  selectedAzaanId: 'makkah-mulla',
  fajrAzaanId: 'fajr-makkah',
  volume: 1.0,
  playFullAzaan: true,
  preAzaanReminder: true,
  prayerNotifications: {
    fajr: 'full_azaan',
    dhuhr: 'full_azaan',
    asr: 'full_azaan',
    maghrib: 'full_azaan',
    isha: 'full_azaan',
  },
  prayerAlarms: {
    fajr: true,
    zuhr: true,
    asr: true,
    maghrib: true,
    isha: true
  }
};
