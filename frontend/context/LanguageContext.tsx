import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SUFFAH_FONT_FAMILIES } from '@/theme/fonts';

export type Language = 'en' | 'ur' | 'roman_ur' | 'ar' | 'kn' | 'hi';

export const LANGUAGE_STORAGE_KEY = '@msdl_app_language';

interface TranslationDictionary {
  [key: string]: string | TranslationDictionary;
}

export const translations: Record<Language, TranslationDictionary> = {
  en: {
    tabs: {
      home: 'Home',
      courses: 'Courses',
      chat: 'Chat',
      notifications: 'Notifications',
      profile: 'Profile',
      more: 'More',
      library: 'Library',
      quiz: 'Quiz',
      attendance: 'Attendance',
      progress: 'Progress',
      certificate: 'Certificate',
      dawat: 'Dawat & Sadqah',
      fatawa: 'Dar-ul-Iftaa',
      learn: 'Learn',
      deenHub: 'Deen Hub',
      connect: 'Connect',
      account: 'Account',
    },
    home: {
      madrasaName: 'Suffah Digital Madrasa',
      welcome: 'Welcome to Islamic Learning',
      hadithTitle: 'Hadith of the Day',
      quickAccess: 'Quick Access',
      liveClass: 'Live Classroom',
      myCourses: 'My Enrolled Courses',
      dailyTasbeeh: 'Smart Tasbeeh',
      prayerTimes: 'Prayer Times',
      verifySanad: 'Verify Sanad Online',
      dailyAyah: 'Daily Ayah',
      readSurah: 'Read Surah',
      hadithLibrary: 'Hadith Library',
      copy: 'Copy',
      copied: 'Copied',
      share: 'Share',
      todaysGoals: "Today's Goals",
      timetableHolidays: 'Weekly Timetable & Holidays',
      readyLearning: "Ready for today's learning?",
      nextPrayer: 'Next Prayer',
      currentPrayer: 'Current',
      pinTimer: 'Pin Timer',
    },
    deenHub: {
      title: 'Suffah Daily Deen Hub',
      toolsSubtitle: 'Daily Islamic Tools',
      login: 'Login',
      searchPlaceholder: 'Search Quran, Qibla, Zakat, Duas, Trackers...',
      all: 'All',
      viewAll: 'View all',
      showLess: 'Show less',
      noMatches: 'No tools match your search.',
      resetFilters: 'Reset Filters',
      catDailyEssentials: 'Daily Essentials',
      catIslamicLearning: 'Islamic Learning',
      catDailyPractice: 'Daily Practice',
      catCommunityEducation: 'Community & Education',
      joinCourses: 'Join Courses / Madrasa',
      startMadrasa: 'Start Madrasa',
    },
    settings: {
      title: 'Settings',
      appearance: 'Appearance',
      language: 'Language',
      appLanguage: 'App Language',
      support: 'Support',
      notifications: 'Notifications',
      privacy: 'Privacy & Security',
      learning: 'Learning Preferences',
      account: 'Account',
      systemDefault: 'System Default',
      medium: 'Medium',
      largeText: 'Large Text Mode',
      replayTutorial: 'Replay Tutorial',
      whatsappSupport: 'WhatsApp Support',
      emailSupport: 'Email Support',
      reportBug: 'Report a Bug',
      suggestFeature: 'Suggest a Feature',
      faq: 'FAQ',
      clearCache: 'Clear App Cache',
      dataExport: 'Data Export / Deletion Requests',
    },
    common: {
      save: 'Save',
      cancel: 'Cancel',
      close: 'Close',
      selectLanguage: 'Select App Language',
      languageChanged: 'Language updated successfully!',
      comingSoon: 'Coming Soon',
      unavailable: 'Unavailable',
    },
    calendar: {
      prevMonth: 'Previous month',
      nextMonth: 'Next month',
      today: 'Today',
      events: 'events',
      showAll: 'Show all',
      typeClass: 'Class',
      typeLive: 'Live',
      typeExam: 'Exam',
      typeHoliday: 'Holiday',
      typeTask: 'Task',
      noEventsForDate: 'No events scheduled for this date.',
    },
  },
  ur: {
    tabs: {
      home: 'صفحہ اول',
      courses: 'نصاب و اسباق',
      chat: 'پیغامات',
      notifications: 'اطلاعات',
      profile: 'پروفائل',
      more: 'مزید خدمات',
      library: 'کتب خانہ',
      quiz: 'امتحانات',
      attendance: 'حاضری',
      progress: 'تعلیمی ترقی',
      certificate: 'اسناد و سرٹیفکیٹ',
      dawat: 'دعوت و ثواب',
      fatawa: 'دار الافتاء',
      learn: 'اسباق',
      deenHub: 'دین ہب',
      connect: 'رابطہ',
      account: 'اکاؤنٹ',
    },
    home: {
      madrasaName: 'صفہ ڈیجیٹل مدرسہ',
      welcome: 'اسلامی تعلیم و تربیت میں خوش آمدید',
      hadithTitle: 'آج کی حدیثِ مبارکہ',
      quickAccess: 'فوری رسائی',
      liveClass: 'لائیو کلاس روم',
      myCourses: 'میرے زیرِ تعلیم کورسز',
      dailyTasbeeh: 'تسبیحِ فاطمی و اذکار',
      prayerTimes: 'اوقاتِ نماز',
      verifySanad: 'سند کی لائیو تصدیق',
      dailyAyah: 'آج کی آیتِ کریمہ',
      readSurah: 'سورت پڑھیں',
      hadithLibrary: 'کتبِ احادیث',
      copy: 'کاپی کریں',
      copied: 'کاپی ہوگیا',
      share: 'شیئر کریں',
      todaysGoals: 'آج کے اہداف',
      timetableHolidays: 'ہفتہ وار ٹائم ٹیبل و تعطیلات',
      readyLearning: 'آج کے سبق کے لیے تیار ہیں؟',
      nextPrayer: 'اگلی نماز',
      currentPrayer: 'موجودہ نماز',
      pinTimer: 'ٹائمر لگائیں',
    },
    deenHub: {
      title: 'صفہ ڈیلی دین ہب',
      toolsSubtitle: 'روزمرہ اسلامی ٹولز',
      login: 'لاگ اِن',
      searchPlaceholder: 'قرآن، قبلہ، زکوٰۃ، دعائیں اور ٹولز تلاش کریں...',
      all: 'تمام',
      viewAll: 'سب دیکھیں',
      showLess: 'کم دکھائیں',
      noMatches: 'کوئی ٹول نہیں ملا۔',
      resetFilters: 'فلٹر صاف کریں',
      catDailyEssentials: 'روزمرہ ضروریات',
      catIslamicLearning: 'اسلامی تعلیم',
      catDailyPractice: 'روزانہ عبادات',
      catCommunityEducation: 'کمیونٹی اور تعلیم',
      joinCourses: 'کورسز / مدرسہ جوائن کریں',
      startMadrasa: 'مدرسہ شروع کریں',
    },
    settings: {
      title: 'ترتیبات و سیٹنگز',
      appearance: 'ظاہری شکل و تھیم',
      language: 'زبان کی تبدیلی',
      appLanguage: 'ایپ کی زبان',
      support: 'مدد و رابطہ',
      notifications: 'اطلاعات و الرٹس',
      privacy: 'پردہ اور رازداری',
      learning: 'تعلیمی ترجیحات',
      account: 'میرا اکاؤنٹ',
      systemDefault: 'سسٹم ڈیفالٹ',
      medium: 'درمیانہ',
      largeText: 'بڑا فونٹ موڈ',
      replayTutorial: 'ٹیوٹوریل دوبارہ دیکھیں',
      whatsappSupport: 'واٹس ایپ ہیلپ لائن',
      emailSupport: 'ای میل رابطہ',
      reportBug: 'مسئلہ رپورٹ کریں',
      suggestFeature: 'نئی تجویز بھیجیں',
      faq: 'عمومی سوالات و جوابات',
      clearCache: 'کیچے صاف کریں',
      dataExport: 'ڈیٹا ایکسپورٹ و تصدیق',
    },
    common: {
      save: 'محفوظ کریں',
      cancel: 'منسوخ',
      close: 'بند کریں',
      selectLanguage: 'ایپ کی زبان منتخب فرمائیں',
      languageChanged: 'زبان کامیابی سے تبدیل ہو گئی!',
      comingSoon: 'جلد دستیاب ہوگا',
      unavailable: 'فی الحال دستیاب نہیں',
    },
    calendar: {
      prevMonth: 'پچھلا مہینہ',
      nextMonth: 'اگلا مہینہ',
      today: 'آج',
      events: 'پروگرام',
      showAll: 'سب دکھائیں',
      typeClass: 'سبق',
      typeLive: 'لائیو',
      typeExam: 'امتحان',
      typeHoliday: 'تعطیل',
      typeTask: 'کام',
      noEventsForDate: 'اس تاریخ پر کوئی پروگرام نہیں ہے۔',
    },
  },
  roman_ur: {
    tabs: {
      home: 'Home',
      courses: 'Sabaq & Courses',
      chat: 'Rabta / Chat',
      notifications: 'Notifications',
      profile: 'Profile',
      more: 'Mazeed Services',
      library: 'Kitab Khana',
      quiz: 'Imtihan / Quiz',
      attendance: 'Haziri (Attendance)',
      progress: 'Taleemi Progress',
      certificate: 'Sanad / Certificate',
      dawat: 'Dawat & Sadqah',
      fatawa: 'Dar-ul-Iftaa',
      learn: 'Sabaq',
      deenHub: 'Deen Hub',
      connect: 'Rabta',
      account: 'Account',
    },
    home: {
      madrasaName: 'Suffah Digital Madrasa',
      welcome: 'Islami Taleem me Khush Aamdeed',
      hadithTitle: 'Aaj ki Hadith-e-Mubarak',
      quickAccess: 'Quick Access',
      liveClass: 'Live Sabaq Room',
      myCourses: 'Mere Courses',
      dailyTasbeeh: 'Smart Tasbeeh',
      prayerTimes: 'Namaz ke Auqaat',
      verifySanad: 'Sanad Verify Karein',
      dailyAyah: 'Aaj ki Ayat',
      readSurah: 'Surah Padhein',
      hadithLibrary: 'Hadith Library',
      copy: 'Copy',
      copied: 'Copy ho gaya',
      share: 'Share',
      todaysGoals: 'Aaj ke Goals',
      timetableHolidays: 'Haftawar Timetable & Chuttiyan',
      readyLearning: 'Aaj ke sabaq ke liye tayyar hain?',
      nextPrayer: 'Agli Namaz',
      currentPrayer: 'Maujooda',
      pinTimer: 'Timer Pin',
    },
    deenHub: {
      title: 'Suffah Daily Deen Hub',
      toolsSubtitle: 'Rozana Islami Tools',
      login: 'Login',
      searchPlaceholder: 'Quran, Qibla, Zakat, Duas, Trackers talash karein...',
      all: 'Sab',
      viewAll: 'Sab dekhein',
      showLess: 'Kam dikhayein',
      noMatches: 'Koi tool nahi mila.',
      resetFilters: 'Filter Reset',
      catDailyEssentials: 'Daily Essentials',
      catIslamicLearning: 'Islami Taleem',
      catDailyPractice: 'Rozana Ibadat',
      catCommunityEducation: 'Community & Education',
      joinCourses: 'Courses / Madrasa Join',
      startMadrasa: 'Madrasa Shuru Karein',
    },
    settings: {
      title: 'Settings',
      appearance: 'Theme & Appearance',
      language: 'Zuban (Language)',
      appLanguage: 'App ki Zuban',
      support: 'Madad & Support',
      notifications: 'Notifications',
      privacy: 'Purdah & Security',
      learning: 'Sabaq Preferences',
      account: 'Account',
      systemDefault: 'System Default',
      medium: 'Normal',
      largeText: 'Bada Text Mode',
      replayTutorial: 'Tutorial Dobara Dekhein',
      whatsappSupport: 'WhatsApp Helpline',
      emailSupport: 'Email Support',
      reportBug: 'Kharabi Report Karein',
      suggestFeature: 'Nayi Tajweez Dein',
      faq: 'Aam Sawalat (FAQ)',
      clearCache: 'Cache Saaf Karein',
      dataExport: 'Data Export / Requests',
    },
    common: {
      save: 'Save Karein',
      cancel: 'Cancel',
      close: 'Band Karein',
      selectLanguage: 'App ki Zuban Chunein',
      languageChanged: 'Zuban kamyabi se tabdeel ho gayi!',
      comingSoon: 'Jald aayega',
      unavailable: 'Dastyab nahi',
    },
    calendar: {
      prevMonth: 'Pichla mahina',
      nextMonth: 'Agla mahina',
      today: 'Aaj',
      events: 'waqiyat',
      showAll: 'Sab dikhayein',
      typeClass: 'Class',
      typeLive: 'Live',
      typeExam: 'Imtihan',
      typeHoliday: 'Chhutti',
      typeTask: 'Task',
      noEventsForDate: 'Is tareekh par koi program nahi hai.',
    },
  },
  ar: {
    tabs: {
      home: 'الرئيسية',
      courses: 'الدورات والمناهج',
      chat: 'المحادثة',
      notifications: 'الإشعارات',
      profile: 'الملف الشخصي',
      more: 'المزيد من الخدمات',
      library: 'المكتبة',
      quiz: 'الاختبارات',
      attendance: 'الحضور والغياب',
      progress: 'التقدم الدراسي',
      certificate: 'الشهادات والأسناد',
      dawat: 'الدعوة والصدقة الجارية',
      fatawa: 'دار الإفتاء',
      learn: 'تعلّم',
      deenHub: 'العبادات',
      connect: 'تواصل',
      account: 'الحساب',
    },
    home: {
      madrasaName: 'مدرسة صفة الرقمية',
      welcome: 'أهلاً بكم في التعليم الشرعي',
      hadithTitle: 'حديث اليوم المبارك',
      quickAccess: 'الوصول السريع',
      liveClass: 'الفصل الافتراضي المباشر',
      myCourses: 'دوراتي التعليمية',
      dailyTasbeeh: 'المسبحة الذكية والأذكار',
      prayerTimes: 'مواقيت الصلاة',
      verifySanad: 'التحقق من صحة السند',
      dailyAyah: 'آية اليوم',
      readSurah: 'قراءة السورة',
      hadithLibrary: 'مكتبة الحديث',
      copy: 'نسخ',
      copied: 'تم النسخ',
      share: 'مشاركة',
      todaysGoals: 'أهداف اليوم',
      timetableHolidays: 'الجدول الأسبوعي والإجازات',
      readyLearning: 'هل أنت مستعد لدرس اليوم؟',
      nextPrayer: 'الصلاة القادمة',
      currentPrayer: 'الحالية',
      pinTimer: 'تثبيت المؤقت',
    },
    deenHub: {
      title: 'مركز صُفّة اليومي',
      toolsSubtitle: 'أدوات إسلامية يومية',
      login: 'دخول',
      searchPlaceholder: 'ابحث في القرآن والقبلة والزكاة والأدعية...',
      all: 'الكل',
      viewAll: 'عرض الكل',
      showLess: 'عرض أقل',
      noMatches: 'لا توجد نتائج مطابقة.',
      resetFilters: 'إعادة الضبط',
      catDailyEssentials: 'الأساسيات اليومية',
      catIslamicLearning: 'التعلّم الإسلامي',
      catDailyPractice: 'العبادات اليومية',
      catCommunityEducation: 'المجتمع والتعليم',
      joinCourses: 'انضم للدورات / المدرسة',
      startMadrasa: 'أنشئ مدرستك',
    },
    settings: {
      title: 'الإعدادات',
      appearance: 'المظهر والسمات',
      language: 'اللغة',
      appLanguage: 'لغة التطبيق',
      support: 'الدعم والمساعدة',
      notifications: 'الإشعارات والتنبيهات',
      privacy: 'الخصوصية والأمان',
      learning: 'تفضيلات التعلم',
      account: 'الحساب',
      systemDefault: 'الافتراضي للنظام',
      medium: 'متوسط',
      largeText: 'وضع الخط الكبير',
      replayTutorial: 'إعادة تشغيل الدليل',
      whatsappSupport: 'دعم واتساب المباشر',
      emailSupport: 'دعم البريد الإلكتروني',
      reportBug: 'الإبلاغ عن مشكلة',
      suggestFeature: 'اقتراح ميزة جديدة',
      faq: 'الأسئلة الشائعة',
      clearCache: 'مسح التخزين المؤقت',
      dataExport: 'تصدير البيانات / طلبات الحذف',
    },
    common: {
      save: 'حفظ',
      cancel: 'إلغاء',
      close: 'إغلاق',
      selectLanguage: 'اختر لغة التطبيق',
      languageChanged: 'تم تغيير اللغة بنجاح!',
      comingSoon: 'قريباً إن شاء الله',
      unavailable: 'غير متاح حالياً',
    },
    calendar: {
      prevMonth: 'الشهر السابق',
      nextMonth: 'الشهر التالي',
      today: 'اليوم',
      events: 'أحداث',
      showAll: 'عرض الكل',
      typeClass: 'درس',
      typeLive: 'مباشر',
      typeExam: 'اختبار',
      typeHoliday: 'إجازة',
      typeTask: 'واجب',
      noEventsForDate: 'لا توجد أحداث مجدولة في هذا التاريخ.',
    },
  },
  kn: {
    tabs: {
      home: 'ಮುಖಪುಟ',
      courses: 'ತರಗತಿಗಳು',
      chat: 'ಸಂಪರ್ಕ',
      notifications: 'ಸೂಚನೆಗಳು',
      profile: 'ಖಾತೆ',
      more: 'ದೀನ್ ಹಬ್',
      library: 'ಪುಸ್ತಕಾಲಯ',
      quiz: 'ಪರೀಕ್ಷೆ',
      attendance: 'ಹಾಜರಾತಿ',
      progress: 'ಪ್ರಗತಿ',
      certificate: 'ಪ್ರಮಾಣಪತ್ರ',
      dawat: 'ದಾವತ್ ಮತ್ತು ಸದಖಾ',
      fatawa: 'ದಾರುಲ್ ಇಫ್ತಾ',
      learn: 'ಕಲಿಕೆ',
      deenHub: 'ದೀನ್ ಹಬ್',
      connect: 'ಸಂಪರ್ಕ',
      account: 'ಖಾತೆ',
    },
    home: {
      madrasaName: 'ಸುಫ್ಫಾ ಡಿಜಿಟಲ್ ಮದರಸಾ',
      welcome: 'ಇಸ್ಲಾಮಿಕ್ ಶಿಕ್ಷಣಕ್ಕೆ ಸ್ವಾಗತ',
      hadithTitle: 'ಇಂದಿನ ಹದೀಸ್',
      quickAccess: 'ತ್ವರಿತ ಸೇವೆಗಳು',
      liveClass: 'ಲೈವ್ ತರಗತಿ',
      myCourses: 'ನನ್ನ ಕೋರ್ಸ್‌ಗಳು',
      dailyTasbeeh: 'ತಸ್ಬೀಹ್ ಮತ್ತು ಅಜ್ಕಾರ್',
      prayerTimes: 'ನಮಾಜ್ ಸಮಯ',
      verifySanad: 'ಸನದ್ ಪರಿಶೀಲಿಸಿ',
      dailyAyah: 'ಇಂದಿನ ಆಯತ್',
      readSurah: 'ಸೂರಾ ಓದಿ',
      hadithLibrary: 'ಹದೀಸ್ ಗ್ರಂಥಾಲಯ',
      copy: 'ನಕಲಿಸಿ',
      copied: 'ನಕಲಾಗಿದೆ',
      share: 'ಹಂಚಿಕೊಳ್ಳಿ',
      todaysGoals: 'ಇಂದಿನ ಗುರಿಗಳು',
      timetableHolidays: 'ವಾರದ ವೇಳಾಪಟ್ಟಿ ಮತ್ತು ರಜೆಗಳು',
      readyLearning: 'ಇಂದಿನ ಪಾಠಕ್ಕೆ ಸಿದ್ಧರಿದ್ದೀರಾ?',
      nextPrayer: 'ಮುಂದಿನ ನಮಾಜ್',
      currentPrayer: 'ಪ್ರಸ್ತುತ',
      pinTimer: 'ಟೈಮರ್',
    },
    deenHub: {
      title: 'ಸುಫ್ಫಾ ದೈನಂದಿನ ದೀನ್ ಹಬ್',
      toolsSubtitle: 'ದೈನಂದಿನ ಇಸ್ಲಾಮಿಕ್ ಸಾಧನಗಳು',
      login: 'ಲಾಗಿನ್',
      searchPlaceholder: 'ಖುರಾನ್, ಕಿಬ್ಲಾ, ಜಕಾತ್, ದುವಾ ಹುಡುಕಿ...',
      all: 'ಎಲ್ಲಾ',
      viewAll: 'ಎಲ್ಲವನ್ನೂ ನೋಡಿ',
      showLess: 'ಕಡಿಮೆ ತೋರಿಸಿ',
      noMatches: 'ಯಾವುದೇ ಸಾಧನ ಕಂಡುಬಂದಿಲ್ಲ.',
      resetFilters: 'ಫಿಲ್ಟರ್ ಮರುಹೊಂದಿಸಿ',
      catDailyEssentials: 'ದೈನಂದಿನ ಅಗತ್ಯಗಳು',
      catIslamicLearning: 'ಇಸ್ಲಾಮಿಕ್ ಕಲಿಕೆ',
      catDailyPractice: 'ದೈನಂದಿನ ಆರಾಧನೆ',
      catCommunityEducation: 'ಸಮುದಾಯ ಮತ್ತು ಶಿಕ್ಷಣ',
      joinCourses: 'ಕೋರ್ಸ್‌ಗಳು / ಮದರಸಾ ಸೇರಿ',
      startMadrasa: 'ಮದರಸಾ ಪ್ರಾರಂಭಿಸಿ',
    },
    settings: {
      title: 'ಸೆಟ್ಟಿಂಗ್‌ಗಳು',
      appearance: 'ಥೀಮ್ ಮತ್ತು ವಿನ್ಯಾಸ',
      language: 'ಭಾಷೆ',
      appLanguage: 'ಆ್ಯಪ್ ಭಾಷೆ',
      support: 'ಸಹಾಯ ಮತ್ತು ಸಂಪರ್ಕ',
      notifications: 'ಸೂಚನೆಗಳು',
      privacy: 'ಗೌಪ್ಯತೆ ಮತ್ತು ಸುರಕ್ಷತೆ',
      learning: 'ಕಲಿಕಾ ಆದ್ಯತೆಗಳು',
      account: 'ಖಾತೆ',
      systemDefault: 'ಸಿಸ್ಟಮ್ ಡೀಫಾಲ್ಟ್',
      medium: 'ಸಾಮಾನ್ಯ',
      largeText: 'ದೊಡ್ಡ ಪಠ್ಯ ಮೋಡ್',
      replayTutorial: 'ಮಾರ್ಗದರ್ಶಿ ಮತ್ತೆ ನೋಡಿ',
      whatsappSupport: 'ವಾಟ್ಸಾಪ್ ಸಹಾಯ',
      emailSupport: 'ಇಮೇಲ್ ಸಂಪರ್ಕ',
      reportBug: 'ಸಮಸ್ಯೆ ವರದಿ ಮಾಡಿ',
      suggestFeature: 'ಹೊಸ ಸಲಹೆ ನೀಡಿ',
      faq: 'ಸಾಮಾನ್ಯ ಪ್ರಶ್ನೆಗಳು',
      clearCache: 'ಕ್ಯಾಶ್ ಸ್ವಚ್ಛಗೊಳಿಸಿ',
      dataExport: 'ಡೇಟಾ ರಫ್ತು',
    },
    common: {
      save: 'ಉಳಿಸಿ',
      cancel: 'ರದ್ದುಮಾಡಿ',
      close: 'ಮುಚ್ಚಿ',
      selectLanguage: 'ಆ್ಯಪ್ ಭಾಷೆ ಆಯ್ಕೆಮಾಡಿ',
      languageChanged: 'ಭಾಷೆ ಯಶಸ್ವಿಯಾಗಿ ಬದಲಾಗಿದೆ!',
      comingSoon: 'ಶೀಘ್ರದಲ್ಲೇ ಲಭ್ಯ',
      unavailable: 'ಪ್ರಸ್ತುತ ಲಭ್ಯವಿಲ್ಲ',
    },
    calendar: {
      prevMonth: 'ಹಿಂದಿನ ತಿಂಗಳು',
      nextMonth: 'ಮುಂದಿನ ತಿಂಗಳು',
      today: 'ಇಂದು',
      events: 'ಕಾರ್ಯಕ್ರಮಗಳು',
      showAll: 'ಎಲ್ಲಾ ತೋರಿಸಿ',
      typeClass: 'ತರಗತಿ',
      typeLive: 'ಲೈವ್',
      typeExam: 'ಪರೀಕ್ಷೆ',
      typeHoliday: 'ರಜೆ',
      typeTask: 'ಕಾರ್ಯ',
      noEventsForDate: 'ಈ ದಿನಾಂಕಕ್ಕೆ ಯಾವುದೇ ಕಾರ್ಯಕ್ರಮಗಳಿಲ್ಲ.',
    },
  },
  hi: {
    tabs: {
      home: 'होम',
      courses: 'कोर्स और सबक़',
      chat: 'चैट',
      notifications: 'सूचनाएं',
      profile: 'प्रोफ़ाइल',
      more: 'और सेवाएं',
      library: 'पुस्तकालय',
      quiz: 'क्विज़ / परीक्षा',
      attendance: 'हाज़िरी',
      progress: 'प्रगति',
      certificate: 'प्रमाणपत्र / सनद',
      dawat: 'दावत और सदक़ा',
      fatawa: 'दारुल इफ़्ता',
      learn: 'सीखें',
      deenHub: 'दीन हब',
      connect: 'संपर्क',
      account: 'खाता',
    },
    home: {
      madrasaName: 'सुफ़्फ़ा डिजिटल मदरसा',
      welcome: 'इस्लामी तालीम में आपका स्वागत है',
      hadithTitle: 'आज की हदीस',
      quickAccess: 'त्वरित सेवाएं',
      liveClass: 'लाइव क्लासरूम',
      myCourses: 'मेरे कोर्स',
      dailyTasbeeh: 'स्मार्ट तस्बीह',
      prayerTimes: 'नमाज़ का समय',
      verifySanad: 'सनद सत्यापित करें',
      dailyAyah: 'आज की आयत',
      readSurah: 'सूरह पढ़ें',
      hadithLibrary: 'हदीस पुस्तकालय',
      copy: 'कॉपी करें',
      copied: 'कॉपी हो गया',
      share: 'शेयर करें',
      todaysGoals: 'आज के लक्ष्य',
      timetableHolidays: 'साप्ताहिक समय-सारणी और छुट्टियां',
      readyLearning: 'आज के सबक़ के लिए तैयार हैं?',
      nextPrayer: 'अगली नमाज़',
      currentPrayer: 'वर्तमान',
      pinTimer: 'टाइमर पिन',
    },
    deenHub: {
      title: 'सुफ़्फ़ा डेली दीन हब',
      toolsSubtitle: 'दैनिक इस्लामी टूल्स',
      login: 'लॉगिन',
      searchPlaceholder: 'क़ुरआन, क़िब्ला, ज़कात, दुआ खोजें...',
      all: 'सभी',
      viewAll: 'सभी देखें',
      showLess: 'कम दिखाएं',
      noMatches: 'कोई टूल नहीं मिला।',
      resetFilters: 'फ़िल्टर रीसेट करें',
      catDailyEssentials: 'दैनिक ज़रूरतें',
      catIslamicLearning: 'इस्लामी शिक्षा',
      catDailyPractice: 'दैनिक इबादत',
      catCommunityEducation: 'समुदाय और शिक्षा',
      joinCourses: 'कोर्स / मदरसा जुड़ें',
      startMadrasa: 'मदरसा शुरू करें',
    },
    settings: {
      title: 'सेटिंग्स',
      appearance: 'थीम और दिखावट',
      language: 'भाषा',
      appLanguage: 'ऐप की भाषा',
      support: 'सहायता और संपर्क',
      notifications: 'सूचनाएं',
      privacy: 'पर्दा और सुरक्षा',
      learning: 'सीखने की प्राथमिकताएं',
      account: 'खाता',
      systemDefault: 'सिस्टम डिफ़ॉल्ट',
      medium: 'मध्यम',
      largeText: 'बड़ा टेक्स्ट मोड',
      replayTutorial: 'ट्यूटोरियल दोबारा देखें',
      whatsappSupport: 'व्हाट्सऐप सहायता',
      emailSupport: 'ईमेल सहायता',
      reportBug: 'समस्या रिपोर्ट करें',
      suggestFeature: 'सुझाव दें',
      faq: 'अक्सर पूछे जाने वाले प्रश्न',
      clearCache: 'ऐप कैश साफ़ करें',
      dataExport: 'डेटा निर्यात / हटाने का अनुरोध',
    },
    common: {
      save: 'सहेजें',
      cancel: 'रद्द करें',
      close: 'बंद करें',
      selectLanguage: 'ऐप की भाषा चुनें',
      languageChanged: 'भाषा सफलतापूर्वक बदल गई!',
      comingSoon: 'जल्द आ रहा है',
      unavailable: 'फ़िलहाल उपलब्ध नहीं',
    },
    calendar: {
      prevMonth: 'पिछला महीना',
      nextMonth: 'अगला महीना',
      today: 'आज',
      events: 'कार्यक्रम',
      showAll: 'सभी दिखाएं',
      typeClass: 'कक्षा',
      typeLive: 'लाइव',
      typeExam: 'परीक्षा',
      typeHoliday: 'अवकाश',
      typeTask: 'कार्य',
      noEventsForDate: 'इस तारीख़ के लिए कोई कार्यक्रम निर्धारित नहीं है।',
    },
  },
};

