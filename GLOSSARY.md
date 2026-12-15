# Becan — بيكان

An Arabic-first product that explains a university course to the student by voice, writing on a
board as it speaks, then questions them to confirm they understood.

## Language

Three different "languages" meet on one screen. They are independent and must never be conflated.

**Interface language** (لغة الواجهة):
The language of the product's own words — navigation, buttons, labels, marketing copy, policies.
Arabic is primary, English secondary. The student chooses it; it also sets the page direction.
_Avoid_: locale (in conversation), site language, app language

**Explanation language** (لغة الشرح):
The language the tutor speaks and writes on the board during a session. A Chapter offers one or
both (its Availability, decided by the backend). With two, the student chooses before the session
starts and it defaults to the interface language but is chosen separately; with one, the session
uses it and nothing is asked. A choice the student made earlier is kept, and ignored for a Chapter
that does not offer it.
_Avoid_: session language, tutor language, agent language

**Content language**:
The language a course's own material happens to be in — lesson names, slides, course names as
the university writes them. Neither the product nor the tutor translates it.
_Avoid_: course language, material language

## Account

**Account** (الحساب):
The student's one record with Becan: who they are (name, email, phone), how they sign in, and the
study facts that shape what they see (university, major). Nothing about the student lives outside
it. A student has exactly one Account.
_Avoid_: user, profile, student account, member

**Sign-in method** (طريقة الدخول):
How a student proves they own their Account: email and password, or Google. One Account can have
both. Google does not make a second Account, and an Account created with Google has no password
until the student adds one. Better Auth stores each method as an `account` row; that table is not our Account.
_Avoid_: login type, provider account

## Catalog

**Catalog** (الكتالوج):
Every Course Becan offers. Students choose from it; they never add to it.
_Avoid_: library, materials

**Course** (المقرر):
One university course as one Institution teaches it, split into Chapters. The same subject at two
Institutions is two Courses.
_Avoid_: subject, material (مادة), class

**Chapter** (الفصل):
One numbered part of a Course, and the unit a session teaches. A Chapter is either published, so
a student whose Plan opens it can start it, or announced as coming soon.
_Avoid_: unit, module, section

**Free chapter** (الفصل المجاني):
The one Chapter of a Course that every signed-in student can start on any Plan: the Course's
lowest-numbered published Chapter. The backend marks it (`free`), and the course page shows it with
a «مجاني» mark. Every other published Chapter is locked until the student's Plan opens it.
_Avoid_: trial, demo chapter, sample, first chapter (it is the first published one)

**Lesson** (الدرس):
One of the ordered parts a Chapter is taught in; a session moves through a Chapter's Lessons in
order. It is the smallest unit the student sees outside a session.
_Avoid_: topic (outside a session), part

**Enrollment** (التسجيل في المقرر):
A Course being in the student's courses (the home page lists them). It limits nothing: access comes
from the Plan, and the backend adds the Enrollment when a Session opens in the Course. The student
can remove a Course from their courses, which does not lock anything the Plan opens. An ended
Enrollment is kept, never erased, and a student holds at most one active Enrollment per Course.
_Avoid_: subscription, registration (that is creating an Account), membership, access

## Session

**Session** (الحصة):
One sitting in which the tutor teaches one student one Chapter, from the moment it starts until it
ends. A student has at most one Session open at a time.
_Avoid_: lesson, call, room, class; and never the sign-in sense of "session" (a Device session)

**Topic** (الموضوع):
One step inside a Lesson that the tutor marks while teaching it. It exists only inside a
session; nothing outside a session counts or shows Topics.
_Avoid_: lesson, section, step

**Checkpoint** (سؤال الفهم):
A question put to the student after a topic to confirm they understood it, asked and judged on the
device (the answer is a tap on a choice or a number typed in the field under the board). It is open
from the moment its ask has finished until the student answers or skips. After a wrong answer a
recorded explanation plays and it is asked again, once; each ask is opened and closed on its own.
Nothing about an answer is stored.
_Avoid_: question (alone), quiz, assessment, open question

**Student question** (سؤال الطالب):
A spoken question the student deliberately starts by pressing Ask, cutting the tutor off
mid-explanation. Outside a student question the tutor does not hear the student's voice.
_Avoid_: question (alone), interruption, voice message

## Plans

**Plan** (الباقة):
What a student may open and how many Live answers they get. Every student is on exactly one Plan at a
time: Free (the Free chapter of every Course, and 10 Live answers every Period), Single course (every
Chapter of one Course) or All courses (every Chapter of every Course, including Courses added later), the
paid two until the Term end ("until the end of finals"). Each Plan carries its **scope** (`free-chapter`,
`one-course`, `all-courses`), its Price, an optional struck-through price and its Term end. No Plan limits
Session time (ADR 0007). A paid Plan's Live answer cap is never shown on the pricing pages; only the
Terms' fair-use section states it.
_Avoid_: tier, subscription, package, خطة

**Price** (السعر):
What a Plan costs for the whole term, VAT included, with the struck-through price beside it on the cards;
the Free Plan's is 0. The site collects no payment: the student pays once by bank transfer, arranged with
customer service on WhatsApp, and staff activate the Plan. So a Price is shown, never collected, and no
page promises a card, a gateway or a renewal.
_Avoid_: fee, subscription cost, monthly price, per Period (a Period is the Free cap's 30 days)

**Listed** (معروضة):
A Plan shown on the pricing pages (the landing Pricing section, `/plans` and `/checkout`). The backend decides which Plans are
Listed; an unlisted Plan has no card and no checkout, and a paid Plan past its Term end is not Listed. When no paid Plan is
Listed the pages show the Free card and a line that the next term's offer opens soon.
_Avoid_: public, visible, active

**Allowance** (ما تفتحه باقتك):
What the student's Plan opens: its scope (the Free chapter only, one Course, all Courses), the Course
a Single course Plan names, the Term end, and the Live answer cap. It carries no Sessions, minutes or
Course slots. The web reads it as `GET /me/allowance`.
_Avoid_: quota, credits, balance, الحصة (that is a Session)

**Live answer** (الأسئلة):
The tutor's reply to a Student question, drawn and spoken on the Stage. It is the one thing a Plan counts:
Free gets 10 per Period, a paid Plan has a fair-use cap that no pricing page shows. Arabic copy names the
count «الأسئلة» (singular «سؤال»; 3 to 10 take the feminine form: «ثلاثة أسئلة», «10 أسئلة»), by the owner's
decision of 2026-12-15. English copy keeps "Live answers".
_Avoid_: in Arabic «إجابات حيّة», «الإجابات الحيّة», «إجابات مباشرة»; in English, answer (alone)

**Usage**:
Retired as a web term: no Plan counts minutes, Sessions or Courses, so the web shows no usage. The
Live answer count is the only number a Plan limits, and its screen belongs to its own ticket.
_Avoid_: consumption, spend

**Period** (الاستخدام الشهري):
The 30-day window the Free Plan's Live answer cap applies to; a paid Plan runs until its Term end
instead. When one Period ends the next begins. Arabic copy says «الاستخدام الشهري» (or «شهريًا» where an
adverb reads better, "10 أسئلة شهريًا"), by the owner's decision of 2026-12-15, which replaced the
earlier rule never to say month in Arabic. English copy still says "Period" or "every 30 days".
_Avoid_: month (in English copy), billing cycle, cycle (alone); in Arabic «الدورة», «دورة الاستخدام», «الفترة»
