# Jobs & Careers (`jobs`)

Job search and applications plus employer research: find postings, apply with the saved profile, track applications, set alerts, and look up company ratings and salaries. Search results carry salary range, company rating and an easyApply flag, so applying is two calls; screening questions are answered by the user, never invented.

Examples: indeed.com, linkedin.com, glassdoor.com, craigslist.org. Schema.org: JobPosting, Organization, EmployerAggregateRating, Occupation, MonetaryAmountDistribution, ApplyAction.

## Tools

Legend: [R] read-only, [W] mutating, [C] consequential, [U] returns untrusted content, [A] requires sign-in.

```ts
// [R] Search job postings by title/keywords and location with optional remote, employment type, salary and recency filters. Results include jobPostingId, company (companyId, rating), salary range and easyApply — enough to apply_to_job or get_company directly.
search_jobs(query: string, location?: string, workplaceType?: ("onsite"|"hybrid"|"remote")[], employmentType?: "FULL_TIME"|"PART_TIME"|"CONTRACTOR"|"TEMPORARY"|"INTERN", minSalary?: number, postedWithinDays?: integer, easyApplyOnly?: boolean, sort?: "relevance"|"date"|"salary", limit?: integer, cursor?: string) => { items: JobSummary[], totalResults?: integer, nextCursor?: string }

// [RU] Full job posting: description, qualifications, benefits, applicant count and the screening questions (questionId) that apply_to_job needs answered. Use when the user asks about details not in search results.
get_job_posting(jobPostingId: string) => { job: JobSummary, description?: string, qualifications?: string[], jobBenefits?: string[], applicantCount?: integer, applicationQuestions?: { questionId: string, label: string, required?: boolean, options?: string[] }[] }

// [WA] Save a job posting to the user's saved jobs to revisit or apply later, or unsave it with saved=false.
save_job(jobPostingId: string, saved?: boolean) => { jobPostingId: string, saved: boolean }

// [WCUA] Submit an Easy Apply application with the user's saved profile and resume. If required screening questions are unanswered, nothing is submitted and it returns missingQuestions — ask the user and call again with answers; never invent them. Non-Easy-Apply jobs return externalApplyUrl.
apply_to_job(jobPostingId: string, resumeId?: string, coverLetter?: string, answers?: { questionId: string, value: string }[]) => { applicationId?: string, applicationStatus: "submitted"|"needs_answers"|"external", missingQuestions?: { questionId: string, label: string, options?: string[] }[], externalApplyUrl?: string }

// [RA] List the user's job applications, newest first, with company, date applied and current status (viewed, interviewing, rejected...). Answers 'did I hear back' in one call.
list_applications(query?: string, applicationStatus?: "active"|"submitted"|"viewed"|"interviewing"|"offer"|"rejected"|"withdrawn", limit?: integer) => { applications: ({ applicationId: string, jobPostingId: string, title: string, companyName: string, dateApplied?: string, applicationStatus: "submitted"|"viewed"|"interviewing"|"offer"|"rejected"|"withdrawn", statusUpdated?: string })[] }

// [WA] Save a job search so the user is emailed/notified about new matching postings. Takes the same core filters as search_jobs.
create_job_alert(query: string, location?: string, workplaceType?: ("onsite"|"hybrid"|"remote")[], employmentType?: "FULL_TIME"|"PART_TIME"|"CONTRACTOR"|"TEMPORARY"|"INTERN", minSalary?: number, frequency?: "instant"|"daily"|"weekly") => { alertId: string, name?: string, frequency?: string }

// [RU] Employer profile for a companyId from search results (or a company name): size, industry, overall and category ratings, CEO approval, pros/cons highlights and recent employee reviews.
get_company(companyId: string) => { companyId: string, name: string, industry?: string, numberOfEmployees?: string, headquarters?: string, ratingValue?: number, reviewCount?: integer, categoryRatings?: Record<string, number>, ceoApprovalPercent?: number, recommendPercent?: number, pros?: string[], cons?: string[], reviews?: { ratingValue?: number, headline?: string, reviewBody?: string, jobTitle?: string, datePublished?: string }[] }

// [R] Base pay distribution (10th-90th percentile, median) for a job title in a location, optionally at a specific company or experience level. Use for 'how much does X make' or offer comparisons.
get_salary_estimate(occupation: string, location?: string, companyId?: string, yearsExperience?: integer) => { occupation: string, location?: string, currency: string, unitText: "HOUR"|"YEAR", percentile10?: number, percentile25?: number, median: number, percentile75?: number, percentile90?: number, additionalPayMedian?: number, sampleSize?: integer }

```

## Entities

```ts
type JobSummary = { jobPostingId: string, title: string, hiringOrganization: { companyId?: string, name: string, ratingValue?: number }, jobLocation: string, workplaceType?: "onsite"|"hybrid"|"remote", employmentType?: "FULL_TIME"|"PART_TIME"|"CONTRACTOR"|"TEMPORARY"|"INTERN", baseSalary?: { minValue?: number, maxValue?: number, currency?: string, unitText?: "HOUR"|"YEAR" }, datePosted?: string, easyApply?: boolean, url?: string }
```

## CUJs (optimal paths)

- **Find jobs matching title, location and pay** (high, 1 call): `search_jobs({ query: $user.query, location: $user.location })`
- **Read a posting's requirements and benefits** (high, 2 calls): `search_jobs({ query: $user.query })` → `get_job_posting({ jobPostingId: $steps.0.items.0.jobPostingId })`
- **Find a job and Easy Apply with my saved profile** (high, 2 calls): `search_jobs({ query: $user.query, location: $user.location, easyApplyOnly: true })` → `apply_to_job({ jobPostingId: $steps.0.items.0.jobPostingId })`
- **Save the job on screen for later** (medium, 1 call): `save_job({ jobPostingId: $user.jobPostingId })`
- **Did I hear back from a company?** (high, 1 call): `list_applications({ query: $user.query })`
- **Get notified about new matching jobs** (medium, 1 call): `create_job_alert({ query: $user.query, location: $user.location })`
- **What is it like to work at a company?** (high, 1 call): `get_company({ companyId: $user.companyId })`
- **How much does a role pay in my area?** (medium, 1 call): `get_salary_estimate({ occupation: $user.occupation, location: $user.location })`
