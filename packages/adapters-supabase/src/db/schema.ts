import {
  date,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

export const workspaces = pgTable('workspaces', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  created_at: timestamp('created_at', { withTimezone: true, mode: 'string' })
    .notNull()
    .defaultNow(),
});

export const workspaceMembers = pgTable(
  'workspace_members',
  {
    workspace_id: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    user_id: uuid('user_id').notNull(),
    role: text('role').notNull(),
    created_at: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .notNull()
      .defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.workspace_id, table.user_id] })]
);

export const workspaceAllowedEmails = pgTable(
  'workspace_allowed_emails',
  {
    workspace_id: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    email: text('email').notNull(),
    role: text('role').notNull().default('member'),
    display_name: text('display_name'),
    created_at: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .notNull()
      .defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.workspace_id, table.email] })]
);

export const projects = pgTable(
  'projects',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspace_id: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    key: text('key').notNull(),
    name: text('name').notNull(),
    issue_seq: integer('issue_seq').notNull().default(0),
    created_at: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .notNull()
      .defaultNow(),
  },
  (table) => [unique('projects_workspace_key_unique').on(table.workspace_id, table.key)]
);

export const states = pgTable('states', {
  id: uuid('id').primaryKey().defaultRandom(),
  project_id: uuid('project_id')
    .notNull()
    .references(() => projects.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  category: text('category').notNull(),
  color: text('color').notNull().default('#64748b'),
  position: text('position').notNull(),
});

export const issues = pgTable(
  'issues',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    project_id: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    workspace_id: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    seq_id: integer('seq_id').notNull(),
    title: text('title').notNull(),
    description_md: text('description_md').notNull().default(''),
    state_id: uuid('state_id')
      .notNull()
      .references(() => states.id),
    priority: text('priority').notNull().default('none'),
    assignee_id: uuid('assignee_id'),
    position: text('position').notNull(),
    due_date: date('due_date', { mode: 'string' }),
    labels: text('labels')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    git_branch: text('git_branch'),
    pr_url: text('pr_url'),
    version: integer('version').notNull().default(1),
    created_by: uuid('created_by').notNull(),
    created_at: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .notNull()
      .defaultNow(),
    updated_at: timestamp('updated_at', { withTimezone: true, mode: 'string' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique('issues_project_seq_unique').on(table.project_id, table.seq_id),
    index('idx_issues_board').on(table.project_id, table.state_id, table.position),
    index('idx_issues_sync').on(table.project_id, table.updated_at),
    index('idx_issues_assignee')
      .on(table.assignee_id)
      .where(sql`${table.assignee_id} IS NOT NULL`),
  ]
);

export const issueComments = pgTable(
  'issue_comments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    issue_id: uuid('issue_id')
      .notNull()
      .references(() => issues.id, { onDelete: 'cascade' }),
    author_id: uuid('author_id').notNull(),
    body_md: text('body_md').notNull(),
    created_at: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .notNull()
      .defaultNow(),
  },
  (table) => [index('idx_comments_issue').on(table.issue_id, table.created_at)]
);