export interface LanguageOption {
  code: Language;
  name: string;
  nativeName: string;
  flag?: string;
  subtitle?: string;
}

export const LANGUAGE_OPTIONS: LanguageOption[] = [
  {
    code: 'ur',
    name: 'Urdu',
    nativeName: 'اردو',
    subtitle: 'اردو',
  },
  {
    code: 'roman_ur',
    name: 'Roman Urdu',
    nativeName: 'Roman Urdu',
    subtitle: 'Roman Urdu',
  },
  {
    code: 'en',
    name: 'English',
    nativeName: 'English',
    subtitle: 'English',
  },
  {
    code: 'ar',
    name: 'Arabic',
    nativeName: 'العربية',
    subtitle: 'العربية',
  },
  {
    code: 'kn',
    name: 'Kannada',
    nativeName: 'ಕನ್ನಡ',
    subtitle: 'Kannada',
  },
  {
    code: 'hi',
    name: 'Hindi',
    nativeName: 'हिन्दी',
    subtitle: 'Hindi',
  },
];

export function getUrduFontFamily(): string {
  return SUFFAH_FONT_FAMILIES.urduRegular;
}

interface LanguageContextType {
  language: Language;
  setLanguage: (lang: Language) => Promise<void>;
  t: (key: string, fallback?: string) => string;
  languageName: string;
  isRTL: boolean;
  isNastaliq: boolean;
  fontFamily: string;
  loading: boolean;
}

