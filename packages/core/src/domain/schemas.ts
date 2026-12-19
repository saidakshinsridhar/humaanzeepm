import { z } from 'zod';

export const RoleSchema = z.enum(['owner', 'admin', 'member']);
export type Role = z.infer<typeof RoleSchema>;

export const PrioritySchema = z.enum(['urgent', 'high', 'medium', 'low', 'none']);
export type Priority = z.infer<typeof PrioritySchema>;

export const StateCategorySchema = z.enum([
  'backlog',
  'unstarted',
  'started',
  'completed',
  'cancelled',
]);
export type StateCategory = z.infer<typeof StateCategorySchema>;

export const ProjectKeySchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{2,8}$/, 'Project key must be 2-8 uppercase alphanumeric characters');

export const WorkspaceSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).max(120),
  slug: z.string().min(1).max(80).regex(/^[a-z0-9-]+$/),
  created_at: z.string(),
});
export type Workspace = z.infer<typeof WorkspaceSchema>;

export const WorkspaceMemberSchema = z.object({
  workspace_id: z.string().uuid(),
  user_id: z.string().uuid(),
  role: RoleSchema,
  email: z.string().email().optional(),
  display_name: z.string().optional(),
  created_at: z.string(),
});
export type WorkspaceMember = z.infer<typeof WorkspaceMemberSchema>;

export const ProjectSchema = z.object({
  id: z.string().uuid(),
  workspace_id: z.string().uuid(),
  key: ProjectKeySchema,
  name: z.string().min(1).max(120),
  issue_seq: z.number().int().nonnegative(),
  created_at: z.string(),
});
export type Project = z.infer<typeof ProjectSchema>;

export const StateSchema = z.object({
  id: z.string().uuid(),
  project_id: z.string().uuid(),
  name: z.string().min(1).max(60),
  category: StateCategorySchema,
  color: z.string().min(4).max(32),
  position: z.string().min(1),
});
export type State = z.infer<typeof StateSchema>;

export const IssueSchema = z.object({
  id: z.string().uuid(),
  project_id: z.string().uuid(),
  workspace_id: z.string().uuid(),
  seq_id: z.number().int().positive(),
  title: z.string().min(1).max(300),
  description_md: z.string(),
  state_id: z.string().uuid(),
  priority: PrioritySchema,
  assignee_id: z.string().uuid().nullable(),
  position: z.string().min(1),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  labels: z.array(z.string().min(1).max(40)),
  git_branch: z.string().max(200).nullable(),
  pr_url: z.string().url().max(500).nullable(),
  version: z.number().int().positive(),
  created_by: z.string().uuid(),
  created_at: z.string(),
  updated_at: z.string(),
  comment_count: z.number().int().nonnegative().optional(),
});
export type Issue = z.infer<typeof IssueSchema>;

export const AllowedEmailSchema = z.object({
  workspace_id: z.string().uuid(),
  email: z.string().email(),
  role: RoleSchema,
  display_name: z.string().max(120).nullable().optional(),
  created_at: z.string(),
});
export type AllowedEmail = z.infer<typeof AllowedEmailSchema>;

export const AddAllowedEmailInputSchema = z.object({
  email: z.string().trim().toLowerCase().email('Valid email required'),
  role: RoleSchema.optional().default('member'),
  display_name: z.string().trim().max(120).nullable().optional(),
});
export type AddAllowedEmailInput = z.infer<typeof AddAllowedEmailInputSchema>;

export const IssueCommentSchema = z.object({
  id: z.string().uuid(),
  issue_id: z.string().uuid(),
  author_id: z.string().uuid(),
  author_name: z.string().optional(),
  body_md: z.string().min(1).max(20000),
  created_at: z.string(),
});
export type IssueComment = z.infer<typeof IssueCommentSchema>;

export const CreateWorkspaceInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(2)
    .max(60)
    .regex(/^[a-z0-9-]+$/, 'Slug must contain lowercase letters, numbers, and hyphens only'),
});
export type CreateWorkspaceInput = z.infer<typeof CreateWorkspaceInputSchema>;

export const CreateProjectInputSchema = z.object({
  workspace_id: z.string().uuid(),
  key: ProjectKeySchema,
  name: z.string().trim().min(1).max(120),
});
export type CreateProjectInput = z.infer<typeof CreateProjectInputSchema>;

export const CreateIssueInputSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(300),
  description_md: z.string().max(50000).optional().default(''),
  state_id: z.string().uuid().optional(),
  priority: PrioritySchema.optional().default('none'),
  assignee_id: z.string().uuid().nullable().optional().default(null),
  due_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional()
    .default(null),
  labels: z.array(z.string().trim().min(1).max(40)).max(20).optional().default([]),
  git_branch: z.string().trim().max(200).nullable().optional().default(null),
  pr_url: z.string().trim().url().max(500).nullable().optional().default(null),
  position: z.string().min(1).optional(),
});
export type CreateIssueInput = z.infer<typeof CreateIssueInputSchema>;

export const UpdateIssueInputSchema = z.object({
  expectedVersion: z.number().int().positive(),
  title: z.string().trim().min(1).max(300).optional(),
  description_md: z.string().max(50000).optional(),
  state_id: z.string().uuid().optional(),
  priority: PrioritySchema.optional(),
  assignee_id: z.string().uuid().nullable().optional(),
  position: z.string().min(1).optional(),
  due_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  labels: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  git_branch: z.string().trim().max(200).nullable().optional(),
  pr_url: z.string().trim().url().max(500).nullable().optional(),
});
export type UpdateIssueInput = z.infer<typeof UpdateIssueInputSchema>;

export const CreateCommentInputSchema = z.object({
  body_md: z.string().trim().min(1, 'Comment cannot be empty').max(20000),
});
export type CreateCommentInput = z.infer<typeof CreateCommentInputSchema>;

export interface DefaultStateSpec {
  name: string;
  category: StateCategory;
  color: string;
}

export const DEFAULT_WORKFLOW_STATES: readonly DefaultStateSpec[] = [
  { name: 'Backlog', category: 'backlog', color: '#64748b' },
  { name: 'Todo', category: 'unstarted', color: '#3b82f6' },
  { name: 'In Progress', category: 'started', color: '#f59e0b' },
  { name: 'In Review', category: 'started', color: '#8b5cf6' },
  { name: 'Done', category: 'completed', color: '#10b981' },
];
