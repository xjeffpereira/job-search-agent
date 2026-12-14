-- CreateEnum
CREATE TYPE "SeniorityLevel" AS ENUM ('JUNIOR', 'PLENO', 'SENIOR', 'SPECIALIST');

-- CreateEnum
CREATE TYPE "WorkModality" AS ENUM ('REMOTE', 'HYBRID', 'ONSITE');

-- CreateEnum
CREATE TYPE "ContractType" AS ENUM ('CLT', 'PJ', 'FREELANCE', 'OTHER');

-- CreateEnum
CREATE TYPE "DataSourceOrigin" AS ENUM ('EXTRACTED', 'MANUAL');

-- CreateEnum
CREATE TYPE "SkillCategory" AS ENUM ('TECHNICAL', 'BEHAVIORAL', 'LANGUAGE', 'TOOL');

-- CreateEnum
CREATE TYPE "JobSourceProvider" AS ENUM ('GREENHOUSE', 'LEVER', 'ASHBY', 'WORKABLE', 'RSS', 'MANUAL_URL', 'EMAIL_ALERT', 'GUPY', 'LINKEDIN', 'INDEED', 'INFOJOBS', 'GLASSDOOR', 'CAREER_SITE');

-- CreateEnum
CREATE TYPE "JobSourceTier" AS ENUM ('TIER_1_AUTHORIZED', 'TIER_2_ASSISTED', 'TEST_MOCK');

-- CreateEnum
CREATE TYPE "IntegrationMethod" AS ENUM ('OFFICIAL_API', 'PUBLIC_FEED', 'USER_INGESTION', 'ASSISTED_ONLY', 'MOCK');

-- CreateEnum
CREATE TYPE "ExecutionMode" AS ENUM ('API', 'BROWSER_ASSISTED', 'MANUAL');