const LanguageContext = createContext<LanguageContextType>({
  language: 'en',
  setLanguage: async () => {},
  t: (key, fallback) => fallback || key,
  languageName: 'English',
  isRTL: false,
  isNastaliq: false,
  fontFamily: 'System',
  loading: true,
});

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<Language>('en');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadLanguage = async () => {
      try {
        const stored = await AsyncStorage.getItem(LANGUAGE_STORAGE_KEY);
        if (
          stored === 'ur' ||
          stored === 'roman_ur' ||
          stored === 'ar' ||
          stored === 'en' ||
          stored === 'kn' ||
          stored === 'hi'
        ) {
          setLanguageState(stored as Language);
        }
      } catch (err) {
        console.warn('[LanguageContext] Failed to load language from storage:', err);
      } finally {
        setLoading(false);
      }
    };
    loadLanguage();
  }, []);

  const setLanguage = useCallback(async (lang: Language) => {
    try {
      setLanguageState(lang);
      await AsyncStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
    } catch (err) {
      console.warn('[LanguageContext] Failed to save language to storage:', err);
    }
  }, []);

  const t = useCallback(
    (key: string, fallback?: string): string => {
      const keys = key.split('.');
      let current: any = translations[language] || translations.en;
      for (const k of keys) {
        if (current && typeof current === 'object' && k in current) {
          current = current[k];
        } else {
          current = undefined;
          break;
        }
      }
      if (typeof current === 'string') {
        return current;
      }
      // fallback to English if missing in selected language
      if (language !== 'en') {
        let enCurrent: any = translations.en;
        for (const k of keys) {
          if (enCurrent && typeof enCurrent === 'object' && k in enCurrent) {
            enCurrent = enCurrent[k];
          } else {
            enCurrent = undefined;
            break;
          }
        }
        if (typeof enCurrent === 'string') {
          return enCurrent;
        }
      }
      return fallback !== undefined ? fallback : key;
    },
    [language]
  );

  const matchedOption = LANGUAGE_OPTIONS.find((o) => o.code === language);
  const languageName = matchedOption?.nativeName || 'English';
  const isRTL = language === 'ur' || language === 'ar';
  const isNastaliq = language === 'ur';
  const fontFamily = isNastaliq ? getUrduFontFamily() : 'System';

  return (
    <LanguageContext.Provider
      value={{
        language,
        setLanguage,
        t,
        languageName,
        isRTL,
        isNastaliq,
        fontFamily,
        loading,
      }}
    >
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = (): LanguageContextType => useContext(LanguageContext);
