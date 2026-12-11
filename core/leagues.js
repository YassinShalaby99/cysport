// Competitions, timing and 365Scores feed settings. No Node imports: the phone app runs this too.

/** Competition groups, in navigation order. */
export const GROUPS = [
  { id: 'leagues', ar: 'الدوريات' },
  { id: 'continental', ar: 'بطولات قارية' },
  { id: 'cups', ar: 'الكؤوس المحلية' },
  { id: 'national', ar: 'المنتخبات' },
];

// [id, group, kind, table, code, ar, en, country, accent, extra]
// kind: 'league' (round-robin) or 'cup' (knockout rounds); table: has standings.
const C = (id, group, kind, table, code, ar, en, country, accent, extra = {}) => ({ id, group, kind, table, code, ar, en, country, accent, ...extra });

/** Every competition CySport follows (365Scores competition ids), in display order. */
export const LEAGUES = [
  C(7, 'leagues', 'league', true, 'EN', 'الدوري الإنجليزي', 'Premier League', 'إنجلترا', '#7c3aed'),
  C(572, 'continental', 'league', true, 'UCL', 'أبطال أوروبا', 'Champions League', 'أوروبا', '#2563eb'),
  C(11, 'leagues', 'league', true, 'ES', 'الدوري الإسباني', 'La Liga', 'إسبانيا', '#ef4444'),
  C(25, 'leagues', 'league', true, 'DE', 'الدوري الألماني', 'Bundesliga', 'ألمانيا', '#dc2626'),
  C(17, 'leagues', 'league', true, 'IT', 'الدوري الإيطالي', 'Serie A', 'إيطاليا', '#0ea5e9'),
  C(649, 'leagues', 'league', true, 'SA', 'الدوري السعودي', 'Saudi Pro League', 'السعودية', '#16a34a'),
  C(552, 'leagues', 'league', true, 'EG', 'الدوري المصري', 'Egyptian Premier', 'مصر', '#e11d48'),

  C(573, 'continental', 'league', true, 'UEL', 'الدوري الأوروبي', 'Europa League', 'أوروبا', '#f97316'),
  C(624, 'continental', 'league', true, 'CAF', 'أبطال أفريقيا', 'CAF Champions League', 'أفريقيا', '#ca8a04'),
  C(623, 'continental', 'league', true, 'ACLE', 'أبطال آسيا للنخبة', 'AFC Champions League Elite', 'آسيا', '#0891b2'),
  C(7685, 'continental', 'league', true, 'UECL', 'دوري المؤتمر الأوروبي', 'Conference League', 'أوروبا', '#22c55e'),
  C(627, 'continental', 'league', true, 'CC', 'الكونفدرالية الأفريقية', 'CAF Confederation Cup', 'أفريقيا', '#65a30d'),
  C(568, 'continental', 'league', true, 'ACL2', 'أبطال آسيا 2', 'AFC Champions League Two', 'آسيا', '#0d9488'),
  C(8268, 'continental', 'cup', false, 'ICC', 'كأس إنتركونتيننتال', 'FIFA Intercontinental Cup', 'العالم', '#9333ea'),
  C(472, 'continental', 'cup', false, 'USC', 'السوبر الأوروبي', 'UEFA Super Cup', 'أوروبا', '#1d4ed8'),
  C(5581, 'continental', 'cup', false, 'CSC', 'السوبر الأفريقي', 'CAF Super Cup', 'أفريقيا', '#b45309'),

  C(553, 'cups', 'cup', false, 'EGC', 'كأس مصر', 'Egypt Cup', 'مصر', '#be123c'),
  C(7808, 'cups', 'league', true, 'ELC', 'كأس الرابطة المصرية', 'Egyptian League Cup', 'مصر', '#9f1239'),
  C(5595, 'cups', 'cup', false, 'ESC', 'السوبر المصري', 'Egyptian Super Cup', 'مصر', '#f43f5e'),
  C(5501, 'cups', 'cup', false, 'KC', 'كأس الملك', "King's Cup", 'السعودية', '#15803d'),
  C(6164, 'cups', 'cup', false, 'SSC', 'السوبر السعودي', 'Saudi Super Cup', 'السعودية', '#22c55e'),
  C(8, 'cups', 'cup', false, 'FAC', 'كأس الاتحاد الإنجليزي', 'FA Cup', 'إنجلترا', '#b91c1c'),
  C(9, 'cups', 'cup', false, 'EFL', 'كأس الرابطة الإنجليزية', 'Carabao Cup', 'إنجلترا', '#0f766e'),
  C(10, 'cups', 'cup', false, 'CS', 'الدرع الخيرية', 'Community Shield', 'إنجلترا', '#6d28d9'),
  C(13, 'cups', 'cup', false, 'CDR', 'كأس ملك إسبانيا', 'Copa del Rey', 'إسبانيا', '#dc2626'),
  C(15, 'cups', 'cup', false, 'SCE', 'السوبر الإسباني', 'Supercopa de España', 'إسبانيا', '#f59e0b'),
  C(28, 'cups', 'cup', false, 'DFB', 'كأس ألمانيا', 'DFB-Pokal', 'ألمانيا', '#b91c1c'),
  C(32, 'cups', 'cup', false, 'DFL', 'السوبر الألماني', 'DFL-Supercup', 'ألمانيا', '#991b1b'),
  C(20, 'cups', 'cup', false, 'CI', 'كأس إيطاليا', 'Coppa Italia', 'إيطاليا', '#16a34a'),
  C(23, 'cups', 'cup', false, 'SCI', 'السوبر الإيطالي', 'Supercoppa Italiana', 'إيطاليا', '#0284c7'),

  C(167, 'national', 'league', true, 'AFCON', 'كأس أمم أفريقيا', 'Africa Cup of Nations', 'أفريقيا', '#16a34a'),
  C(588, 'national', 'league', true, 'AFQ', 'تصفيات أمم أفريقيا', 'AFCON Qualifiers', 'أفريقيا', '#4d7c0f'),
  C(6196, 'national', 'league', true, 'AC', 'كأس آسيا', 'AFC Asian Cup', 'آسيا', '#0369a1'),
  C(7016, 'national', 'league', true, 'UNL', 'دوري الأمم الأوروبية', 'UEFA Nations League', 'أوروبا', '#1e40af'),
  C(6071, 'national', 'league', true, 'EQ', 'تصفيات أمم أوروبا', 'Euro Qualifiers', 'أوروبا', '#1d4ed8'),
  // Friendlies have no seasons: keep a rolling window, senior teams only.
  C(570, 'national', 'cup', false, 'FRI', 'مباريات ودية دولية', 'International Friendlies', 'دولي', '#64748b',
    { window: { pastDays: 30, futureDays: 180 }, seniorOnly: true }),
];