-- CreateEnum
CREATE TYPE "JobStatus" AS ENUM ('NEW', 'ANALYZED', 'DISCARDED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "CompatibilityClassification" AS ENUM ('HIGH', 'INTERMEDIATE', 'LOW');

-- CreateEnum
CREATE TYPE "AnalysisRecommendation" AS ENUM ('RECOMMEND', 'REVIEW', 'SKIP');

-- CreateEnum
CREATE TYPE "ApplicationStatus" AS ENUM ('DRAFT', 'PENDING_REVIEW', 'APPROVED', 'PROCESSING', 'SUBMITTED', 'FAILED', 'NEEDS_ACTION', 'CANCELLED', 'REJECTED');

-- CreateEnum
CREATE TYPE "PostSubmissionOutcome" AS ENUM ('NONE', 'INTERVIEW', 'OFFER', 'REJECTED_BY_COMPANY', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "ResponseSource" AS ENUM ('AI_SUGGESTED', 'USER_EDITED');

-- CreateEnum
CREATE TYPE "LogActor" AS ENUM ('USER', 'WORKER', 'SYSTEM');

-- CreateEnum
CREATE TYPE "EmailDeliveryStatus" AS ENUM ('PENDING', 'SENT', 'FAILED', 'SKIPPED');

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "password_reset_expires_at" TIMESTAMP(3),
ADD COLUMN     "password_reset_token_hash" TEXT,
ADD COLUMN     "token_version" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "professional_profiles" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "headline" TEXT,
    "summary" TEXT,
    "target_roles" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "seniority_levels" "SeniorityLevel"[] DEFAULT ARRAY[]::"SeniorityLevel"[],
    "work_modalities" "WorkModality"[] DEFAULT ARRAY[]::"WorkModality"[],
    "contract_types" "ContractType"[] DEFAULT ARRAY[]::"ContractType"[],
    "salary_min" INTEGER,
    "salary_max" INTEGER,
    "currency" TEXT NOT NULL DEFAULT 'BRL',
    "location" TEXT,
    "languages" JSONB NOT NULL DEFAULT '[]',
    "confirmed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "professional_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "resumes" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "original_file_name" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "file_size_bytes" INTEGER NOT NULL,
    "file_sha256" TEXT NOT NULL,
    "storage_key" TEXT NOT NULL,
    "extracted_raw_text" TEXT,
    "parsed_json" JSONB,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "confirmed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "resumes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "experiences" (
    "id" TEXT NOT NULL,
    "profile_id" TEXT NOT NULL,
    "company" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "start_date" TIMESTAMP(3),
    "end_date" TIMESTAMP(3),
    "is_current" BOOLEAN NOT NULL DEFAULT false,
    "description" TEXT,
    "source" "DataSourceOrigin" NOT NULL DEFAULT 'EXTRACTED',
    "is_confirmed" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "experiences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "skills" (
    "id" TEXT NOT NULL,
    "profile_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" "SkillCategory" NOT NULL DEFAULT 'TECHNICAL',
    "level" TEXT,
    "source" "DataSourceOrigin" NOT NULL DEFAULT 'EXTRACTED',
    "is_confirmed" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "skills_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "education" (
    "id" TEXT NOT NULL,
    "profile_id" TEXT NOT NULL,
    "institution" TEXT NOT NULL,
    "degree" TEXT,
    "field_of_study" TEXT,
    "start_date" TIMESTAMP(3),
    "end_date" TIMESTAMP(3),
    "source" "DataSourceOrigin" NOT NULL DEFAULT 'EXTRACTED',
    "is_confirmed" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "education_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "certifications" (
    "id" TEXT NOT NULL,
    "profile_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "issuer" TEXT,
    "issued_at" TIMESTAMP(3),
    "expires_at" TIMESTAMP(3),
    "credential_url" TEXT,
    "source" "DataSourceOrigin" NOT NULL DEFAULT 'EXTRACTED',
    "is_confirmed" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "certifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "search_configs" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "roles" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "keywords" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "excluded_keywords" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "seniorities" "SeniorityLevel"[] DEFAULT ARRAY[]::"SeniorityLevel"[],
    "modalities" "WorkModality"[] DEFAULT ARRAY[]::"WorkModality"[],
    "contract_types" "ContractType"[] DEFAULT ARRAY[]::"ContractType"[],
    "salary_min" INTEGER,
    "salary_max" INTEGER,
    "location" TEXT,
    "language" TEXT NOT NULL DEFAULT 'Português',
    "min_compatibility_score" INTEGER NOT NULL DEFAULT 75,
    "interval_minutes" INTEGER NOT NULL DEFAULT 120,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "is_paused" BOOLEAN NOT NULL DEFAULT false,
    "last_run_at" TIMESTAMP(3),
    "next_run_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "search_configs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "job_sources" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "provider" "JobSourceProvider" NOT NULL,
    "display_name" TEXT NOT NULL,
    "tier" "JobSourceTier" NOT NULL,
    "integration_method" "IntegrationMethod" NOT NULL,
    "search_available" BOOLEAN NOT NULL DEFAULT false,
    "apply_mode" "ExecutionMode" NOT NULL DEFAULT 'MANUAL',
    "requires_auth" BOOLEAN NOT NULL DEFAULT false,
    "limitations" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "config_json" JSONB NOT NULL DEFAULT '{}',
    "is_enabled" BOOLEAN NOT NULL DEFAULT true,
    "last_sync_at" TIMESTAMP(3),
    "last_sync_status" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "job_sources_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "jobs" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "source_id" TEXT NOT NULL,
    "external_id" TEXT,
    "url" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "company" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "modality" "WorkModality",
    "contract_type" "ContractType",
    "seniority" "SeniorityLevel",
    "location" TEXT,
    "salary_min" INTEGER,
    "salary_max" INTEGER,
    "salary_disclosed" BOOLEAN NOT NULL DEFAULT false,
    "dedup_fingerprint" TEXT NOT NULL,
    "duplicate_of_job_id" TEXT,
    "status" "JobStatus" NOT NULL DEFAULT 'NEW',
    "published_at" TIMESTAMP(3),
    "expires_at" TIMESTAMP(3),
    "last_checked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "job_analysis" (
    "id" TEXT NOT NULL,
    "job_id" TEXT NOT NULL,
    "resume_id" TEXT NOT NULL,
    "resume_version" INTEGER NOT NULL,
    "model" TEXT NOT NULL,
    "prompt_version" TEXT NOT NULL,
    "tokens_used" INTEGER NOT NULL DEFAULT 0,
    "score" INTEGER NOT NULL,
    "score_breakdown_json" JSONB NOT NULL,
    "classification" "CompatibilityClassification" NOT NULL,
    "strengths" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "gaps" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "missing_mandatory_requirements" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "mandatory_requirements_met" BOOLEAN NOT NULL,
    "recommendation" "AnalysisRecommendation" NOT NULL,
    "explanation" TEXT NOT NULL,
    "raw_validated_json" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "job_analysis_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "applications" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "job_id" TEXT NOT NULL,
    "resume_id" TEXT NOT NULL,
    "resume_version" INTEGER NOT NULL,
    "status" "ApplicationStatus" NOT NULL DEFAULT 'DRAFT',
    "outcome_status" "PostSubmissionOutcome" NOT NULL DEFAULT 'NONE',
    "execution_mode" "ExecutionMode" NOT NULL DEFAULT 'BROWSER_ASSISTED',
    "cover_letter" TEXT,
    "missing_fields" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "approved_snapshot" JSONB,
    "approved_content_hash" TEXT,
    "approved_at" TIMESTAMP(3),
    "approval_invalidated_at" TIMESTAMP(3),
    "idempotency_key" TEXT NOT NULL,
    "submission_confirmation_ref" TEXT,
    "submitted_at" TIMESTAMP(3),
    "failure_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "applications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "application_responses" (
    "id" TEXT NOT NULL,
    "application_id" TEXT NOT NULL,
    "question_key" TEXT NOT NULL,
    "question_label" TEXT NOT NULL,
    "answer_text" TEXT NOT NULL,
    "is_required" BOOLEAN NOT NULL DEFAULT false,
    "source" "ResponseSource" NOT NULL DEFAULT 'AI_SUGGESTED',
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "application_responses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "application_logs" (
    "id" TEXT NOT NULL,
    "application_id" TEXT NOT NULL,
    "event_type" TEXT NOT NULL,
    "previous_status" "ApplicationStatus",
    "new_status" "ApplicationStatus",
    "actor" "LogActor" NOT NULL,
    "message" TEXT NOT NULL,
    "metadata_json" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "application_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_configs" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "email_enabled" BOOLEAN NOT NULL DEFAULT true,
    "dashboard_enabled" BOOLEAN NOT NULL DEFAULT true,
    "notify_new_compatible_job" BOOLEAN NOT NULL DEFAULT true,
    "notify_pending_approval" BOOLEAN NOT NULL DEFAULT true,
    "notify_submission_result" BOOLEAN NOT NULL DEFAULT true,
    "notify_needs_action" BOOLEAN NOT NULL DEFAULT true,
    "daily_summary_hour" INTEGER NOT NULL DEFAULT 18,
    "timezone" TEXT NOT NULL DEFAULT 'America/Sao_Paulo',
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "notification_configs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "entity_type" TEXT,
    "entity_id" TEXT,
    "read_at" TIMESTAMP(3),
    "email_status" "EmailDeliveryStatus" NOT NULL DEFAULT 'PENDING',
    "email_error" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "automation_configs" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "automation_enabled" BOOLEAN NOT NULL DEFAULT false,
    "default_mode" "ExecutionMode" NOT NULL DEFAULT 'BROWSER_ASSISTED',
    "max_applications_per_day" INTEGER NOT NULL DEFAULT 5,
    "is_paused" BOOLEAN NOT NULL DEFAULT false,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "automation_configs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "professional_profiles_user_id_key" ON "professional_profiles"("user_id");

-- CreateIndex
CREATE INDEX "resumes_user_id_is_active_idx" ON "resumes"("user_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "resumes_user_id_version_key" ON "resumes"("user_id", "version");

-- CreateIndex
CREATE INDEX "experiences_profile_id_idx" ON "experiences"("profile_id");

-- CreateIndex
CREATE UNIQUE INDEX "skills_profile_id_name_key" ON "skills"("profile_id", "name");

-- CreateIndex
CREATE INDEX "education_profile_id_idx" ON "education"("profile_id");

-- CreateIndex
CREATE INDEX "certifications_profile_id_idx" ON "certifications"("profile_id");

-- CreateIndex
CREATE INDEX "search_configs_user_id_is_active_is_paused_idx" ON "search_configs"("user_id", "is_active", "is_paused");

-- CreateIndex
CREATE UNIQUE INDEX "job_sources_user_id_provider_key" ON "job_sources"("user_id", "provider");

-- CreateIndex
CREATE INDEX "jobs_user_id_status_created_at_idx" ON "jobs"("user_id", "status", "created_at" DESC);

-- CreateIndex
CREATE INDEX "jobs_user_id_dedup_fingerprint_idx" ON "jobs"("user_id", "dedup_fingerprint");

-- CreateIndex
CREATE INDEX "job_analysis_job_id_score_idx" ON "job_analysis"("job_id", "score" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "job_analysis_job_id_resume_id_prompt_version_key" ON "job_analysis"("job_id", "resume_id", "prompt_version");

-- CreateIndex
CREATE UNIQUE INDEX "applications_idempotency_key_key" ON "applications"("idempotency_key");

-- CreateIndex
CREATE INDEX "applications_user_id_status_updated_at_idx" ON "applications"("user_id", "status", "updated_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "application_responses_application_id_question_key_key" ON "application_responses"("application_id", "question_key");

-- CreateIndex
CREATE INDEX "application_logs_application_id_created_at_idx" ON "application_logs"("application_id", "created_at" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "notification_configs_user_id_key" ON "notification_configs"("user_id");

-- CreateIndex
CREATE INDEX "notifications_user_id_read_at_created_at_idx" ON "notifications"("user_id", "read_at", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "automation_configs_user_id_key" ON "automation_configs"("user_id");

-- AddForeignKey
ALTER TABLE "professional_profiles" ADD CONSTRAINT "professional_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resumes" ADD CONSTRAINT "resumes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "experiences" ADD CONSTRAINT "experiences_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "professional_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "skills" ADD CONSTRAINT "skills_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "professional_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "education" ADD CONSTRAINT "education_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "professional_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "certifications" ADD CONSTRAINT "certifications_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "professional_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "search_configs" ADD CONSTRAINT "search_configs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_sources" ADD CONSTRAINT "job_sources_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_source_id_fkey" FOREIGN KEY ("source_id") REFERENCES "job_sources"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_duplicate_of_job_id_fkey" FOREIGN KEY ("duplicate_of_job_id") REFERENCES "jobs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_analysis" ADD CONSTRAINT "job_analysis_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "jobs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_analysis" ADD CONSTRAINT "job_analysis_resume_id_fkey" FOREIGN KEY ("resume_id") REFERENCES "resumes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "applications" ADD CONSTRAINT "applications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "applications" ADD CONSTRAINT "applications_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "jobs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "applications" ADD CONSTRAINT "applications_resume_id_fkey" FOREIGN KEY ("resume_id") REFERENCES "resumes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "application_responses" ADD CONSTRAINT "application_responses_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "application_logs" ADD CONSTRAINT "application_logs_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_configs" ADD CONSTRAINT "notification_configs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "automation_configs" ADD CONSTRAINT "automation_configs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Partial unique index for RN001: at most one active application per user and job
CREATE UNIQUE INDEX "applications_one_active_per_job_idx"
ON "applications" ("user_id", "job_id")
WHERE "status" NOT IN ('CANCELLED', 'REJECTED') AND "deleted_at" IS NULL;

-- Partial unique index for external job IDs per user and source
CREATE UNIQUE INDEX "jobs_user_source_external_id_idx"
ON "jobs" ("user_id", "source_id", "external_id")
WHERE "external_id" IS NOT NULL AND "deleted_at" IS NULL;

-- Partial unique index for active job URLs per user
CREATE UNIQUE INDEX "jobs_user_url_active_idx"
ON "jobs" ("user_id", "url")
WHERE "deleted_at" IS NULL;
