import { useTranslation } from 'react-i18next';

// Business details shown in the privacy policy and accessibility statement.
// TODO before going live: fill in every field marked [להשלמה].
export const LEGAL_CONTACT = {
  owner: '[להשלמה: שם העסק או החברה כפי שהוא רשום]',
  email: '[להשלמה: מייל לפניות פרטיות ונגישות]',
  phone: '[להשלמה: טלפון]',
  accessibilityCoordinator: '[להשלמה: שם רכז/ת הנגישות]',
  updated: '21.12.2026',
};

type Section = { title: string; body: string[] };

function privacyHe(): Section[] {
  const c = LEGAL_CONTACT;
  return [
    { title: 'מי אנחנו', body: [
      `האתר מופעל על ידי ${c.owner} ("אנחנו"). אנחנו אחראים למידע שנאסף באתר. לכל שאלה או בקשה בנוגע למידע שלכם אפשר לפנות אלינו במייל ${c.email}.`,
    ] },
    { title: 'איזה מידע אנחנו אוספים', body: [
      'פרטי קשר שאתם מזינים במחשבון: שם ומייל (חובה), טלפון ושם חברה (רשות).',
      'פרטי החישוב: שם היצירה, סוג ההפקה, המדיה, הטריטוריה, משך השימוש והמחיר שהתקבל.',
      'מזהה אנונימי שנוצר אוטומטית ונשמר בדפדפן שלכם (באחסון המקומי, local storage), כדי שנוכל לזהות שימושים חוזרים מאותו דפדפן ולמדוד את השימוש באתר. המזהה אינו כולל את שמכם, וגם אינו משמש לפרסום.',
      'מידע טכני שנרשם אוטומטית אצל ספקי האחסון שלנו, כמו כתובת IP, סוג הדפדפן ושעת הגישה.',
    ] },
    { title: 'האם חובה למסור את המידע', body: [
      'אין חובה חוקית למסור לנו מידע. בלי שם ומייל לא נוכל להציג הערכת מחיר במחשבון ולחזור אליכם לגבי רישוי היצירה.',
    ] },
    { title: 'למה אנחנו משתמשים במידע', body: [
      'כדי להציג לכם הערכת מחיר, ליצור איתכם קשר לגבי רישוי השימוש ביצירה ולהכין הצעה.',
      'כדי לתפעל את האתר, למנוע שימוש לרעה ולשפר את השירות, למשל לפי סטטיסטיקה של חישובים וחיפושים.',
      'לא נשלח לכם דיוור שיווקי בלי הסכמה נפרדת, ולא נמכור את המידע שלכם.',
    ] },
    { title: 'למי המידע מועבר', body: [
      'המידע נשמר אצל ספקי שירות שמפעילים את האתר עבורנו: Supabase (מסד נתונים) ו-Netlify (אחסון האתר). חלק מהספקים שומרים מידע בשרתים מחוץ לישראל.',
      'חיפוש השירים בעזרת AI מופעל על ידי Google Gemini. הטקסט שאתם כותבים בחיפוש נשלח ל-Google, ו-Google רשאית להשתמש בו לשיפור השירותים שלה. אל תכתבו בחיפוש פרטים אישיים או מידע סודי. אנחנו שומרים את החיפושים ואת התוצאות כדי לתפעל ולשפר את השירות.',
      'נעביר מידע לגורם אחר רק אם החוק מחייב זאת, או בהסכמתכם.',
    ] },
    { title: 'עוגיות ואחסון בדפדפן', body: [
      'האתר אינו משתמש בעוגיות פרסום או במעקב של צד שלישי. אנחנו שומרים בדפדפן רק את מה שנדרש להפעלת האתר: המזהה האנונימי, בחירת השפה, ופרטי המחשבון כדי שלא תצטרכו להקליד אותם שוב. אפשר למחוק את כל אלה בכל עת דרך הגדרות הדפדפן.',
    ] },
    { title: 'כמה זמן אנחנו שומרים את המידע', body: [
      'אנחנו שומרים את פרטי החישובים והקשר כל עוד הם נחוצים למטרות שלמעלה, או כנדרש לפי דין. אפשר לבקש שנמחק אותם.',
    ] },
    { title: 'הזכויות שלכם', body: [
      `לפי חוק הגנת הפרטיות, אתם רשאים לעיין במידע שנשמר עליכם, ולבקש לתקן אותו או למחוק אותו אם הוא שגוי, לא שלם או לא מעודכן. לשם כך פנו אלינו במייל ${c.email}.`,
    ] },
    { title: 'אבטחת מידע', body: [
      'אנחנו נוקטים אמצעים סבירים לאבטחת המידע, ביניהם הצפנת התקשורת, הרשאות גישה מוגבלות, וגישה לנתונים למנהלי האתר בלבד. עם זאת, אף מערכת אינה חסינה לחלוטין.',
    ] },
    { title: 'שינויים במדיניות', body: [
      `ייתכן שנעדכן את המדיניות מעת לעת. תאריך העדכון האחרון: ${c.updated}.`,
    ] },
  ];
}