export const LEAGUE_IDS = LEAGUES.map((l) => l.id);

/** Refresh cadence. */
export const TIMING = {
  liveMs: 15_000, // while a game is live or about to start
  idleMs: 180_000, // otherwise
  resyncMs: 6 * 3600_000, // full season resync
  soonMs: 30 * 60_000, // "about to start" window
};

/** The 365Scores web feed: where it lives and the parameters every call carries. */
export const FEED = {
  base: 'https://webws.365scores.com',
  images: 'https://imagecache.365scores.com',
  params: { appTypeId: 5, langId: 27, timezoneName: 'Africa/Cairo', userCountryId: 131 },
};

/** Image paths on FEED.images, by kind. */
export const IMG = {
  team: (id, v) => `/image/upload/f_png,w_96,h_96,c_limit,q_auto:eco,dpr_2,d_Competitors:default1.png/v${v}/Competitors/${id}`,
  league: (id, v) => `/image/upload/f_png,w_96,h_96,c_limit,q_auto:eco,dpr_2,d_Countries:Round:153.png/v${v}/Competitions/light/${id}`,
  player: (id, v) => `/image/upload/f_png,w_128,h_128,c_limit,q_auto:eco,dpr_2,d_Athletes:default.png/v${v}/Athletes/${id}`,
};

