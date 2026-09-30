# Education & Online Learning (`education`)

Course marketplaces, LMSs and practice apps: find and enroll in courses, resume where you left off, study a topic, practice, and track assignments and progress. Course results carry the next session's courseInstanceId and enrollments/assignments carry the lessonId to open, so enrolling and resuming are each two calls.

Examples: coursera.org, duolingo.com, khanacademy.org. Schema.org: Course, CourseInstance, LearningResource, Quiz, EducationalOccupationalCredential.

Extensions: Enrollment (Schema.org models enrolling as RegisterAction and offerings as CourseInstance, but has no type for a learner's ongoing enrollment record (progress, next lesson, certificate).); Assignment (Schema.org has no type for graded coursework with a due date and submission status; Quiz/LearningResource describe content, not the learner's obligation.)

## Tools

Legend: [R] read-only, [W] mutating, [C] consequential, [U] returns untrusted content, [A] requires sign-in.

```ts
// [R] Search the course catalog by topic with optional filters (level, language, free, certificate, length, provider). Results include provider, rating, duration, price, credential and the next session's courseInstanceId — enough to call enroll_course without get_course.
search_courses(query: string, educationalLevel?: "Beginner"|"Intermediate"|"Advanced", inLanguage?: string, isAccessibleForFree?: boolean, hasCertificate?: boolean, maxHours?: integer, provider?: string, sort?: "relevance"|"rating"|"popular"|"newest", limit?: integer, cursor?: string) => { courses: CourseSummary[], nextCursor?: string }

// [RU] Full details for one course: description, prerequisites, syllabus, instructors, all upcoming sessions (courseInstanceId) and top reviews. Use when the user asks about content, workload or a specific start date.
get_course(courseId: string) => { course: CourseSummary, description?: string, coursePrerequisites?: string[], syllabusSections?: { name?: string, timeRequired?: string }[], instructors?: string[], sessions?: ({ courseInstanceId: string, startDate: string, endDate?: string, courseMode?: "self_paced"|"scheduled"|"live" })[], reviews?: { ratingValue?: number, reviewBody?: string }[] }

// [WCA] Enroll the user in a course (optionally a specific session). 'audit' is free; 'certificate' charges the saved payment method or starts the offered free trial. Only call when the user asked to enroll; returns the first lesson for begin_lesson.
enroll_course(courseId: string, courseInstanceId?: string, enrollmentType?: "audit"|"certificate") => { enrollmentId: string, courseId: string, enrollmentStatus: "active"|"starts_later"|"payment_required"|"waitlisted", startDate?: string, charged?: PriceSpecification, firstLesson?: LessonRef, url?: string }

// [RA] List the user's enrolled courses with progress, the next lesson to take (lessonId), next deadline and certificate link when completed, plus the current streak. Answers 'where was I?' and 'how am I doing?' in one call.
list_enrollments(status?: "in_progress"|"completed"|"all", query?: string, limit?: integer) => { enrollments: EnrollmentSummary[], streakDays?: integer }

// [R] Find individual lessons — videos, articles, practice exercises or quizzes — on a topic, optionally by grade/level or within one course. Results carry lessonId for begin_lesson; no enrollment needed.
search_lessons(query: string, learningResourceType?: "video"|"article"|"exercise"|"quiz", educationalLevel?: string, courseId?: string, limit?: integer) => { lessons: { lessonId: string, name: string, learningResourceType: string, courseName?: string, educationalLevel?: string, timeRequired?: string, url?: string }[] }

// [W] Open a lesson, exercise, quiz or assignment in the page and hand off to the learner. Does not answer questions, submit work or mark anything complete.
begin_lesson(lessonId: string) => { lesson: LessonRef, courseName?: string, url: string }

// [WA] Start an adaptive practice session in the page: daily practice (keeps the streak), review of past mistakes, or a drill on one skill. Use for 'practice' or 'review'; use begin_lesson to continue new course material.
begin_practice_session(mode?: "daily_practice"|"review_mistakes"|"skill", courseId?: string, skill?: string, durationMinutes?: integer) => { name?: string, courseName?: string, numberOfQuestions?: integer, streakDays?: integer, url: string }

// [RA] List the user's assignments, quizzes and exams across enrolled courses (or one course) with due dates, status and grades, soonest due first. Each carries lessonId so begin_lesson can open it.
list_assignments(status?: "upcoming"|"overdue"|"submitted"|"graded"|"all", courseId?: string, dueBefore?: string, limit?: integer) => { assignments: ({ assignmentId: string, lessonId: string, name: string, courseId?: string, courseName: string, dueDate: string, status: "upcoming"|"overdue"|"submitted"|"graded", grade?: string })[] }

```

## Entities

```ts
type CourseSummary = { courseId: string, name: string, provider: string, educationalLevel?: "Beginner"|"Intermediate"|"Advanced"|"AllLevels", inLanguage?: string, ratingValue?: number, reviewCount?: integer, timeRequired?: string, isAccessibleForFree?: boolean, price?: number, priceCurrency?: string, educationalCredentialAwarded?: string, nextSession?: { courseInstanceId: string, startDate: string, courseMode?: "self_paced"|"scheduled"|"live" }, url?: string }
type PriceSpecification = { price: number, priceCurrency: string }
type LessonRef = { lessonId: string, name: string, learningResourceType?: "video"|"article"|"exercise"|"quiz"|"assignment", timeRequired?: string }
type EnrollmentSummary = { enrollmentId: string, courseId: string, name: string, provider?: string, progressPercent: number, nextLesson?: LessonRef, nextDueDate?: string, completed?: boolean, certificateUrl?: string }
```

## CUJs (optimal paths)

- **Find a course and enroll** (high, 2 calls): `search_courses({ query: $user.query })` → `enroll_course({ courseId: $steps.0.courses.0.courseId, courseInstanceId: $steps.0.courses.0.nextSession.courseInstanceId })`
- **Check a course's syllabus, prerequisites or start dates** (medium, 2 calls): `search_courses({ query: $user.query })` → `get_course({ courseId: $steps.0.courses.0.courseId })`
- **Pick up where I left off** (high, 2 calls): `list_enrollments({ query: $user.query })` → `begin_lesson({ lessonId: $steps.0.enrollments.0.nextLesson.lessonId })`
- **Watch a video or practice exercises on a topic** (high, 2 calls): `search_lessons({ query: $user.query, learningResourceType: $user.learningResourceType })` → `begin_lesson({ lessonId: $steps.0.lessons.0.lessonId })`
- **Do today's practice / keep my streak** (high, 1 call): `begin_practice_session({ mode: "daily_practice" })`
- **What's due soon?** (high, 1 call): `list_assignments({ status: "upcoming", dueBefore: $user.dueBefore })`
- **Open an upcoming assignment** (medium, 2 calls): `list_assignments({ status: "upcoming" })` → `begin_lesson({ lessonId: $steps.0.assignments.0.lessonId })`
- **Check progress or get a certificate** (medium, 1 call): `list_enrollments({ status: "all" })`