function privacyEn(): Section[] {
  const c = LEGAL_CONTACT;
  return [
    { title: 'Who we are', body: [`This site is operated by ${c.owner} ("we"), which controls the data collected here. Questions or requests about your data: ${c.email}.`] },
    { title: 'What we collect', body: [
      'Contact details you enter in the calculator: name and email (required), phone and company (optional).',
      'Calculation details: work name, production type, media, territory, duration and the resulting price.',
      'An anonymous identifier created automatically and kept in your browser (local storage), so we can recognise repeat use from the same browser and measure use of the site. It does not contain your name and is not used for advertising.',
      'Technical data logged automatically by our hosting providers, such as IP address, browser type and time of access.',
    ] },
    { title: 'Is it mandatory?', body: ['You are under no legal obligation to give us data. Without a name and email we cannot show a price estimate or get back to you about licensing.'] },
    { title: 'How we use it', body: [
      'To show a price estimate, contact you about licensing the work and prepare a quote.',
      'To run the site, prevent abuse and improve the service, for example through statistics on calculations and searches.',
      'We will not send you marketing without separate consent, and we never sell your data.',
    ] },
    { title: 'Who receives it', body: [
      'Data is stored by service providers that run the site for us: Supabase (database) and Netlify (hosting). Some keep data on servers outside Israel.',
      'AI song search is powered by Google Gemini. What you type in the search is sent to Google, which may use it to improve its services, so do not enter personal or confidential information. We keep searches and their results to run and improve the service.',
      'We share data with anyone else only where the law requires it or with your consent.',
    ] },
    { title: 'Cookies and browser storage', body: ['We use no advertising cookies or third-party tracking. We keep only what the site needs in your browser: the anonymous identifier, your language and your calculator details. You can clear these at any time in your browser settings.'] },
    { title: 'How long we keep it', body: ['As long as needed for the purposes above or as required by law. You can ask us to delete it.'] },
    { title: 'Your rights', body: [`Under the Israeli Privacy Protection Law you may inspect the data held about you and ask us to correct or delete it if it is wrong, incomplete or out of date. Write to ${c.email}.`] },
    { title: 'Security', body: ['We take reasonable measures to protect data, including encrypted connections, restricted access and admin-only access to the data. No system is completely secure.'] },
    { title: 'Changes', body: [`We may update this policy from time to time. Last updated: ${c.updated}.`] },
  ];
}

function accessibilityHe(): Section[] {
  const c = LEGAL_CONTACT;
  return [
    { title: 'המחויבות שלנו', body: [
      'אנחנו רוצים שהאתר יהיה נגיש לכל אחד ואחת, כולל אנשים עם מוגבלות. אנחנו פועלים להתאים אותו לתקן הישראלי ת"י 5568, שמבוסס על הנחיות WCAG ברמה AA.',
    ] },
    { title: 'מה עשינו', body: [
      'האתר בנוי כך שאפשר לנווט בו במקלדת, ותוויות השדות בטפסים מקושרות לשדות.',
      'יש באתר תמיכה בעברית מימין לשמאל ובאנגלית, וגודל הטקסט משתנה עם הגדלת התצוגה בדפדפן.',
      'הקפדנו על ניגודיות צבעים בטקסט ובכפתורים, ולתמונות יש טקסט חלופי.',
    ] },
    { title: 'מגבלות ידועות', body: [
      'ייתכן שחלקים באתר עדיין אינם נגישים במלואם. אנחנו ממשיכים לבדוק ולתקן. אם נתקלתם בבעיה, נשמח לשמוע ולתקן.',
    ] },
    { title: 'פנייה בנושא נגישות', body: [
      `רכז/ת הנגישות: ${c.accessibilityCoordinator}. מייל: ${c.email}. טלפון: ${c.phone}.`,
      'כדי שנוכל לטפל בפנייה, כתבו לנו איזה עמוד, מה ניסיתם לעשות, ובאיזה דפדפן או טכנולוגיה מסייעת השתמשתם.',
    ] },
    { title: 'עדכון ההצהרה', body: [`ההצהרה עודכנה בתאריך ${c.updated}.`] },
  ];
}

function accessibilityEn(): Section[] {
  const c = LEGAL_CONTACT;
  return [
    { title: 'Our commitment', body: ['We want this site to be usable by everyone, including people with disabilities, and are working to meet Israeli Standard 5568 (based on WCAG Level AA).'] },
    { title: 'What we have done', body: [
      'The site can be navigated by keyboard, and form fields have linked labels.',
      'It supports Hebrew (right to left) and English, and text scales with browser zoom.',
      'Text and buttons use sufficient colour contrast, and images have text alternatives.',
    ] },
    { title: 'Known limitations', body: ['Some parts may not yet be fully accessible. We keep testing and fixing; please tell us if you run into a problem.'] },
    { title: 'Contact about accessibility', body: [
      `Accessibility coordinator: ${c.accessibilityCoordinator}. Email: ${c.email}. Phone: ${c.phone}.`,
      'Please tell us the page, what you were trying to do and which browser or assistive technology you used.',
    ] },
    { title: 'Updates', body: [`Last updated: ${c.updated}.`] },
  ];
}

export default function LegalPage({ kind }: { kind: 'privacy' | 'accessibility' }) {
  const { t, i18n } = useTranslation();
  const he = i18n.language.startsWith('he');
  const sections = kind === 'privacy'
    ? (he ? privacyHe() : privacyEn())
    : (he ? accessibilityHe() : accessibilityEn());

  return (
    <main className="max-w-3xl mx-auto py-10 px-4">
      <article className="bg-white shadow-sm rounded-xl p-6 sm:p-10 border border-gray-100">
        <h1 className="text-2xl font-bold text-gray-800 mb-6">
          {kind === 'privacy' ? t('legal.privacy_title') : t('legal.accessibility_title')}
        </h1>
        {sections.map(section => (
          <section key={section.title} className="mb-6">
            <h2 className="text-lg font-semibold text-gray-800 mb-2">{section.title}</h2>
            {section.body.map((paragraph, i) => (
              <p key={i} className="text-gray-700 leading-relaxed mb-2">{paragraph}</p>
            ))}
          </section>
        ))}
      </article>
    </main>
  );
}