/** A logo or photo straight from 365Scores (the PC serves its own cached copy instead). */
export const cdnImage = (kind, id, v = 1) => FEED.images + IMG[kind](id, v ?? 1);

// Prominent clubs & national teams (exact 365Scores nameForURL slugs) used to spotlight headline matches.
const GIANT_SLUGS = new Set([
  'arsenal', 'liverpool', 'manchester-city', 'manchester-united', 'chelsea', 'tottenham',
  'real-madrid', 'barcelona', 'atletico-madrid',
  'bayern-munich', 'borussia-dortmund', 'bayer-leverkusen',
  'inter-milan', 'ac-milan', 'juventus', 'napoli', 'as-roma',
  'psg',
  'al-ahly-sc', 'el-zamalek', 'pyramids',
  'al-hilal-riyadh', 'al-nassr-fc-riyadh', 'ittihad-jeddah', 'al-ahli-jeddah',
  'esperance-st', 'raja-casablanca', 'mamelodi-sundowns', 'wydad-casablanca',
  'egypt', 'morocco', 'saudi-arabia', 'algeria', 'tunisia',
  'argentina', 'brazil', 'france', 'spain', 'england', 'germany', 'italy', 'portugal', 'netherlands',
]);
const SUPER_CUPS = new Set([8268, 472, 5581, 5595, 6164, 10, 15, 32, 23]);
const MAJOR_CONTINENTAL = new Set([572, 624, 623]);
const TOP_LEAGUES = new Set([7, 11, 25, 17, 649, 552, 572, 573, 624, 623, 167, 6196, 7016]);
const FINAL_STAGE = /النهائي|نهائي|Final/i;
const KNOCKOUT_STAGE = /نصف النهائي|ربع النهائي|دور الـ\s*16|Semi|Quarter|Round of 16/i;

/**
 * Rates how prominent a match is so the Home and Live pages can spotlight headline clashes ("أهم المباريات").
 * Returns { score, badge } when important (score >= 60), else null.
 */
export function matchImportance(m, favIds = null) {
  if (!m) return null;
  const fav = favIds ? (favIds.has(m.home?.id) || favIds.has(m.away?.id)) : false;
  const hBig = GIANT_SLUGS.has(m.home?.slug || '');
  const aBig = GIANT_SLUGS.has(m.away?.slug || '');
  const stage = m.stage || m.roundLabel || '';
  const isFinal = FINAL_STAGE.test(stage) && !/نصف|ربع|ثمن|Semi|Quarter/i.test(stage);
  const isKnockout = KNOCKOUT_STAGE.test(stage);
  const isSuper = SUPER_CUPS.has(m.leagueId);
  const isMajorCont = MAJOR_CONTINENTAL.has(m.leagueId);
  const isTopLg = TOP_LEAGUES.has(m.leagueId);

  let score = 0;
  let badge = null;

  if (isFinal) { score += 95; badge = 'نهائي'; }
  else if (isSuper) { score += 85; badge = 'سوبر'; }
  else if (isKnockout && isTopLg) { score += 70; badge = stage.slice(0, 18); }

  if (hBig && aBig) {
    score += 85;
    badge ||= 'قمة';
  } else if (hBig || aBig) {
    score += isMajorCont ? 68 : isTopLg ? 60 : 40;
    badge ||= isMajorCont ? (m.leagueId === 572 ? 'أبطال أوروبا' : m.leagueId === 624 ? 'أبطال أفريقيا' : 'أبطال آسيا') : 'مباراة مهمة';
  } else if (isMajorCont && !/تصفيات/i.test(stage)) {
    score += 62;
    badge ||= m.leagueId === 572 ? 'أبطال أوروبا' : m.leagueId === 624 ? 'أبطال أفريقيا' : 'أبطال آسيا';
  }

  if (m.winDescription && /ديربي|كلاسيكو|Derby|Clasico/i.test(m.winDescription)) {
    score += 35;
    badge = 'ديربي';
  }
  if (fav) {
    score += 100;
    badge = badge || 'مفضلة';
  }

  return score >= 60 ? { score, badge: badge || 'مباراة مهمة' } : null;
}
